/**
 * Performance budgets for main-process operations (tests/perf/budgets.ts).
 *
 * Each operation runs through its real IPC handler on a generated store
 * (three banks of kits with small synthetic WAVs), and the test counts what
 * it costs: better-sqlite3 connections opened and statements run, and for
 * sync planning the synchronous fs calls that hold the main thread. The
 * counts are deterministic, so they're checked on every PR; timings aren't.
 *
 * The instrumentation lives here, not in production code: better-sqlite3 is
 * mocked with a counting subclass of the real driver, and fs's sync
 * functions are wrapped on the module object for the measured call only.
 */
import { eq } from "drizzle-orm";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { InMemorySettings } from "../../electron/main/types/settings.js";

import { type BudgetName, enforceBudgets } from "../perf/budgets";
import { encodeTestWav, sine } from "../validation/support/wav";

type Handler = (event: unknown, ...args: unknown[]) => unknown;

const probe = vi.hoisted(() => ({
  counts: { connections: 0, statements: 0 },
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
}));

vi.mock("electron", () => ({
  app: {
    getPath: () => "/nonexistent",
    getVersion: () => "0.0.0-test",
    isPackaged: false,
  },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: { showOpenDialog: () => Promise.resolve({ canceled: true }) },
  ipcMain: {
    handle: (channel: string, handler: Handler) => {
      probe.handlers.set(channel, handler);
    },
    removeHandler: (channel: string) => probe.handlers.delete(channel),
  },
  shell: { openExternal: () => undefined, showItemInFolder: () => undefined },
}));

// The real driver, counting connections and statements
vi.mock("better-sqlite3", async (importOriginal) => {
  const Real = (
    await importOriginal<{ default: typeof import("better-sqlite3") }>()
  ).default;
  class CountingDatabase extends Real {
    constructor(...args: ConstructorParameters<typeof Real>) {
      super(...args);
      probe.counts.connections++;
      // Every way a statement reaches SQLite: drizzle prepares each query,
      // transactions and migrations use exec, and pragma bypasses prepare
      const self = this as unknown as Record<
        string,
        (...a: unknown[]) => unknown
      >;
      for (const method of ["exec", "pragma", "prepare"]) {
        const original = self[method].bind(this);
        self[method] = (...a: unknown[]) => {
          probe.counts.statements++;
          return original(...a);
        };
      }
    }
  }
  return { default: CountingDatabase };
});

import {
  addKit,
  getKitSamples,
} from "../../electron/main/db/romperDbCoreORM.js";
import { withDbTransaction } from "../../electron/main/db/utils/dbUtilities.js";
import { registerDbIpcHandlers } from "../../electron/main/dbIpcHandlers.js";
import { registerIpcHandlers } from "../../electron/main/ipcHandlers.js";
import { pathAccess } from "../../electron/main/security/pathAccess.js";
import { sampleService } from "../../electron/main/services/sampleService.js";
import {
  storeCheckService,
  storeCheckSettings,
} from "../../electron/main/services/storeCheckService.js";
import { syncService } from "../../electron/main/services/syncService.js";
import { kits, type NewSample, samples } from "../../shared/db/schema.js";
import { createStoreDb } from "./support/storeDb.js";
import { createTempStore, removeTempStore } from "./support/tempStore.js";

const BANKS = ["A", "B", "C"];
/** Setup writes a store (and planning a card); Windows runners are slow */
const SLOW_RUNNER_MS = 60_000;
const KITS_PER_BANK = 2;
const SAMPLES_PER_VOICE = 2;
const SYNC_FS_CALLS = [
  "existsSync",
  "readdirSync",
  "readFileSync",
  "readSync",
  "statSync",
] as const;

let work: string;
let store: string;
let card: string;
let sources: string;
let settings: InMemorySettings;

/** What a sample edit returns besides its own result (#452) */
type SampleEdit = {
  kit?: { name: string; samples?: { voice_number: number }[] };
  voicesBefore?: { samples: unknown[]; voice: number }[];
};

/** A WAV the user dropped this session */
async function dropped(name: string) {
  const file = path.join(sources, name);
  wav(file, 330);
  await pathAccess.grantRead(file);
  return file;
}

