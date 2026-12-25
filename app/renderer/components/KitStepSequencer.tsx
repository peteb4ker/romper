import type { KitEdit, Sample } from "@romper/shared/db/schema";
import type { SequenceId, SequenceOrder } from "@romper/shared/sequenceTypes";
import type { SliceStep } from "@romper/shared/sliceTypes";
import type { AnyUndoAction, SequenceSnapshot } from "@romper/shared/undoTypes";

import React from "react";

import type { SlotPlaybackStore } from "./hooks/kit-management/slotPlaybackStore";
import type { SliceView } from "./hooks/shared/sliceConstants";
import type { PlayOptions, SequenceUndo, StopHandle } from "./kitTypes";

import { isModalDialogOpen } from "../utils/modalDialog";
import { useKeepBeat } from "../utils/SettingsContext";
import { slotSampleSource } from "../utils/slotKey";
import CarriedBeatBar from "./CarriedBeatBar";
import {
  type Beat,
  useCarriedBeat,
} from "./hooks/kit-management/useCarriedBeat";
import { useKitStepSequencerLogic } from "./hooks/kit-management/useKitStepSequencerLogic";
import { useSequenceHistory } from "./hooks/kit-management/useSequenceHistory";
import { useSequencerSession } from "./hooks/kit-management/useSequencerSession";
import {
  type SlicerVoiceData,
  useSlicerEditor,
  useVoiceSliceSettings,
} from "./hooks/kit-management/useSlicerEditor";
import {
  type Sequence,
  sequenceAt,
  sequenceOf,
  toSnapshot,
  usesB,
} from "./hooks/shared/sequences";
import {
  layOutStarterBeat,
  type StarterBeat,
} from "./hooks/shared/starterBeats";
import {
  createDefaultStepPattern,
  ensureValidStepPattern,
  type FocusedStep,
  NUM_VOICES,
  SAMPLE_MODE_LABELS,
  type SampleMode,
} from "./hooks/shared/stepPatternConstants";
import { useBpm } from "./hooks/shared/useBpm";
import { useLatestRef } from "./hooks/shared/useLatestRef";
import { useSequenceOrder } from "./hooks/shared/useSequenceOrder";
import { useSettingSave } from "./hooks/shared/useSettingSave";
import { useSliceSteps } from "./hooks/shared/useSliceSteps";
import { useSwing } from "./hooks/shared/useSwing";
import { useSwingHint } from "./hooks/shared/useSwingHint";
import { useTimeouts } from "./hooks/shared/useTimeouts";
import { useLedBeat } from "./led-matrix/useLedBeat";
import SequenceBar from "./SequenceBar";
import { SequencerKeysOverlay } from "./SequencerHelp";
import {
  PAD_GAP,
  PADS_LEFT,
  ROW_GAP,
  SEQUENCER_VARS,
  STEPS_SPAN,
} from "./sequencerLayout";
import SliceStrip from "./SliceStrip";
import StepSequencerControls from "./StepSequencerControls";
import StepSequencerDrawer from "./StepSequencerDrawer";
import StepSequencerGrid from "./StepSequencerGrid";

export interface StereoLinks {
  linkedSecondaries: Set<number>;
  primaryLabels: Record<number, string>;
}

