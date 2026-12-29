// Short ways to put kits and samples in a test's store. Each throws if the
// store refuses the row, so a broken setup doesn't pass for a test.
import type { NewKit, NewSample } from "@romper/shared/db/schema.js";

import {
  addKit,
  addSample,
} from "../../../electron/main/db/romperDbCoreORM.js";

/** Add an editable kit, with its four voices. */
export function putKit(
  dbDir: string,
  name: string,
  fields?: Partial<NewKit>,
): void {
  check(
    addKit(dbDir, {
      bank_letter: name.charAt(0),
      editable: true,
      modified_since_sync: false,
      name,
      ...fields,
    }),
  );
}

/**
 * Add a sample to the kit's voice 1, slot 0, unless `fields` says
 * otherwise. Returns its id.
 */
export function putSample(
  dbDir: string,
  kitName: string,
  fields: Partial<NewSample> & Pick<NewSample, "filename" | "source_path">,
): number {
  return check(
    addSample(dbDir, {
      kit_name: kitName,
      slot_number: 0,
      voice_number: 1,
      ...fields,
    }),
  )!.sampleId;
}

function check<T>(result: { data?: T; error?: string; success: boolean }) {
  if (!result.success) throw new Error(result.error);
  return result.data;
}