async function expectWithinBudget(
  name: BudgetName,
  run: () => Promise<unknown>,
  metrics: (keyof Awaited<ReturnType<typeof measure>>["counts"])[] = [
    "connections",
    "statements",
  ],
) {
  const { counts, result } = await measure(run);
  expect(result.error).toBeUndefined();
  expect(result.success).toBe(true);
  // Every operation runs SQL, so 0 means the counting mock isn't in place
  expect(counts.statements).toBeGreaterThan(0);
  const measured = Object.fromEntries(metrics.map((m) => [m, counts[m]]));
  expect(enforceBudgets(name, measured)).toEqual([]);
  return result;
}

/**
 * Three banks of two kits, four voices of two samples each. The samples go
 * in with one transaction, so setup stays fast on slow Windows runners.
 */
function generateStore() {
  const dbDir = path.join(store, ".romperdb");
  expect(createStoreDb(dbDir).success).toBe(true);
  const rows: NewSample[] = [];
  for (const bank of BANKS) {
    for (let k = 0; k < KITS_PER_BANK; k++) {
      const kit = `${bank}${k}`;
      expect(
        addKit(dbDir, {
          alias: null,
          bank_letter: bank,
          editable: true,
          locked: false,
          modified_since_sync: false,
          name: kit,
          step_pattern: null,
        }).success,
      ).toBe(true);
      for (let voice = 1; voice <= 4; voice++) {
        for (let slot = 0; slot < SAMPLES_PER_VOICE; slot++) {
          const filename = `${voice}_${slot}.wav`;
          const file = path.join(store, kit, filename);
          wav(file, 110 * voice + 10 * slot);
          rows.push({
            filename,
            kit_name: kit,
            slot_number: slot,
            source_path: file,
            voice_number: voice,
          });
        }
      }
    }
  }
  expect(
    withDbTransaction(dbDir, (db) => db.insert(samples).values(rows).run())
      .success,
  ).toBe(true);
  return dbDir;
}

async function invoke(channel: string, ...args: unknown[]) {
  const handler = probe.handlers.get(channel);
  if (!handler) throw new Error(`no handler for ${channel}`);
  return handler({}, ...args);
}

/** Imported kits are read-only, and the store check lists their folders (#820) */
function makeReadOnly(...names: string[]) {
  const dbDir = path.join(store, ".romperdb");
  for (const name of names) {
    expect(
      withDbTransaction(dbDir, (db) =>
        db
          .update(kits)
          .set({ editable: false })
          .where(eq(kits.name, name))
          .run(),
      ).success,
    ).toBe(true);
  }
}

/** Count what `run` costs: connections, statements and sync fs calls */
async function measure(run: () => Promise<unknown>) {
  const fsCalls = { count: 0 };
  const listings = { count: 0 };
  const originals = SYNC_FS_CALLS.map((name) => [name, fs[name]] as const);
  for (const [name, original] of originals) {
    (fs as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => {
      fsCalls.count++;
      return (original as (...a: unknown[]) => unknown)(...args);
    };
  }
  // Folder listings are asynchronous: counted apart, not a sync fs call
  const realReaddir = fs.promises.readdir;
  fs.promises.readdir = ((...args: Parameters<typeof realReaddir>) => {
    listings.count++;
    return realReaddir(...args);
  }) as typeof realReaddir;
  // Named ESM imports of node:fs see the wrappers too
  syncBuiltinESMExports();
  probe.counts.connections = 0;
  probe.counts.statements = 0;
  let result: unknown;
  try {
    result = await run();
  } finally {
    fs.promises.readdir = realReaddir;
    for (const [name, original] of originals) {
      (fs as unknown as Record<string, unknown>)[name] = original;
    }
    syncBuiltinESMExports();
  }
  return {
    counts: {
      connections: probe.counts.connections,
      folderListings: listings.count,
      statements: probe.counts.statements,
      syncFsCalls: fsCalls.count,
    },
    result: result as { data?: unknown; error?: string; success: boolean },
  };
}

function wav(file: string, hz: number) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    encodeTestWav([sine(hz, 0.05, 44100)], {
      bitDepth: 16,
      encoding: "pcm",
      sampleRate: 44100,
    }),
  );
}