interface KitStepSequencerProps {
  bpm?: number;
  gridRef?: React.RefObject<HTMLDivElement>;
  /** Whether a slot of a kit has loaded its sample, or can't */
  isSlotLoaded?: (kitName: string, voice: number, slot: number) => boolean;
  kitName: string;
  /** The kit's sample rows, which say which file each slot holds */
  kitSamples?: Sample[];
  /**
   * Called as another kit comes on screen while the sequencer plays: what
   * plays the leaving kit's samples until the next bar line
   */
  letGoOfKit?: () => NonNullable<KitStepSequencerProps["onPlaySequencerHit"]>;
  /** Records sequencer edits on the kit's undo stack. */
  onAddUndoAction?: (action: AnyUndoAction) => void;
  /** Called once main has saved a kit's BPM, to patch the loaded kit (#565) */
  onBpmSaved?: (kitName: string, bpm: number) => void;
  /** Makes a sample its voice's first; unset where the kit can't be edited */
  onMakeFirst?: (voice: number, slot: number) => Promise<boolean>;
  /** Tells the user a sequencer edit wasn't saved (RE-91, #511) */
  onMessage?: (text: string, type?: string, duration?: number) => void;
  onPlaySample: (
    voice: number,
    slot: number,
    volume?: number,
    options?: PlayOptions,
  ) => void;
  /** Plays a sequencer hit at once, without a render (#900) */
  onPlaySequencerHit?: (
    voice: number,
    slot: number,
    volume?: number,
    options?: PlayOptions,
  ) => StopHandle | void;
  /** Called once main has saved a kit's swing, to patch the loaded kit */
  onSwingSaved?: (kitName: string, swing: number) => void;
  /** Told each voice's level (0-100), so previews play at it (#895) */
  onVoiceLevelsChange?: (levels: Record<number, number>) => void;
  /** Called once main saved a voice setting, with the kit it returned (#452) */
  onVoiceSettingChanged?: (edited?: KitEdit) => Promise<void> | void;
  samples: { [voice: number]: string[] };
  /** Slot selected in the voice panels; the slice strip shows it. */
  selectedSampleIdx?: number;
  selectedVoice?: number;
  /** The order the kit's sequences play in */
  sequenceOrder?: string;
  sequencerOpen: boolean;
  sequenceUndo?: SequenceUndo;
  setSequencerOpen: (open: boolean) => void;
  /** Resolves to whether main saved the pattern */
  setStepPattern: (
    pattern: number[][],
    sequence?: SequenceId,
  ) => Promise<boolean>;
  slicerDivision?: null | number;
  sliceSteps?: (null | SliceStep)[][] | null;
  /** Sequence B's slices; null while it plays A's */
  sliceStepsB?: (null | SliceStep)[][] | null;
  /** The slots' decoded samples, which the rows draw */
  slotPlayback?: SlotPlaybackStore;
  stepPattern: null | number[][];
  /** Sequence B's steps; null until it's used */
  stepPatternB?: null | number[][];
  /** The kit's saved swing, 50 to 75 */
  swing?: number;
  voices?: VoiceData[];
  /** Its old loop conditions didn't fit A and B exactly, and the note
   * saying so hasn't been dismissed */
  wasApproximated?: boolean;
}

type SequencerVoices = KitStepSequencerProps["voices"];

interface VoiceData extends SlicerVoiceData {
  sample_mode?: string;
  stereo_mode?: boolean;
  voice_alias?: null | string;
  voice_number: number;
  voice_volume?: number;
}

