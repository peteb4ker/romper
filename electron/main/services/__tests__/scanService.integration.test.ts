import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import { useTestStore } from "../../../../tests/integration/support/testStore.js";
import { writeWavFile } from "../../../../tests/utils/wavFiles.js";
import { getKitSamples } from "../../db/romperDbCoreORM.js";
import { ScanService } from "../scanService.js";

// What a scan merges, and what it leaves alone, is in
// kitScanOperations.test.ts. These scan real folders.
describe("ScanService with a real store", () => {
  const store = useTestStore();
  const samples = () => getKitSamples(store.dbDir, "A1").data!;
  const rescan = (kitName = "A1") =>
    new ScanService().rescanKit(store.settings, kitName);

  /** Add the read-only kit A1, with these WAV files in its folder */
  function kitWithFiles(names: string[]): string[] {
    store.addKit("A1", { editable: false });
    return names.map((name) => writeWavFile(path.join(store.dir, "A1", name)));
  }

  describe("[UC-13] rescanKit", () => {
    it("adds the folder's WAV files, whatever their case, to the voices they name", async () => {
      const [kick] = kitWithFiles(["1-kick.WAV", "1-kick2.wav", "2-snare.Wav"]);
      // Not WAV files, so not the kit's samples
      for (const name of ["readme.txt", "cover.png", "1-kick.mp3"]) {
        fs.writeFileSync(path.join(path.dirname(kick), name), "other");
      }

      const result = await rescan();

      expect(result.data).toMatchObject({
        addedSamples: 3,
        scannedSamples: 3,
      });
      expect(
        samples().map((s) => [s.filename, s.voice_number, s.slot_number]),
      ).toEqual([
        ["1-kick.WAV", 1, 0],
        ["1-kick2.wav", 1, 1],
        ["2-snare.Wav", 2, 0],
      ]);
      expect(samples()[0]).toMatchObject({
        source_path: kick,
        wav_channels: 1,
        wav_sample_rate: 44100,
      });
    });

    it("finds nothing in an empty folder", async () => {
      store.addKit("A1");
      fs.mkdirSync(path.join(store.dir, "A1"));

      expect((await rescan()).data?.scannedSamples).toBe(0);
    });

    it("scanning twice changes nothing the second time", async () => {
      kitWithFiles(["1-kick.wav", "2-snare.wav"]);

      await rescan();
      const before = samples();
      const second = await rescan();

      expect(second.data?.addedSamples).toBe(0);
      expect(samples()).toEqual(before);
    });

    it("keeps the samples of a kit whose folder is missing", async () => {
      store.addKit("A1");
      store.addSample("A1");

      const result = await rescan();

      expect(result.success).toBe(false);
      expect(result.error).toContain("Kit directory not found");
      expect(samples()).toHaveLength(1);
    });

    // Rows saved before the columns existed
    it("[Q-03] fills in missing WAV metadata without replacing the row", async () => {
      const [pad] = kitWithFiles(["1-pad.wav"]);
      const id = store.addSample("A1", {
        filename: "1-pad.wav",
        source_path: pad,
        wav_sample_rate: null,
      });

      expect((await rescan()).data).toMatchObject({
        addedSamples: 0,
        metadataUpdated: 1,
      });
      expect(samples()).toMatchObject([
        { filename: "1-pad.wav", id, wav_sample_rate: 44100 },
      ]);
    });
  });

  describe("[Q-01] rescanKit's file reads are asynchronous (#821)", () => {
    /** A read-only kit A1 with one tracked file (kick) and a folder to scan */
    function readOnlyKit() {
      const [kick] = kitWithFiles(["1-kick.wav"]);
      store.addSample("A1", { filename: "1-kick.wav", source_path: kick });
      return { kick, kitDir: path.dirname(kick) };
    }

    it("makes no sync fs call while it reads the folder and the files", async () => {
      const { kitDir } = readOnlyKit();
      writeWavFile(path.join(kitDir, "2-snare.wav"));
      const calls: string[] = [];
      const names = [
        "existsSync",
        "lstatSync",
        "openSync",
        "readdirSync",
        "readFileSync",
        "readSync",
        "realpathSync",
        "statSync",
      ] as const;
      const originals = names.map((name) => [name, fs[name]] as const);
      for (const [name, original] of originals) {
        (fs as unknown as Record<string, unknown>)[name] = (
          ...args: unknown[]
        ) => {
          calls.push(name);
          return (original as (...a: unknown[]) => unknown)(...args);
        };
      }
      let result;
      try {
        result = await rescan();
      } finally {
        for (const [name, original] of originals) {
          (fs as unknown as Record<string, unknown>)[name] = original;
        }
      }

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({ addedSamples: 1 });
      expect(calls).toEqual([]);
    });

    it("reads only the headers the merge needs: a known-readable, unchanged file is only stat-ed", async () => {
      const { kick } = readOnlyKit();
      // The first scan reads the kick's header and records its size and time
      await rescan();
      const opened: string[] = [];
      const realOpen = fs.promises.open.bind(fs.promises);
      const spy = vi.spyOn(fs.promises, "open").mockImplementation(((
        p: string,
        ...rest: unknown[]
      ) => {
        opened.push(p);
        return realOpen(p, ...(rest as []));
      }) as typeof fs.promises.open);
      try {
        const again = await rescan();
        expect(again.success).toBe(true);
        expect(opened).toEqual([]);

        // Changed on disk: read again
        writeWavFile(kick, { channels: 2 });
        fs.utimesSync(kick, new Date(), new Date(Date.now() + 5000));
        await rescan();
        expect(opened).toEqual([kick]);
      } finally {
        spy.mockRestore();
      }
      expect(samples()[0].wav_channels).toBe(2);
    });

    it("tries the merge again when the kit's rows change while its files are read", async () => {
      const { kitDir } = readOnlyKit();
      writeWavFile(path.join(kitDir, "1-added.wav"));
      // A sample lands between the scan reading the rows and the transaction
      let landed = false;
      const realStat = fs.promises.stat.bind(fs.promises);
      const spy = vi.spyOn(fs.promises, "stat").mockImplementation(((
        p: string,
        ...rest: unknown[]
      ) => {
        if (!landed) {
          landed = true;
          writeWavFile(path.join(kitDir, "3-landed.wav"));
          store.addSample("A1", {
            filename: "3-landed.wav",
            source_path: path.join(kitDir, "3-landed.wav"),
            voice_number: 3,
          });
        }
        return realStat(p, ...(rest as []));
      }) as typeof fs.promises.stat);
      let result;
      try {
        result = await rescan();
      } finally {
        spy.mockRestore();
      }

      expect(result.success).toBe(true);
      const rows = samples();
      expect(rows.map((r) => r.filename).sort()).toEqual([
        "1-added.wav",
        "1-kick.wav",
        "3-landed.wav",
      ]);
      // The row that landed was read too, not left unchecked
      expect(rows.every((r) => r.source_status === "readable")).toBe(true);
    });

    it("reports a kit that isn't in the database", async () => {
      fs.mkdirSync(path.join(store.dir, "A9"));

      const result = await rescan("A9");

      expect(result.success).toBe(false);
      expect(result.error).toContain("Kit not found in database: A9");
    });
  });
});
