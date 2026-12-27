/**
 * Added samples keep their WAV header, and undo restores voices
 * as full rows in one transaction.
 *
 * Runs the real services on a real store. Fault injection uses a SQLite
 * trigger (RAISE(ABORT)) on the kit's modified flag, which the restore
 * writes last.
 */
import type { Sample } from "@romper/shared/db/schema.js";

import { snapshotVoices } from "@romper/shared/undoTypes.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  app: { getPath: () => "/nonexistent", isPackaged: false },
  BrowserWindow: { getAllWindows: () => [] },
}));

import {
  addKit,
  closeAllDbConnections,
  getKit,
  getKitSamples,
  updateSampleEdits,
  updateSampleGain,
  updateVoiceStereoMode,
  withDbTransaction,
} from "../../electron/main/db/romperDbCoreORM.js";
import { sampleService } from "../../electron/main/services/sampleService.js";
import { encodeTestWav, sine } from "../validation/support/wav.js";
import { createStoreDb } from "./support/storeDb.js";

let work: string;
let store: string;
let dbDir: string;
let settings: { localStorePath: string };

/** Everything but the row id, which a restore doesn't keep */
function rows(kitName = "A0"): Omit<Sample, "id">[] {
  return (getKitSamples(dbDir, kitName).data ?? [])
    .sort(
      (a, b) =>
        a.voice_number - b.voice_number || a.slot_number - b.slot_number,
    )
    .map(({ id: _id, ...row }) => row);
}

function wav(
  name: string,
  { channels = 1, hz = 220, sampleRate = 44100 } = {},
) {
  const file = path.join(work, "in", name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    encodeTestWav(
      Array.from({ length: channels }, () => sine(hz, 0.02, sampleRate)),
      { bitDepth: 24, encoding: "pcm", sampleRate },
    ),
  );
  return file;
}

beforeEach(() => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), "romper-undo-restore-"));
  store = path.join(work, "store");
  dbDir = path.join(store, ".romperdb");
  expect(createStoreDb(dbDir).success).toBe(true);
  settings = { localStorePath: store };
  expect(
    addKit(dbDir, {
      bank_letter: "A",
      editable: true,
      modified_since_sync: false,
      name: "A0",
    }).success,
  ).toBe(true);
});

afterEach(() => {
  // Windows can't delete a database file that's still open
  closeAllDbConnections();
  fs.rmSync(work, { force: true, recursive: true });
});

describe("[UC-19] [Q-02] an added sample keeps its WAV header", () => {
  it("stores the header the add just validated, as a scan would", () => {
    const file = wav("stereo.wav", { channels: 2, sampleRate: 48000 });

    const added = sampleService.addSampleToSlot(settings, "A0", 1, 0, file);

    expect(added.error).toBeUndefined();
    expect(rows()[0]).toMatchObject({
      filename: "stereo.wav",
      wav_bit_depth: 24,
      wav_bitrate: 48000 * 2 * 24,
      wav_channels: 2,
      wav_sample_rate: 48000,
    });
  });
});