describe("[Q-01] performance budgets: main-process operations", () => {
  beforeEach(() => {
    work = createTempStore("romper-budgets-");
    store = path.join(work, "store");
    card = path.join(work, "card");
    sources = path.join(work, "sources");
    fs.mkdirSync(card, { recursive: true });
    generateStore();
    pathAccess.reset();
    probe.handlers.clear();
    settings = { localStorePath: store, sdCardPath: card };
    registerDbIpcHandlers(settings);
    registerIpcHandlers(settings);
    pathAccess.grantRoot(card);
  }, SLOW_RUNNER_MS);

  afterEach(() => {
    storeCheckService.cancel();
    pathAccess.reset();
    removeTempStore(work);
  });

  it("add sample", async () => {
    const file = await dropped("added.wav");
    const result = await expectWithinBudget("integration/add sample", () =>
      invoke("add-sample-to-slot", "A0", 1, SAMPLES_PER_VOICE, file),
    );
    // [Q-01] The kit as the add left it comes back with it (#452)
    const { kit } = result.data as SampleEdit;
    expect(kit?.name).toBe("A0");
    expect(kit?.samples?.filter((s) => s.voice_number === 1)).toHaveLength(
      SAMPLES_PER_VOICE + 1,
    );
  });

  it("delete sample (with reindex)", async () => {
    const result = await expectWithinBudget("integration/delete sample", () =>
      invoke("delete-sample-from-slot", "A0", 1, 0),
    );
    // [Q-01] The kit as the delete left it, and the voice as it was before,
    // for undo, come back with it (#452)
    const { kit, voicesBefore } = result.data as SampleEdit;
    expect(kit?.samples?.filter((s) => s.voice_number === 1)).toHaveLength(
      SAMPLES_PER_VOICE - 1,
    );
    expect(voicesBefore).toHaveLength(1);
    expect(voicesBefore?.[0].voice).toBe(1);
    expect(voicesBefore?.[0].samples).toHaveLength(SAMPLES_PER_VOICE);
    const voiceOne = getKitSamples(path.join(store, ".romperdb"), "A0")
      .data?.filter((s) => s.voice_number === 1)
      .map((s) => s.slot_number);
    expect(voiceOne).toEqual([0]);
  });

  it("move sample within a kit", async () => {
    const result = await expectWithinBudget(
      "integration/move sample within a kit",
      () => invoke("move-sample-in-kit", "A0", 1, 0, 2, 0),
    );
    // [Q-01] The kit as the move left it, and the two voices as they were,
    // come back with it (#452)
    const { kit, voicesBefore } = result.data as SampleEdit;
    expect(kit?.samples?.filter((s) => s.voice_number === 2)).toHaveLength(
      SAMPLES_PER_VOICE + 1,
    );
    expect(voicesBefore?.map((v) => v.voice)).toEqual([1, 2]);
    expect(
      voicesBefore?.every((v) => v.samples.length === SAMPLES_PER_VOICE),
    ).toBe(true);
  });

  it("move sample between kits", async () => {
    await expectWithinBudget("integration/move sample between kits", () =>
      invoke("move-sample-between-kits", {
        fromKit: "A0",
        fromSlot: 0,
        fromVoice: 1,
        mode: "insert",
        toKit: "B0",
        toSlot: SAMPLES_PER_VOICE,
        toVoice: 1,
      }),
    );
  });

  it("load a slot's audio", async () => {
    await expectWithinBudget(
      "integration/load a slot's audio",
      () => sampleService.getSampleAudioBuffer(settings, "A0", 2, 1),
      ["connections", "statements", "syncFsCalls"],
    );
  });

  it("[UC-05] [Q-01] rescan a kit makes no sync fs call (#821)", async () => {
    // A read-only kit with a file in its folder that no row points at
    const dbDir = path.join(store, ".romperdb");
    makeReadOnly("A0");
    wav(path.join(store, "A0", "3_new.wav"), 500);
    const result = await expectWithinBudget(
      "integration/rescan a kit",
      () => invoke("rescan-kit", "A0"),
      ["connections", "statements", "syncFsCalls"],
    );
    // The scan did its work: the new file is a row, and every row was read
    expect((result.data as { addedSamples: number }).addedSamples).toBe(1);
    const rows = getKitSamples(dbDir, "A0").data ?? [];
    expect(rows).toHaveLength(4 * SAMPLES_PER_VOICE + 1);
    expect(rows.every((s) => s.source_status === "readable")).toBe(true);
  });

  it("[UC-05] store check: one kit", async () => {
    // The worst step: nothing is known about the kit's files yet, so each is
    // read and recorded
    const dbDir = path.join(store, ".romperdb");
    makeReadOnly("A0");
    await expectWithinBudget(
      "integration/store check: one kit",
      async () => ({
        success: await storeCheckService.checkKit(store, "A0"),
      }),
      ["connections", "folderListings", "statements", "syncFsCalls"],
    );
    const checked = getKitSamples(dbDir, "A0").data ?? [];
    expect(checked).toHaveLength(4 * SAMPLES_PER_VOICE);
    expect(checked.every((s) => s.source_status === "readable")).toBe(true);
  });

  it("[UC-05] store check: full pass", async () => {
    makeReadOnly("A0", "B0");
    storeCheckSettings.quietMs = 0;
    storeCheckSettings.startupQuietMs = 0;
    storeCheckSettings.pollMs = 5;
    try {
      // The kit grid loads, which starts the pass; it ends when every kit
      // is checked
      await expectWithinBudget(
        "integration/store check: full pass",
        async () => {
          await invoke("get-store-check-status");
          await vi.waitFor(
            () =>
              expect(storeCheckService.getStatus().lastCompletedAt).not.toBe(
                null,
              ),
            { timeout: 10_000 },
          );
          return { success: true };
        },
        ["connections", "folderListings", "statements", "syncFsCalls"],
      );
    } finally {
      Object.assign(storeCheckSettings, {
        pollMs: 100,
        quietMs: 250,
        startupQuietMs: 2000,
      });
    }
    const dbDir = path.join(store, ".romperdb");
    for (const bank of BANKS) {
      for (let k = 0; k < KITS_PER_BANK; k++) {
        const rows = getKitSamples(dbDir, `${bank}${k}`).data ?? [];
        expect(rows.every((s) => s.source_status === "readable")).toBe(true);
      }
    }
  });

  it("get kits", async () => {
    // The first read of a library also checks, once, whether it has moved
    await invoke("get-all-kits");
    await expectWithinBudget("integration/get kits", () =>
      invoke("get-all-kits"),
    );
  });

  it(
    "plan a sync (write summary)",
    async () => {
      // A card written by an earlier sync, then one edit since
      const written = await syncService.startKitSync(settings, {
        sdCardPath: card,
      });
      expect(written.success).toBe(true);
      await invoke(
        "add-sample-to-slot",
        "B1",
        2,
        SAMPLES_PER_VOICE,
        await dropped("new.wav"),
      );
      // Load anything planning imports lazily, outside the measured call
      await invoke("generateSyncChangeSummary", card);

      await expectWithinBudget(
        "integration/plan a sync (write summary)",
        () => invoke("generateSyncChangeSummary", card),
        ["connections", "statements", "syncFsCalls"],
      );
    },
    SLOW_RUNNER_MS,
  );
  it(
    "[UC-34] planning a sync lets other work run while it reads the files (RE-82)",
    async () => {
      // Load anything planning imports lazily, outside the measured call
      await invoke("generateSyncChangeSummary", card);

      // Count event-loop turns while the summary is planned: a plan that
      // held the main thread would let none through until it finished
      let turns = 0;
      let planning = true;
      const tick = () => {
        if (!planning) return;
        turns++;
        setImmediate(tick);
      };
      setImmediate(tick);
      const summary = (await invoke("generateSyncChangeSummary", card)) as {
        data?: { fileCount: number };
        success: boolean;
      };
      planning = false;

      expect(summary.success).toBe(true);
      expect(summary.data?.fileCount).toBe(
        BANKS.length * KITS_PER_BANK * 4 * SAMPLES_PER_VOICE,
      );
      // At least one turn per batch of samples
      expect(turns).toBeGreaterThanOrEqual(
        (BANKS.length * KITS_PER_BANK * 4 * SAMPLES_PER_VOICE) / 16,
      );
    },
    SLOW_RUNNER_MS,
  );
});
