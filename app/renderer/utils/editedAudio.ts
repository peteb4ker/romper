/**
 * A sample's audio as it's trimmed and tuned, for everything that plays or
 * draws it, by the rules the write to the card uses (shared/sampleEdit.ts).
 * A tuned buffer holds the same frames marked with another rate, so Web
 * Audio plays it faster or slower, as the write resamples it.
 */
import {
  applyTrim,
  editOfSample,
  isEdited,
  type SampleEdit,
  type SampleEditColumns,
  tunedRate,
} from "@romper/shared/sampleEdit";

import { loadSampleAudio, type SampleAudioSlot } from "./sampleAudioCache";
import { getSharedAudioContext } from "./sharedAudioContext";

/** What a sample's row says about its trim and tuning */
export type EditedSample = {
  wav_sample_rate?: null | number;
} & Partial<SampleEditColumns>;

/** The last edit made of each buffer: a slot is drawn and played from it */
const lastEdits = new WeakMap<
  AudioBuffer,
  { edited: AudioBuffer; key: string }
>();

/**
 * The buffer as the edit leaves it; the same one when it changes nothing.
 * `fileRate` is the file's own sample rate, which its trim is counted in:
 * the browser decodes every file at the output's rate.
 */
export function editedAudio(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  edit: SampleEdit,
  fileRate?: null | number,
): AudioBuffer {
  if (!isEdited(edit)) return buffer;
  const key = `${editKey(edit)}@${fileRate ?? ""}`;
  const last = lastEdits.get(buffer);
  if (last?.key === key) return last.edited;

  const channels = applyTrim(
    Array.from({ length: buffer.numberOfChannels }, (_, i) =>
      buffer.getChannelData(i),
    ),
    editAtRate(edit, buffer.sampleRate / (fileRate || buffer.sampleRate)),
    buffer.sampleRate,
  );
  const edited = ctx.createBuffer(
    channels.length,
    channels[0].length,
    tunedRate(buffer.sampleRate, edit.tuneCents),
  );
  channels.forEach((channel, i) => edited.getChannelData(i).set(channel));
  lastEdits.set(buffer, { edited, key });
  return edited;
}

/** Tells one trim and tuning from another; its key is only a label */
export function editKey(edit: SampleEdit): string {
  return isEdited(edit)
    ? `${edit.trimStartFrames ?? 0}-${edit.trimEndFrames ?? ""}/${edit.tuneCents}`
    : "";
}

/** A slot's audio as its sample is trimmed and tuned, or null if it's empty */
export async function loadEditedAudio(
  slot: SampleAudioSlot,
  sample: EditedSample,
  ctx: BaseAudioContext = getSharedAudioContext(),
): Promise<AudioBuffer | null> {
  const buffer = await loadSampleAudio(slot, ctx);
  return (
    buffer &&
    editedAudio(ctx, buffer, editOfSample(sample), sample.wav_sample_rate)
  );
}

/** A trim counted in the file's frames, in the decoded audio's */
function editAtRate(edit: SampleEdit, ratio: number): SampleEdit {
  const scale = (frames: null | number) =>
    frames === null ? null : Math.round(frames * ratio);
  return {
    ...edit,
    trimEndFrames: scale(edit.trimEndFrames),
    trimStartFrames: scale(edit.trimStartFrames),
  };
}
