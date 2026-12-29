// A local store with an empty database for each integration test, and short
// ways to put kits and samples in it.
import type { NewKit, NewSample } from "@romper/shared/db/schema.js";

import path from "node:path";
import { afterEach, beforeEach } from "vitest";

import type { InMemorySettings } from "../../../electron/main/types/settings.js";

import {
  addKit,
  addSample,
} from "../../../electron/main/db/romperDbCoreORM.js";
import { createStoreDb } from "./storeDb.js";
import { createTempStore, removeTempStore } from "./tempStore.js";

export interface TestStore {
  /** Add an editable kit, with its four voices. Throws if it can't. */
  addKit(name: string, fields?: Partial<NewKit>): void;
  /**
   * Add a sample to the kit's voice 1, slot 0, unless `fields` says
   * otherwise. Returns its id. Throws if it can't.
   */
  addSample(kitName: string, fields?: Partial<NewSample>): number;
  /** The database's folder, which the db layer's functions take */
  dbDir: string;
  /** The store's folder */
  dir: string;
  /** Settings that name this store */
  settings: InMemorySettings;
}

/**
 * Make a store before each test of the describe block (or file) this is
 * called in, and delete it after. Read the returned object's fields inside
 * hooks and tests only: they change for each test.
 */
export function useTestStore(): TestStore {
  const store: TestStore = {
    addKit(name, fields) {
      check(
        addKit(store.dbDir, {
          bank_letter: name.charAt(0),
          editable: true,
          modified_since_sync: false,
          name,
          ...fields,
        }),
      );
    },
    addSample(kitName, fields) {
      const { slot_number = 0, voice_number = 1 } = fields ?? {};
      const filename =
        fields?.filename ?? `sample-${voice_number}-${slot_number}.wav`;
      const added = check(
        addSample(store.dbDir, {
          filename,
          kit_name: kitName,
          slot_number,
          source_path: `/samples/${filename}`,
          voice_number,
          wav_bitrate: 16,
          wav_sample_rate: 44100,
          ...fields,
        }),
      );
      return added!.sampleId;
    },
    dbDir: "",
    dir: "",
    settings: { localStorePath: null },
  };

  beforeEach(() => {
    store.dir = createTempStore("romper-test-store-");
    store.dbDir = path.join(store.dir, ".romperdb");
    store.settings = { localStorePath: store.dir };
    createStoreDb(store.dbDir);
  });

  afterEach(() => {
    removeTempStore(store.dir);
  });

  return store;
}

function check<T>(result: { data?: T; error?: string; success: boolean }) {
  if (!result.success) throw new Error(result.error);
  return result.data;
}
