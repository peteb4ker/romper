import type { SyncPlanData } from "../db/operations/kitSyncOperations.js";

/**
 * The kits edited since `planned` was read from the store: what the write
 * planned for them isn't what the next one would. A write that took a while
 * put the older version on the card, so these kits stay "modified" and none
 * of what the write found out about them is recorded.
 */
export function kitsChangedSincePlan(
  planned: SyncPlanData,
  current: SyncPlanData,
): Set<string> {
  const before = describeKits(planned);
  const after = describeKits(current);
  return new Set(
    [...before.keys(), ...after.keys()].filter(
      (kitName) => before.get(kitName) !== after.get(kitName),
    ),
  );
}

/** Everything about each kit that decides what a write puts on the card */
function describeKits(data: SyncPlanData): Map<string, string> {
  const kits = new Map<string, unknown[]>();
  const add = (kitName: string, ...facts: unknown[]) => {
    const known = kits.get(kitName);
    if (known) known.push(facts);
    else kits.set(kitName, [facts]);
  };
  const bankNames = new Map(data.banks.map((b) => [b.letter, b.artist]));

  for (const s of data.samples) {
    add(
      s.kit_name,
      s.voice_number,
      s.slot_number,
      s.filename,
      s.source_path,
      s.gain_db,
      s.trim_start_frames,
      s.trim_end_frames,
      s.tune_cents,
    );
  }
  const voices = [...data.voices].sort(
    (a, b) => a.voice_number - b.voice_number,
  );
  for (const v of voices) {
    add(v.kit_name, v.voice_number, v.stereo_mode, v.stereo_choice);
  }
  for (const kitName of kits.keys()) {
    // A bank's name file goes on the card with its kits (#566)
    add(kitName, bankNames.get(kitName.charAt(0).toUpperCase()) ?? null);
  }
  return new Map(
    [...kits].map(([kitName, facts]) => [kitName, JSON.stringify(facts)]),
  );
}