describe("[UC-26] [Q-02] undo restores voices in one transaction", () => {
  /** Voice 1 holds a, b, c with distinct gains; voice 2 holds d */
  function seed() {
    for (const [slot, name] of ["a", "b", "c"].entries()) {
      expect(
        sampleService.addSampleToSlot(
          settings,
          "A0",
          1,
          slot,
          wav(`${name}.wav`, { hz: 110 * (slot + 1) }),
        ).success,
      ).toBe(true);
      expect(
        updateSampleGain(dbDir, "A0", 1, slot, -2 * (slot + 1)).success,
      ).toBe(true);
    }
    expect(
      sampleService.addSampleToSlot(settings, "A0", 2, 0, wav("d.wav")).success,
    ).toBe(true);
    withDbTransaction(dbDir, (_db, sqlite) =>
      sqlite.exec("UPDATE kits SET modified_since_sync = 0"),
    );
  }

  const snapshot = (voices: number[]) =>
    snapshotVoices(getKitSamples(dbDir, "A0").data ?? [], voices);

  it("undoing a delete brings the sample back with its gain and header, and the others to their slots", () => {
    seed();
    const before = rows();
    const voicesBefore = snapshot([1]);
    expect(
      sampleService.deleteSampleFromSlot(settings, "A0", 1, 0).success,
    ).toBe(true);
    expect(rows()).not.toEqual(before);

    const restored = sampleService.restoreVoices(settings, "A0", voicesBefore);

    expect(restored).toEqual({ data: undefined, success: true });
    expect(rows()).toEqual(before);
    expect(
      rows()
        .filter((r) => r.voice_number === 1)
        .map((r) => r.gain_db),
    ).toEqual([-2, -4, -6]);
    // What Romper knew about each file comes back too (#537)
    expect(rows().map((r) => r.source_status)).toEqual(
      Array(4).fill("readable"),
    );
    // The restore is itself an edit since the last write
    expect(getKit(dbDir, "A0").data?.modified_since_sync).toBe(true);
  });

  it("undoing a move puts both voices back and leaves the others alone", () => {
    seed();
    const before = rows();
    const voicesBefore = snapshot([1, 2]);
    expect(
      sampleService.moveSampleInKit(settings, "A0", 1, 1, 2, 0, "insert")
        .success,
    ).toBe(true);

    expect(
      sampleService.restoreVoices(settings, "A0", voicesBefore).success,
    ).toBe(true);

    expect(rows()).toEqual(before);
  });

  it("undoing a delete or a move keeps gains set since", () => {
    seed();
    const gains = () =>
      Object.fromEntries(rows().map((r) => [r.filename, r.gain_db]));
    let voicesBefore = snapshot([1]);
    sampleService.deleteSampleFromSlot(settings, "A0", 1, 0);
    expect(updateSampleGain(dbDir, "A0", 1, 0, -9).success).toBe(true);
    sampleService.restoreVoices(settings, "A0", voicesBefore);
    expect(gains()).toMatchObject({ "a.wav": -2, "b.wav": -9, "c.wav": -6 });

    // b moves to voice 2 and its gain is set there
    voicesBefore = snapshot([1, 2]);
    sampleService.moveSampleInKit(settings, "A0", 1, 1, 2, 0, "insert");
    expect(updateSampleGain(dbDir, "A0", 2, 0, 3).success).toBe(true);
    sampleService.restoreVoices(settings, "A0", voicesBefore);
    expect(rows().find((r) => r.filename === "b.wav")).toMatchObject({
      gain_db: 3,
      slot_number: 1,
      voice_number: 1,
    });
  });

  it("[UC-38] a trim and tuning move with a sample, come back with it, and stay when set since", () => {
    seed();
    const tune = (voiceNumber: number, slotNumber: number, tuneCents: number) =>
      expect(
        updateSampleEdits(dbDir, "A0", [
          {
            edit: {
              trimEndFrames: 800,
              trimStartFrames: 10,
              tuneCents,
              tuneKey: "A",
            },
            slotNumber,
            voiceNumber,
          },
        ]).success,
      ).toBe(true);
    const cents = () =>
      Object.fromEntries(rows().map((r) => [r.filename, r.tune_cents]));
    tune(1, 0, 100);
    const before = rows();
    const voicesBefore = snapshot([1, 2]);

    sampleService.moveSampleInKit(settings, "A0", 1, 0, 2, 0, "insert");
    expect(rows().find((r) => r.filename === "a.wav")).toMatchObject({
      trim_end_frames: 800,
      trim_start_frames: 10,
      tune_cents: 100,
      tune_key: "A",
      voice_number: 2,
    });
    sampleService.deleteSampleFromSlot(settings, "A0", 2, 0);
    sampleService.restoreVoices(settings, "A0", voicesBefore);
    expect(rows()).toEqual(before);

    sampleService.deleteSampleFromSlot(settings, "A0", 1, 0);
    tune(1, 0, -300);
    sampleService.restoreVoices(settings, "A0", voicesBefore);
    expect(cents()).toMatchObject({ "a.wav": 100, "b.wav": -300, "c.wav": 0 });
  });

  it("a failure partway restores nothing", () => {
    seed();
    const voicesBefore = snapshot([1]);
    sampleService.deleteSampleFromSlot(settings, "A0", 1, 0);
    const afterDelete = rows();
    withDbTransaction(dbDir, (_db, sqlite) =>
      sqlite.exec(
        "CREATE TRIGGER no_flag BEFORE UPDATE OF modified_since_sync ON kits BEGIN SELECT RAISE(ABORT, 'injected fault'); END",
      ),
    );

    const restored = sampleService.restoreVoices(settings, "A0", voicesBefore);

    expect(restored.success).toBe(false);
    expect(rows()).toEqual(afterDelete);
  });

  it("[UC-08] brings back a sample's missing or unreadable status (#537)", () => {
    seed();
    withDbTransaction(dbDir, (_db, sqlite) =>
      sqlite.exec(
        "UPDATE samples SET source_status = 'unreadable' WHERE filename = 'b.wav'",
      ),
    );
    const voicesBefore = snapshot([1]);
    expect(
      sampleService.deleteSampleFromSlot(settings, "A0", 1, 1).success,
    ).toBe(true);

    expect(
      sampleService.restoreVoices(settings, "A0", voicesBefore).success,
    ).toBe(true);

    expect(rows().find((r) => r.filename === "b.wav")?.source_status).toBe(
      "unreadable",
    );
  });

  it("refuses a snapshot it can't trust, and changes nothing", () => {
    seed();
    const before = rows();
    const [voice] = snapshot([1]);

    for (const bad of [
      [{ ...voice, voice: 5 }],
      [{ ...voice, samples: [voice.samples[0], voice.samples[0]] }],
      [{ ...voice, samples: [{ ...voice.samples[0], slot_number: 12 }] }],
      [{ ...voice, samples: [{ ...voice.samples[0], gain_db: Number.NaN }] }],
    ]) {
      expect(sampleService.restoreVoices(settings, "A0", bad).success).toBe(
        false,
      );
    }
    expect(sampleService.restoreVoices(settings, "Z9", [voice]).success).toBe(
      false,
    );
    expect(rows()).toEqual(before);
  });
});

