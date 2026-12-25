import {
  NUM_VOICES,
  type SampleMode,
} from "./hooks/shared/stepPatternConstants";

/** What the sequencer and the kit preview read from a kit's voices */

export interface StereoLinks {
  linkedSecondaries: Set<number>;
  primaryLabels: Record<number, string>;
}

type KitVoices =
  | {
      sample_mode?: string;
      stereo_mode?: boolean;
      voice_number: number;
      voice_volume?: number;
    }[]
  | undefined;

/** Each voice's sample mode: the loaded voices', or "first" until they load */
export function modesFromVoices(voices: KitVoices): Record<number, SampleMode> {
  const modes: Record<number, SampleMode> = {};
  if (voices?.length) {
    for (const voice of voices) {
      modes[voice.voice_number] = (voice.sample_mode as SampleMode) || "first";
    }
    return modes;
  }
  for (let i = 1; i <= NUM_VOICES; i++) modes[i] = "first";
  return modes;
}

/** The voices linked as stereo pairs */
export function stereoLinksOf(voices: KitVoices): StereoLinks {
  const linkedSecondaries = new Set<number>();
  const primaryLabels: Record<number, string> = {};
  for (const voice of voices ?? []) {
    if (!voice.stereo_mode || voice.voice_number >= NUM_VOICES) continue;
    const secondary = voice.voice_number + 1;
    linkedSecondaries.add(secondary);
    primaryLabels[voice.voice_number] = `${voice.voice_number}+${secondary}`;
  }
  return { linkedSecondaries, primaryLabels };
}

/** Each voice's level: the loaded voices', or 100 until they load */
export function volumesFromVoices(voices: KitVoices): Record<number, number> {
  const volumes: Record<number, number> = {};
  if (voices?.length) {
    for (const voice of voices) {
      volumes[voice.voice_number] = voice.voice_volume ?? 100;
    }
    return volumes;
  }
  for (let i = 1; i <= NUM_VOICES; i++) volumes[i] = 100;
  return volumes;
}