/** Each voice's sample mode: the loaded voices', or "first" until they load */
function modesFromVoices(voices: SequencerVoices): Record<number, SampleMode> {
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

/** The filled slot after the one being tried, or after the first */
function nextSlot(samples: string[], tried?: number): number | undefined {
  const slots = samples.flatMap((name, slot) => (name ? [slot] : []));
  return slots[(slots.indexOf(tried ?? slots[0]) + 1) % slots.length];
}

/** The slices a row's steps start at, leaving out random ones */
function slicesUsed(
  steps: number[] = [],
  sliceSteps: (null | SliceStep)[] = [],
  views: SliceView[] = [],
): Set<number> {
  const used = views.filter(
    (_, step) => steps[step] > 0 && !sliceSteps[step]?.random,
  );
  return new Set(used.map((view) => view.startSlice));
}

/** The voices linked as stereo pairs */
function stereoLinksOf(voices: SequencerVoices): StereoLinks {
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

/** The tempo and swing dials. A carried beat's don't save. */
function tempoDials(
  isCarried: boolean,
  beat: Beat,
  adjust: (change: Partial<Pick<Beat, "bpm" | "swing">>) => void,
  bpmLogic: ReturnType<typeof useBpm>,
  swingLogic: ReturnType<typeof useSwing>,
) {
  if (!isCarried) return { bpmLogic, swingLogic };
  return {
    bpmLogic: {
      ...bpmLogic,
      bpm: beat.bpm,
      setBpm: (bpm: number) => adjust({ bpm }),
    },
    swingLogic: {
      ...swingLogic,
      setSwing: (swing: number) => adjust({ swing }),
      swing: beat.swing,
    },
  };
}

/** Each voice's level: the loaded voices', or 100 until they load */
function volumesFromVoices(voices: SequencerVoices): Record<number, number> {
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

/** The rows with one replaced */
function withRow<T>(rows: T[][], index: number, row: T[]): T[][] {
  return rows.map((current, i) => (i === index ? [...row] : current));
}

/** Says a kit's old loop conditions couldn't be kept exactly */
const SequenceNote: React.FC<{ onDismiss: () => void }> = ({ onDismiss }) => (
  <div
    className="flex items-center gap-3 mb-2 mr-10 px-3 py-1.5 rounded-md border border-border-default bg-surface-2 text-xs text-text-primary"
    data-testid="sequence-note"
    role="status"
  >
    <span className="flex-1">
      This beat used loop conditions. Sequences A and B can&apos;t repeat them
      exactly, so check how it sounds.
    </span>
    <button
      className="btn-secondary h-6 px-2"
      data-testid="dismiss-sequence-note"
      onClick={onDismiss}
      type="button"
    >
      OK
    </button>
  </div>
);

const KitStepSequencer: React.FC<KitStepSequencerProps> = (props) => {
  // Destructure props used inside useCallback to satisfy exhaustive-deps
  // without depending on the whole `props` object.
  const {
    kitName,
    onBpmSaved,
    onMessage,
    onVoiceLevelsChange,
    onVoiceSettingChanged,
  } = props;

  // The kit on screen, so a save that fails after you step to another kit
  // doesn't put its value back on the new kit's voice (#565)
  const kitRef = useLatestRef(kitName);

  // Manage BPM state at this level to ensure sequencer logic gets live updates
  const bpmLogic = useBpm({
    initialBpm: props.bpm,
    kitName,
    onMessage,
    onSaved: onBpmSaved,
  });
  const swingLogic = useSwing({
    initialSwing: props.swing,
    kitName,
    onMessage,
    onSaved: props.onSwingSaved,
  });

  const { order: ownOrder, setOrder: setOwnOrder } = useSequenceOrder({
    initialOrder: props.sequenceOrder,
    kitName,
    onMessage,
    onSaved: onVoiceSettingChanged,
  });

  // The beat on screen: the kit's own, or one carried over from another
  // kit, which plays but isn't saved here
  const { keepBeat, setKeepBeat } = useKeepBeat();
  const { bpm: ownBpm } = bpmLogic;
  const { swing: ownSwing } = swingLogic;
  const ownStepPattern = props.stepPattern;
  const ownStepPatternB = props.stepPatternB ?? null;
  const ownBeat = React.useMemo<Beat>(
    () => ({
      bpm: ownBpm,
      order: ownOrder,
      stepPattern: ensureValidStepPattern(ownStepPattern),
      stepPatternB: ownStepPatternB,
      swing: ownSwing,
    }),
    [ownBpm, ownOrder, ownStepPattern, ownStepPatternB, ownSwing],
  );
  const {
    adjust: adjustCarried,
    beat,
    carriedFrom,
    drop: dropCarried,
  } = useCarriedBeat({ keepBeat, kitName, own: ownBeat });
  const isCarried = carriedFrom !== null;
  // A carried beat's steps can't be edited: the undo stack is for saved
  // kits, so Cmd+Z would undo something else. The bar says what to do.
  const [refusedIn, setRefusedIn] = React.useState<null | string>(null);
  const refuseEdit = React.useCallback(() => setRefusedIn(kitName), [kitName]);

  const {
    follow,
    followPlaying,
    setFollow,
    setShown,
    shown,
    silentVoices,
    soloed,
    stopTrying,
    toggleMute,
    toggleSolo,
    triedSlots,
    trySlot,
    voiceMutes,
  } = useSequencerSession({ isCarried, kitName });

  // Voice volume state — initialized from voice data, managed locally
  const [voiceVolumes, setVoiceVolumes] = React.useState<
    Record<number, number>
  >(() => volumesFromVoices(props.voices));
  React.useEffect(() => {
    onVoiceLevelsChange?.(voiceVolumes);
  }, [onVoiceLevelsChange, voiceVolumes]);

  // Sample mode state — initialized from voice data, managed locally
  const [sampleModes, setSampleModes] = React.useState<
    Record<number, SampleMode>
  >(() => modesFromVoices(props.voices));

  // Level and sample mode saves: a failed one goes back and says so (RE-91)
  const { reset: resetVolumeSaves, save: saveVolume } = useSettingSave<
    number,
    number,
    KitEdit
  >();
  const { reset: resetModeSaves, save: saveMode } = useSettingSave<
    number,
    SampleMode,
    KitEdit
  >();

  // Sync state from voice data when it arrives/changes
  const showVoices = (voices: SequencerVoices) => {
    if (!voices?.length) return;
    setVoiceVolumes(volumesFromVoices(voices));
    setSampleModes(modesFromVoices(voices));
  };
  const [shownVoices, setShownVoices] = React.useState(props.voices);
  if (shownVoices !== props.voices) {
    setShownVoices(props.voices);
    showVoices(props.voices);
  }
  React.useEffect(() => {
    if (!props.voices?.length) return;
    resetVolumeSaves();
    resetModeSaves();
  }, [props.voices, resetVolumeSaves, resetModeSaves]);

  // A level slider drag saves each step; the kit the latest save returned
  // is shown once the drag has paused (#452)
  const timeouts = useTimeouts();
  const refreshTimerRef = React.useRef<null | ReturnType<typeof setTimeout>>(
    null,
  );
  const debouncedRefresh = React.useCallback(
    (edited?: KitEdit) => {
      timeouts.clear(refreshTimerRef.current);
      refreshTimerRef.current = timeouts.set(() => {
        void onVoiceSettingChanged?.(edited);
      }, 500);
    },
    [onVoiceSettingChanged, timeouts],
  );

  // Handle volume change — update local state + persist via IPC
  const handleVolumeChange = React.useCallback(
    (voiceNumber: number, volume: number) => {
      const setVolume = (value: number) =>
        setVoiceVolumes((prev) => ({ ...prev, [voiceNumber]: value }));
      setVolume(volume);
      void saveVolume({
        current: voiceVolumes[voiceNumber] ?? 100,
        key: voiceNumber,
        onSaved: debouncedRefresh,
        report: (saved) =>
          onMessage?.(
            `Couldn't save the level for voice ${voiceNumber}, so it's back to ${saved}. Try again.`,
            "error",
          ),
        restore: (saved) => {
          if (kitRef.current === kitName) setVolume(saved);
        },
        send: () =>
          globalThis.electronAPI?.updateVoiceVolume?.(
            kitName,
            voiceNumber,
            volume,
          ),
        value: volume,
        what: `the level for voice ${voiceNumber}`,
      });
    },
    [kitName, kitRef, debouncedRefresh, onMessage, saveVolume, voiceVolumes],
  );

  // Handle sample mode change — update local state + persist via IPC
  const handleSampleModeChange = React.useCallback(
    (voiceNumber: number, mode: SampleMode) => {
      const setMode = (value: SampleMode) =>
        setSampleModes((prev) => ({ ...prev, [voiceNumber]: value }));
      setMode(mode);
      stopTrying(voiceNumber);
      void saveMode({
        current: sampleModes[voiceNumber] ?? "first",
        key: voiceNumber,
        onSaved: (edited) => void onVoiceSettingChanged?.(edited),
        report: (saved) =>
          onMessage?.(
            `Couldn't save the sample mode for voice ${voiceNumber}, so it's back to ${SAMPLE_MODE_LABELS[saved]}. Try again.`,
            "error",
          ),
        restore: (saved) => {
          if (kitRef.current === kitName) setMode(saved);
        },
        send: () =>
          globalThis.electronAPI?.updateVoiceSampleMode?.(
            kitName,
            voiceNumber,
            mode,
          ),
        value: mode,
        what: `the sample mode for voice ${voiceNumber}`,
      });
    },
    [
      kitName,
      kitRef,
      onMessage,
      onVoiceSettingChanged,
      saveMode,
      sampleModes,
      stopTrying,
    ],
  );

  // Compute stereo-linked voice pairs from voice data
  const stereoLinks = React.useMemo(
    () => stereoLinksOf(props.voices),
    [props.voices],
  );

  // Slicer: per-step slice data, kit-wide division, per-voice settings
  const slicerData = useSliceSteps({
    initialDivision: props.slicerDivision,
    initialSliceSteps: props.sliceSteps,
    kitName,
    onMessage,
    onSaved: onVoiceSettingChanged,
  });
  const slicesB = useSliceSteps({
    initialSliceSteps: props.sliceStepsB,
    kitName,
    onMessage,
    onSaved: onVoiceSettingChanged,
    sequence: "B",
  });
  const { setSliceSteps: setSliceStepsA } = slicerData;
  const { setSliceSteps: setSliceStepsB } = slicesB;
  const setSliceSteps = React.useCallback(
    (steps: (null | SliceStep)[][], sequence: SequenceId) =>
      sequence === "B" ? setSliceStepsB(steps) : setSliceStepsA(steps),
    [setSliceStepsA, setSliceStepsB],
  );

  // The kit's own sequences, and what's on screen and plays: the same, or
  // a carried beat's steps with this kit's slices
  const ownSnapshot = React.useMemo<SequenceSnapshot>(
    () => ({
      sliceSteps: slicerData.sliceSteps,
      sliceStepsB: slicesB.ownSliceSteps,
      stepPattern: ownBeat.stepPattern,
      stepPatternB: ownBeat.stepPatternB,
    }),
    [
      ownBeat.stepPattern,
      ownBeat.stepPatternB,
      slicerData.sliceSteps,
      slicesB.ownSliceSteps,
    ],
  );
  const sequences = React.useMemo<Record<SequenceId, Sequence>>(() => {
    const snapshot = {
      ...ownSnapshot,
      stepPattern: beat.stepPattern,
      stepPatternB: beat.stepPatternB,
    };
    return { A: sequenceOf(snapshot, "A"), B: sequenceOf(snapshot, "B") };
  }, [beat.stepPattern, beat.stepPatternB, ownSnapshot]);

  // Every step and slice edit goes on the kit's undo stack
  const history = useSequenceHistory({
    kitName,
    onAddUndoAction: props.onAddUndoAction,
    onReplaced: onVoiceSettingChanged,
    sequence: shown,
    setSliceSteps,
    setStepPattern: props.setStepPattern,
    snapshot: ownSnapshot,
  });
  const { replaceSequence, startB } = history;

  /** An edit of several parts of the sequence, such as a cleared row */
  const editSequence = React.useCallback(
    async (...edit: Parameters<typeof replaceSequence>) => {
      if (isCarried) {
        refuseEdit();
        return;
      }
      if (!(await replaceSequence(...edit))) {
        onMessage?.("Couldn't change the beat. Try again.", "error");
      }
    },
    [isCarried, onMessage, refuseEdit, replaceSequence],
  );

  /** An edit of the sequence on screen */
  const editShown = (
    change: (now: Sequence) => Partial<Sequence>,
    description: string,
  ) =>
    void editSequence(
      (now) => toSnapshot(shown, change(sequenceOf(now, shown))),
      description,
    );

  const handleClearAll = () =>
    editShown(
      () => ({ stepPattern: createDefaultStepPattern() }),
      `Clear all steps of sequence ${shown}`,
    );

  const handleClearRow = (voiceIdx: number) =>
    editShown(
      (now) => ({
        stepPattern: withRow(
          now.stepPattern,
          voiceIdx,
          createDefaultStepPattern()[0],
        ),
      }),
      `Clear the steps on voice ${voiceIdx + 1}`,
    );

  const handleCopyRow = (from: number, to: number) =>
    editShown(
      (now) => ({
        sliceSteps: withRow(now.sliceSteps, to, now.sliceSteps[from]),
        stepPattern: withRow(now.stepPattern, to, now.stepPattern[from]),
      }),
      `Copy the steps on voice ${from + 1} to voice ${to + 1}`,
    );

  const handleStarterBeat = (starter: StarterBeat) => {
    const names = Object.fromEntries(
      (props.voices ?? []).map((v) => [v.voice_number, v.voice_alias]),
    );
    editShown(
      () => ({
        stepPattern: layOutStarterBeat(
          starter,
          names,
          stereoLinks.linkedSecondaries,
        ),
      }),
      `Use the ${starter.name} beat`,
    );
  };

  /** Make the sequence that isn't on screen a copy of the one that is */
  const handleCopySequence = () => {
    const target: SequenceId = shown === "A" ? "B" : "A";
    void editSequence(
      (now) => toSnapshot(target, sequenceOf(now, shown)),
      `Copy sequence ${shown} to ${target}`,
      target,
    );
  };

  /** B becomes a copy of A the first time it's used in a saved beat */
  const readyB = async (): Promise<boolean> => {
    if (isCarried || (await startB())) return true;
    onMessage?.("Couldn't start sequence B. Try again.", "error");
    return false;
  };

  const handleShow = (sequence: SequenceId) => {
    setFollow(false);
    setShown(sequence);
    if (sequence === "B") void readyB();
  };

  const handleOrderChange = async (order: SequenceOrder) => {
    if (isCarried) {
      adjustCarried({ order });
      return;
    }
    if (usesB(order) && !(await readyB())) return;
    if (kitRef.current === kitName) await setOwnOrder(order);
  };

  const handleDismissNote = async () => {
    const result = await globalThis.electronAPI?.dismissSequenceNote?.(kitName);
    if (result?.success) void onVoiceSettingChanged?.(result.data);
    else onMessage?.("Couldn't dismiss the note. Try again.", "error");
  };

  const handleKeepBeatChange = async (keep: boolean) => {
    if (!(await setKeepBeat?.(keep))) {
      onMessage?.(
        `Couldn't turn Keep this beat ${keep ? "on" : "off"}. Try again.`,
        "error",
      );
    }
  };

  /** Save the carried beat in this kit, in place of its own */
  const handleUseCarried = async () => {
    const saved = await replaceSequence(
      () => ({
        stepPattern: beat.stepPattern,
        stepPatternB: beat.stepPatternB,
      }),
      `Use ${carriedFrom}'s beat`,
    );
    if (!saved) {
      onMessage?.(
        `Couldn't save ${carriedFrom}'s beat in ${kitName}. Try again.`,
        "error",
      );
      return;
    }
    if (kitRef.current !== kitName) return;
    if (beat.bpm !== bpmLogic.bpm) void bpmLogic.setBpm(beat.bpm);
    if (beat.order !== ownOrder) void setOwnOrder(beat.order);
    if (beat.swing !== swingLogic.swing) void swingLogic.setSwing(beat.swing);
    dropCarried();
  };

  const dials = tempoDials(
    isCarried,
    beat,
    adjustCarried,
    bpmLogic,
    swingLogic,
  );

  const setSwing = useSwingHint({
    kitName,
    onMessage,
    samples: props.samples,
    setSwing: dials.swingLogic.setSwing,
    stepPatterns: Array.from(
      beat.order,
      (_, bar) => sequences[sequenceAt(beat.order, bar)].stepPattern,
    ),
  });

  const handleSliceSettingSaved = React.useCallback(
    (edited?: KitEdit) => void onVoiceSettingChanged?.(edited),
    [onVoiceSettingChanged],
  );
  const { sliceSettings, updateSliceSettings } = useVoiceSliceSettings(
    kitName,
    props.voices,
    handleSliceSettingSaved,
    onMessage,
  );

  // The slicer editor needs the sequencer logic and vice versa; these refs
  // bridge the two callbacks the logic hook calls into the slicer.
  const gridKeyRef = React.useRef<
    (e: React.KeyboardEvent<HTMLDivElement>, focus: FocusedStep) => boolean
  >(() => false);
  const sliceTriggeredRef = React.useRef<
    (voiceNumber: number, view: SliceView) => void
  >(() => {});
  const onGridKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>, focus: FocusedStep) =>
      gridKeyRef.current(e, focus),
    [],
  );
  const onSliceTriggered = React.useCallback(
    (voiceNumber: number, view: SliceView) =>
      sliceTriggeredRef.current(voiceNumber, view),
    [],
  );

  // Pass the current BPM from bpmLogic to sequencer logic for live updates
  const logic = useKitStepSequencerLogic({
    ...props,
    bpm: beat.bpm,
    letGoOfKit: props.letGoOfKit,
    onEditRefused: isCarried ? refuseEdit : undefined,
    onGridKeyDown,
    onPlaySample: props.onPlaySequencerHit ?? props.onPlaySample,
    onSliceTriggered,
    order: beat.order,
    sampleModes,
    sequences,
    setStepPattern: history.setStepPattern,
    slicerDivision: slicerData.slicerDivision,
    sliceSettings,
    stepPattern: sequences[shown].stepPattern,
    stereoLinks,
    swing: beat.swing,
    triedSlots,
    voiceMutes: silentVoices,
    voiceVolumes,
  });

  const { isSeqPlaying, playingBar } = logic;
  // The kit on screen's bar, once it's the one that plays
  const shownKitsBar = isSeqPlaying && !logic.heldKit ? playingBar : undefined;
  followPlaying(shownKitsBar?.sequence);
  useLedBeat({
    bpm: beat.bpm,
    kitName,
    playing: isSeqPlaying,
    samples: props.kitSamples,
    silentVoices,
    step: logic.currentSeqStep,
    stepPattern: sequences[shownKitsBar?.sequence ?? shown].stepPattern,
    volumes: voiceVolumes,
  });
  const shownSliceSteps = sequences[shown].sliceSteps;

  /** Play a row's sample as a click on its slot does */
  const { onPlaySample } = props;
  const playRow = (voiceNumber: number, slot = triedSlots[voiceNumber] ?? 0) =>
    onPlaySample(voiceNumber, slot, voiceVolumes[voiceNumber]);

  const handleTryNext = (voiceNumber: number) => {
    const next = nextSlot(
      props.samples[voiceNumber] ?? [],
      triedSlots[voiceNumber],
    );
    if (next === undefined) return;
    trySlot(voiceNumber, next);
    // While the beat plays, it plays it
    if (!isSeqPlaying) playRow(voiceNumber, next);
  };

  const { onMakeFirst } = props;
  const handleMakeFirst =
    onMakeFirst &&
    (async (voiceNumber: number) => {
      const slot = triedSlots[voiceNumber];
      if (slot && (await onMakeFirst(voiceNumber, slot))) {
        stopTrying(voiceNumber);
      }
    });

  const slicer = useSlicerEditor({
    focusedStep: logic.focusedStep,
    isSeqPlaying,
    kitName,
    onPlaySample,
    samples: props.samples,
    selectedSampleIdx: props.selectedSampleIdx,
    selectedVoice: props.selectedVoice,
    setFocusedStep: logic.setFocusedStep,
    setSliceSteps: history.setSliceSteps,
    slicerDivision: slicerData.slicerDivision,
    sliceSettings,
    sliceSteps: shownSliceSteps,
    stepPattern: logic.safeStepPattern,
    toggleStep: logic.toggleStep,
    updateSliceSettings,
    voiceVolumes,
  });
  React.useLayoutEffect(() => {
    gridKeyRef.current = (e, focus) => {
      const isPlain = !e.metaKey && !e.ctrlKey && !e.altKey;
      if (isPlain && (e.key === "1" || e.key === "2")) {
        handleShow(e.key === "1" ? "A" : "B");
        return true;
      }
      return slicer.handleGridKeyDown(e, focus);
    };
    sliceTriggeredRef.current = slicer.handleSliceTriggered;
  });

  const sliceEnabled = React.useMemo(() => {
    const enabled: Record<number, boolean> = {};
    for (const [voice, settings] of Object.entries(sliceSettings)) {
      enabled[Number(voice)] = settings.enabled;
    }
    return enabled;
  }, [sliceSettings]);

  const sliceUnavailable = React.useMemo(() => {
    const unavailable: Record<number, boolean> = {};
    for (let v = 1; v <= NUM_VOICES; v++) {
      unavailable[v] = !(props.samples[v] ?? []).some(Boolean);
    }
    return unavailable;
  }, [props.samples]);

  const voiceNames = React.useMemo(
    () =>
      Object.fromEntries(
        (props.voices ?? []).map((v) => [v.voice_number, v.voice_alias]),
      ),
    [props.voices],
  );

  // The shortcut overlay: "?" toggles it while the sequencer shows
  const [keysOpen, setKeysOpen] = React.useState(false);
  const { gridRefInternal } = logic;
  const gridRefProp = props.gridRef;
  const closeKeys = React.useCallback(() => {
    setKeysOpen(false);
    (gridRefProp || gridRefInternal).current?.focus();
  }, [gridRefProp, gridRefInternal]);
  // Closing the sequencer closes the overlay
  if (!props.sequencerOpen && keysOpen) setKeysOpen(false);
  React.useEffect(() => {
    if (!props.sequencerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.defaultPrevented || isModalDialogOpen()) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest?.("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      setKeysOpen((open) => !open);
    };
    globalThis.addEventListener("keydown", onKeyDown);
    return () => globalThis.removeEventListener("keydown", onKeyDown);
  }, [props.sequencerOpen]);

  const editingVoice = slicer.editingVoice;
  const editingIdx = editingVoice == null ? -1 : editingVoice - 1;
  // The file in the slot the strip shows, so it loads another file that
  // takes the slot (#575)
  const displayedSource = slotSampleSource(
    props.kitSamples?.find(
      (row) =>
        row.voice_number === editingVoice &&
        row.slot_number === slicer.displayedSlot,
    ),
    slicer.displayedSample,
  );
  const editingRowOn = (step: number) =>
    (logic.safeStepPattern[editingIdx]?.[step] ?? 0) > 0;
  const selectedStep = slicer.selectedStep;
  const hover = slicer.hoverStep;
  const usedSlices = React.useMemo(
    () =>
      slicesUsed(
        logic.safeStepPattern[editingIdx],
        shownSliceSteps[editingIdx],
        slicer.sliceViews[editingIdx],
      ),
    [editingIdx, logic.safeStepPattern, shownSliceSteps, slicer.sliceViews],
  );

  return (
    <StepSequencerDrawer
      sequencerOpen={props.sequencerOpen}
      setSequencerOpen={props.setSequencerOpen}
    >
      <div
        className="relative flex flex-col"
        data-testid="kit-step-sequencer-body"
        style={SEQUENCER_VARS}
      >
        {slicer.editorOpen && editingVoice != null && (
          <SliceStrip
            canUndo={props.sequenceUndo?.canUndo ?? false}
            division={slicerData.slicerDivision}
            editingVoice={editingVoice}
            hoverView={
              hover?.voice === editingIdx &&
              hover.step !== selectedStep &&
              editingRowOn(hover.step)
                ? (slicer.sliceViews[editingIdx]?.[hover.step] ?? null)
                : null
            }
            kitName={kitName}
            notice={slicer.notice}
            onAssign={slicer.assignSlice}
            onAudition={slicer.auditionSlice}
            onClose={slicer.closeEditor}
            onDivisionChange={(d) => void slicerData.setSlicerDivision(d)}
            onRoll={() => slicer.roll(editingVoice)}
            onSelectVoice={slicer.setEditingVoice}
            onSettingsChange={(update) =>
              slicer.handleSliceSettingsChange(editingVoice, update)
            }
            onUndo={() => props.sequenceUndo?.undo()}
            playingView={
              slicer.playingSlice?.voiceNumber === editingVoice
                ? slicer.playingSlice.view
                : null
            }
            sampleName={slicer.displayedSample}
            sampleSource={displayedSource}
            selectedStep={selectedStep}
            selectedStepRandom={
              selectedStep != null &&
              (shownSliceSteps[editingIdx]?.[selectedStep]?.random ?? false)
            }
            selectedView={
              selectedStep == null
                ? null
                : (slicer.sliceViews[editingIdx]?.[selectedStep] ?? null)
            }
            settings={sliceSettings[editingVoice]}
            sliceVoices={slicer.sliceVoices}
            slotIndex={slicer.displayedSlot}
            usedSlices={usedSlices}
            voiceLabel={
              stereoLinks.primaryLabels[editingVoice] ?? String(editingVoice)
            }
            waveformStyle={{
              // Under the strip's 1px border and 8px padding, so slice
              // columns line up with the step columns below
              marginLeft: PADS_LEFT - 9 - PAD_GAP / 2,
              width: STEPS_SPAN,
            }}
          />
        )}
        {isCarried && (
          <CarriedBeatBar
            editRefused={refusedIn === kitName}
            from={carriedFrom}
            kitName={kitName}
            onShowOwn={dropCarried}
            onUse={() => void handleUseCarried()}
          />
        )}
        {props.wasApproximated && !isCarried && (
          <SequenceNote onDismiss={() => void handleDismissNote()} />
        )}
        <div className="flex flex-col" style={{ gap: ROW_GAP }}>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <StepSequencerControls
              beatMenu={{
                keepBeat,
                onClear: handleClearAll,
                onKeepBeatChange:
                  setKeepBeat && ((keep) => void handleKeepBeatChange(keep)),
                onStarterBeat: handleStarterBeat,
              }}
              bpmLogic={dials.bpmLogic}
              isSeqPlaying={logic.isSeqPlaying}
              kitName={props.kitName}
              onShowKeys={() => setKeysOpen(true)}
              setIsSeqPlaying={logic.setIsSeqPlaying}
              swingLogic={{ ...dials.swingLogic, setSwing }}
            />
            <SequenceBar
              follow={follow}
              onCopy={handleCopySequence}
              onFollowChange={setFollow}
              onOrderChange={(order) => void handleOrderChange(order)}
              onShow={handleShow}
              order={beat.order}
              patterns={{
                A: sequences.A.stepPattern,
                B: sequences.B.stepPattern,
              }}
              playing={
                shownKitsBar && { ...shownKitsBar, step: logic.currentSeqStep }
              }
              shown={shown}
            />
          </div>
          {/* Grid with integrated voice controls on right */}
          <StepSequencerGrid
            ariaLabel={`Step sequencer grid, sequence ${shown}`}
            currentSeqStep={logic.currentSeqStep}
            firingVoices={logic.firingVoices}
            focusedStep={logic.focusedStep}
            gridRef={props.gridRef || logic.gridRefInternal}
            handleStepGridKeyDown={logic.handleStepGridKeyDown}
            heldKit={logic.heldKit}
            isSeqPlaying={logic.isSeqPlaying}
            isShownPlaying={shownKitsBar?.sequence === shown}
            NUM_STEPS={logic.NUM_STEPS}
            NUM_VOICES={logic.NUM_VOICES}
            onClearRow={handleClearRow}
            onCopyRow={handleCopyRow}
            onCycleStrength={logic.cycleStrength}
            onMakeFirst={
              handleMakeFirst && ((voice) => void handleMakeFirst(voice))
            }
            onMuteToggle={toggleMute}
            onPaintSteps={logic.paintSteps}
            onPlayRow={playRow}
            onSampleModeChange={handleSampleModeChange}
            onSliceStepUpdate={slicer.updateSliceStep}
            onSliceToggle={slicer.handleSliceToggle}
            onSoloToggle={toggleSolo}
            onStepClick={slicer.handleStepClick}
            onStepHover={slicer.setHoverStep}
            onStepVelocity={logic.setStepVelocity}
            onStepWheel={slicer.handleStepWheel}
            onTryNext={handleTryNext}
            onTryStop={stopTrying}
            onVolumeChange={handleVolumeChange}
            rolledSteps={slicer.rolledSteps}
            ROW_COLORS={logic.ROW_COLORS}
            safeStepPattern={logic.safeStepPattern}
            sampleModes={sampleModes}
            samples={props.samples}
            setFocusedStep={logic.setFocusedStep}
            sliceEnabled={sliceEnabled}
            slicerDivision={slicerData.slicerDivision}
            sliceSteps={shownSliceSteps}
            sliceUnavailable={sliceUnavailable}
            sliceViews={slicer.sliceViews}
            slotPlayback={props.slotPlayback}
            soloed={soloed}
            stereoLinks={stereoLinks}
            swing={beat.swing}
            toggleStep={logic.toggleStep}
            triedSlots={triedSlots}
            voiceMutes={voiceMutes}
            voiceNames={voiceNames}
            voiceVolumes={voiceVolumes}
          />
        </div>
        {keysOpen && <SequencerKeysOverlay onClose={closeKeys} />}
      </div>
    </StepSequencerDrawer>
  );
};

export default KitStepSequencer;