describe("[UC-26] [UC-28] undo never puts samples on the right-hand voice of a linked pair (#888)", () => {
  const stereoModes = () =>
    (getKit(dbDir, "A0").data?.voices ?? [])
      .map((v) => [v.voice_number, v.stereo_mode])
      .sort();

  function deleteThenLink() {
    expect(
      sampleService.addSampleToSlot(settings, "A0", 2, 0, wav("x.wav")).success,
    ).toBe(true);
    const voicesBefore = snapshotVoices(
      getKitSamples(dbDir, "A0").data ?? [],
      [2],
    );
    expect(
      sampleService.deleteSampleFromSlot(settings, "A0", 2, 0).success,
    ).toBe(true);
    expect(updateVoiceStereoMode(dbDir, "A0", 1, true).success).toBe(true);
    return voicesBefore;
  }

  it("refuses the restore with add's message and changes nothing", () => {
    const voicesBefore = deleteThenLink();
    const before = rows();
    const modes = stereoModes();

    const result = sampleService.restoreVoices(settings, "A0", voicesBefore);

    expect(result).toEqual({
      error:
        "Voice 2 is linked to voice 1 for stereo. Unlink them to put samples on voice 2.",
      success: false,
    });
    expect(rows()).toEqual(before);
    expect(rows().filter((r) => r.voice_number === 2)).toEqual([]);
    expect(stereoModes()).toEqual(modes);
    expect(stereoModes()).toContainEqual([1, true]);
  });

  it("still restores an empty right-hand voice, and voices that aren't one", () => {
    deleteThenLink();
    expect(
      sampleService.restoreVoices(settings, "A0", [{ samples: [], voice: 2 }])
        .success,
    ).toBe(true);
    expect(
      sampleService.addSampleToSlot(settings, "A0", 3, 0, wav("y.wav")).success,
    ).toBe(true);
    const voice3 = snapshotVoices(getKitSamples(dbDir, "A0").data ?? [], [3]);
    expect(sampleService.restoreVoices(settings, "A0", voice3).success).toBe(
      true,
    );
  });
});
