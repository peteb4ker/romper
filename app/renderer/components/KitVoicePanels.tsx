import type {
  KitEdit,
  KitWithRelations,
  Sample,
} from "@romper/shared/db/schema";
import type { SampleEditChange } from "@romper/shared/sampleEdit";
import type { AnyUndoAction } from "@romper/shared/undoTypes";

import { ArrowsClockwiseIcon, LinkIcon } from "@phosphor-icons/react";
import { toCapitalCase } from "@romper/shared/kitUtilsShared";
import {
  checkStereoLink,
  describeMissingSampleFile,
  describeMixdownNote,
  describeMonoOnStereoPair,
  describeQuarantineProblem,
  describeStereoDropPrompt,
  describeUnlink,
  isLinkedAutomatically,
  isStereoSample,
  planKitStereo,
  QUARANTINE_NOTICE,
  STEREO_LABELS,
  stereoSampleOf,
  type StereoSampleState,
} from "@romper/shared/stereoLinkRules";
import {
  describeScanKit,
  SCAN_KIT_LABEL,
} from "@romper/shared/storeCheckWording";
import React, { useId, useState } from "react";

import type { SlotPlaybackStore } from "./hooks/kit-management/slotPlaybackStore";
import type { SampleData, VoiceSamples } from "./kitTypes";

import { slotKey } from "../utils/slotKey";
import FindMissingFiles from "./FindMissingFiles";
import { removeMissingSamplesFromKit } from "./hooks/kit-management/removeMissingSamples";
import { useKitStoreFinding } from "./hooks/kit-management/storeCheckStore";
import { useKitVoicePanels } from "./hooks/kit-management/useKitVoicePanels";
import { useStereoHandling } from "./hooks/sample-management/useStereoHandling";
import {
  type AddedDropFile,
  type StereoDropHandlers,
} from "./hooks/shared/useExternalDragHandlers";
import { useLatestRef } from "./hooks/shared/useLatestRef";
import { useSettingSave } from "./hooks/shared/useSettingSave";
import KitVoicePanel from "./KitVoicePanel";
import RemoveMissingSamplesButton from "./RemoveMissingSamplesButton";
import SamplePanel from "./sample-tools/SamplePanel";
import { SampleToolsContext } from "./sample-tools/SampleToolsContext";
import { noteId, useSampleTools } from "./sample-tools/useSampleTools";
import ModalDialog from "./shared/ModalDialog";

/**
 * Gains turned on screen that main hasn't saved yet, by slotKey(voice,
 * slot), for one kit, so they never show on another (#628)
 */
interface GainEdits {
  gains: { [slotKey: string]: number };
  kitName: string;
}

interface KitVoicePanelsProps {
  flashVoices?: Set<number>; // Voices currently showing flash animation
  isEditable?: boolean; // Used directly in KitVoicePanel
  kit: KitWithRelations | null; // Used by useKitVoicePanels hook
  kitName: string; // Used by useKitVoicePanels hook
  onAddUndoAction?: (action: AnyUndoAction) => void;
  /** Shows trims and tunings main saved, as onGainSaved does a gain */
  onEditsSaved?: (kitName: string, changes: SampleEditChange[]) => void;
  /** Shows a gain main saved, and the kit as modified, without a reload (#452) */
  onGainSaved?: (
    kitName: string,
    voiceNumber: number,
    slotNumber: number,
    gainDb: number,
  ) => void;
  /**
   * Shows the kit after its stereo links change: as the change returned
   * it, or else read again (#452)
   */
  onKitUpdated?: (edited?: KitEdit) => Promise<void>;
  onMessage?: (text: string, type?: string, duration?: number) => void; // Refused links and drops
  onPlay: (voice: number, slot: number) => void; // Used by useKitVoicePanels hook
  /**
   * Rescans the kit: the missing-files notice offers it (#821), so a file
   * put back is found. Leave it out for no button.
   */
  onRescanKit?: () => void;
  // New props for drag-and-drop sample management (Task 5.2.2 & 5.2.3)
  onSampleAdd?: (
    voice: number,
    slotNumber: number,
    filePath: string,
  ) => Promise<boolean>;
  onSampleDelete?: (voice: number, slotNumber: number) => Promise<void>;
  // Task 22.2: Sample move operations with contiguity
  onSampleMove?: (
    fromVoice: number,
    fromSlot: number,
    toVoice: number,
    toSlot: number,
  ) => Promise<unknown>;
  onSampleSelect: (voice: number, idx: number) => void; // Used by useKitVoicePanels hook
  onSaveVoiceName: (voice: number, newName: string) => Promise<boolean> | void; // Used by useKitVoicePanels hook
  onStop: (voice: number, slot: number) => void; // Used by useKitVoicePanels hook
  onWaveformPlayingChange: (
    voice: number,
    slot: number,
    playing: boolean,
  ) => void; // Used by useKitVoicePanels hook
  samples: VoiceSamples; // Used by useKitVoicePanels hook
  /** Whether a rescan of the kit is running: the button waits for it */
  scanning?: boolean;
  selectedSampleIdx: number; // Used by useKitVoicePanels hook
  selectedVoice: number; // Used by useKitVoicePanels hook

  sequencerOpen: boolean; // Used by useKitVoicePanels hook
  setSelectedSampleIdx: (i: number) => void; // Used by useKitVoicePanels hook
  setSelectedVoice: (v: number) => void; // Used by useKitVoicePanels hook
  /** Each slot's playback, read by the slot itself (#482) */
  slotPlayback: SlotPlaybackStore;
}

/** Main refused a link or unlink; its message says why (#541) */
class StereoRefusal extends Error {}

/**
 * A kit's sample details (gain, WAV header) per slot, keyed by slotKey(voice,
 * slot), from the kit's sample rows. Not by file name: two slots can hold
 * files with the same name, and each has its own gain.
 */
function sampleMetadataOf(rows: Sample[]): { [slotKey: string]: SampleData } {
  const metadata: { [slotKey: string]: SampleData } = {};
  for (const sample of rows) {
    metadata[slotKey(sample.voice_number, sample.slot_number)] = {
      filename: sample.filename,
      gain_db: sample.gain_db ?? 0,
      slot_number: sample.slot_number,
      source_path: sample.source_path,
      source_status: sample.source_status,
      trim_end_frames: sample.trim_end_frames,
      trim_start_frames: sample.trim_start_frames,
      tune_cents: sample.tune_cents,
      tune_key: sample.tune_key,
      voice_number: sample.voice_number,
      wav_bit_depth: sample.wav_bit_depth ?? undefined,
      wav_bitrate: sample.wav_bitrate ?? undefined,
      wav_channels: sample.wav_channels ?? undefined,
      wav_format_tag: sample.wav_format_tag ?? undefined,
      wav_sample_rate: sample.wav_sample_rate ?? undefined,
    };
  }
  return metadata;
}

const NO_METADATA: { [slotKey: string]: SampleData } = {};

/** A gain as the knob shows it: "+3 dB", "0 dB", "-6 dB" */
function formatGain(db: number): string {
  const rounded = Math.round(db);
  return rounded > 0 ? `+${rounded} dB` : `${rounded} dB`;
}

const KitVoicePanels: React.FC<KitVoicePanelsProps> = (props) => {
  const hookProps = useKitVoicePanels({
    ...props,
    sequencerOpen: props.sequencerOpen,
    setSelectedSampleIdx: props.setSelectedSampleIdx,
    setSelectedVoice: props.setSelectedVoice,
  });

  // Stereo handling hook for voice linking
  const stereoHandling = useStereoHandling();

  // The details on screen come from the kit's sample rows, which every
  // reload of the kit brings, so they aren't asked for again (#452). A kit
  // listed without its rows has none to show: its gains are unknown and
  // previews don't play until reopening it loads them (#605, #636).
  const kitRows =
    props.kit?.name === hookProps.kitName ? props.kit.samples : undefined;
  const loadedMetadata = React.useMemo(
    () => (kitRows ? sampleMetadataOf(kitRows) : null),
    [kitRows],
  );
  const [gainEdits, setGainEdits] = useState<GainEdits | null>(null);
  // Slots whose latest gain on screen main hasn't answered for yet, with
  // that gain. A reload of the kit's rows keeps only these edits.
  const pendingGains = React.useRef(new Map<string, number>());
  const [shownRows, setShownRows] = useState(kitRows);
  if (shownRows !== kitRows) {
    setShownRows(kitRows);
    setGainEdits((prev) => {
      if (!prev) return prev;
      const kept = Object.entries(prev.gains).filter(
        ([key, gainDb]) => pendingGains.current.get(key) === gainDb,
      );
      if (kept.length === Object.keys(prev.gains).length) return prev;
      return kept.length > 0
        ? { gains: Object.fromEntries(kept), kitName: prev.kitName }
        : null;
    });
  }
  const kitGainEdits =
    gainEdits?.kitName === hookProps.kitName ? gainEdits.gains : null;
  const gainMetadata = React.useMemo(() => {
    if (!loadedMetadata) return NO_METADATA;
    if (!kitGainEdits) return loadedMetadata;
    const metadata = { ...loadedMetadata };
    for (const [key, gainDb] of Object.entries(kitGainEdits)) {
      if (metadata[key]) metadata[key] = { ...metadata[key], gain_db: gainDb };
    }
    return metadata;
  }, [loadedMetadata, kitGainEdits]);
  // Trimming and tuning (docs/developer/trim-and-tune.md)
  const kitVoiceRows = props.kit?.voices;
  const voiceNames = React.useMemo(
    () =>
      Object.fromEntries(
        (kitVoiceRows ?? []).map((row) => [
          row.voice_number,
          row.voice_alias && toCapitalCase(row.voice_alias),
        ]),
      ),
    [kitVoiceRows],
  );
  const sampleTools = useSampleTools({
    isEditable: Boolean(props.isEditable),
    kitName: hookProps.kitName,
    metadata: gainMetadata,
    onAddUndoAction: props.onAddUndoAction,
    onEditsSaved: props.onEditsSaved,
    onMessage: props.onMessage,
    onPlay: hookProps.onPlay,
    voiceNames,
  });
  const { metadata: sampleMetadata, panel: openPanel } = sampleTools;
  const openSample =
    openPanel && sampleMetadata[slotKey(openPanel.voice, openPanel.slot)];
  const gainsUnknown = !loadedMetadata;
  const gainsUnreadable = !loadedMetadata;
  // Gain saves; reset when the kit's rows are reloaded from main
  const { reset: resetGainSaves, save: saveGain } = useSettingSave<
    string,
    number
  >();
  React.useEffect(() => {
    resetGainSaves();
  }, [kitRows, resetGainSaves]);

  // Get voice data from kit with fallback defaults
  const kitVoices = props.kit?.voices;
  const voiceData = React.useMemo(() => {
    if (!kitVoices) {
      // Fallback to default voice structure if no voices in kit
      return [1, 2, 3, 4].map((voice_number) => ({
        id: voice_number,
        kit_name: hookProps.kitName || "",
        sample_mode: "first",
        slice_enabled: false,
        slice_max_length: 2,
        slice_roll_amount: 100,
        slice_vary_length: false,
        stereo_choice: null,
        stereo_mode: false,
        voice_alias: null,
        voice_number,
        voice_volume: 100,
      }));
    }

    // Use actual voice data from database
    return kitVoices.map((voice) => ({
      id: voice.id,
      kit_name: voice.kit_name,
      sample_mode: voice.sample_mode || "first",
      slice_enabled: voice.slice_enabled ?? false,
      slice_max_length: voice.slice_max_length ?? 2,
      slice_roll_amount: voice.slice_roll_amount ?? 100,
      slice_vary_length: voice.slice_vary_length ?? false,
      stereo_choice: voice.stereo_choice ?? null,
      stereo_mode: voice.stereo_mode || false,
      voice_alias: voice.voice_alias,
      voice_number: voice.voice_number,
      voice_volume: voice.voice_volume ?? 100,
    }));
  }, [kitVoices, hookProps.kitName]);

  // Convert sample data for stereo handling
  const sampleData = React.useMemo(() => {
    const samples: Sample[] = [];
    if (sampleMetadata) {
      Object.values(sampleMetadata).forEach((data) => {
        const filename = data.filename;
        // Simple hash of filename for deterministic ID generation
        const hash = filename
          .split("")
          .reduce(
            (acc, char) => (acc << 5) - acc + (char.codePointAt(0) ?? 0),
            0,
          );
        samples.push({
          filename,
          gain_db: data.gain_db ?? 0,
          id: Math.abs(hash), // Ensure positive ID
          kit_name: hookProps.kitName || "",
          slot_number: data.slot_number ?? 0,
          // Only main reads files; the renderer's copy doesn't carry these
          source_mtime_ms: null,
          source_path: data.source_path,
          source_size: null,
          source_status:
            (data.source_status as Sample["source_status"]) ?? null,
          trim_end_frames: data.trim_end_frames ?? null,
          trim_start_frames: data.trim_start_frames ?? null,
          tune_cents: data.tune_cents ?? 0,
          tune_key: data.tune_key ?? null,
          voice_number: data.voice_number ?? 1,
          wav_bit_depth: data.wav_bit_depth || null,
          wav_bitrate: data.wav_bitrate || null,
          wav_channels: data.wav_channels || null,
          wav_format_tag: data.wav_format_tag ?? null,
          wav_frames: null,
          wav_sample_rate: data.wav_sample_rate || null,
        });
      });
    }
    return samples;
  }, [sampleMetadata, hookProps.kitName]);

  // Writes a voice's stereo setting; a refusal from main fails the link or
  // unlink, so the user hears about it. So does no answer at all,
  // when the preload method or electronAPI is missing (#543); that isn't a
  // refusal, so it gets the general message.
  // Resolves to the kit as the change left it, when main returns it (#452)
  const writeStereoMode = React.useCallback(
    async (
      voiceNumber: number,
      updates: { stereo_mode?: boolean },
    ): Promise<KitEdit | undefined> => {
      const result = await globalThis.electronAPI?.updateVoiceStereoMode?.(
        hookProps.kitName,
        voiceNumber,
        updates.stereo_mode ?? false,
      );
      if (!result) {
        throw new Error("updateVoiceStereoMode gave no answer");
      }
      if (!result.success) {
        throw new StereoRefusal(result.error || "updateVoiceStereoMode failed");
      }
      return result.data;
    },
    [hookProps.kitName],
  );

  // The kit's samples as the stereo rules see them (#537): which voices
  // hold samples (from the panels), each one's channel count, and whether
  // its file was last found unreadable. Missing metadata alone isn't.
  const stereoSamples = React.useMemo(() => {
    const result: StereoSampleState[] = [];
    for (const voice of [1, 2, 3, 4]) {
      (hookProps.samples[voice] || []).forEach((name, slot) => {
        if (!name?.trim()) return;
        const meta = sampleMetadata[slotKey(voice, slot)];
        result.push(
          stereoSampleOf({
            filename: name,
            source_status: meta?.source_status,
            voice_number: voice,
            wav_channels: meta?.wav_channels,
          }),
        );
      });
    }
    return result;
  }, [hookProps.samples, sampleMetadata]);

  // Samples whose file was last found missing: skipped at write, and the
  // kit editor says how to fix it (#537)
  const missingFiles = React.useMemo(
    () =>
      Object.values(sampleMetadata)
        .filter((data) => data.source_status === "missing")
        .sort(
          (a, b) =>
            (a.voice_number ?? 0) - (b.voice_number ?? 0) ||
            (a.slot_number ?? 0) - (b.slot_number ?? 0),
        ),
    [sampleMetadata],
  );

  // The missing samples "Remove missing samples" would take (#822): not
  // those on a drive the store check found isn't connected (D6). Main
  // checks every file again before removing anything.
  const storeFinding = useKitStoreFinding(hookProps.kitName);
  const removableCount = React.useMemo(() => {
    const offline = (storeFinding?.notConnected ?? []).map((d) => d.volume);
    return missingFiles.filter(
      (file) =>
        !offline.some(
          (volume) =>
            file.source_path === volume ||
            file.source_path.startsWith(`${volume}/`) ||
            file.source_path.startsWith(`${volume}\\`),
        ),
    ).length;
  }, [missingFiles, storeFinding]);
  const [removing, setRemoving] = useState(false);
  // "Find missing files…" (#823) is searching or putting a file back
  const [finding, setFinding] = useState(false);
  const { onMessage: showRemoveError } = props;
  const removeMissing = React.useCallback(async () => {
    setRemoving(true);
    try {
      const error = await removeMissingSamplesFromKit(hookProps.kitName);
      if (error) showRemoveError?.(error, "error");
    } finally {
      setRemoving(false);
    }
  }, [hookProps.kitName, showRemoveError]);

  // What the rules make of the kit: mixdowns, quarantine (#537), and the
  // pairs the write plays in stereo, links it makes included, so preview
  // plays what the card gets (#569)
  const stereoPlan = React.useMemo(
    () => planKitStereo(voiceData, stereoSamples),
    [voiceData, stereoSamples],
  );

  const isVoiceLinked = React.useCallback(
    (voice: number) =>
      voiceData.some((v) => v.voice_number === voice && v.stereo_mode),
    [voiceData],
  );
  const hasStereoSamples = React.useCallback(
    (voice: number) =>
      stereoSamples.some((s) => s.voice_number === voice && isStereoSample(s)),
    [stereoSamples],
  );

  // Voice linking handlers. The link button refuses what main refuses,
  // in the same words (#541)
  const handleVoiceLink = React.useCallback(
    async (primaryVoice: number) => {
      const check = checkStereoLink(primaryVoice, voiceData, stereoSamples);
      if (!check.canLink) {
        props.onMessage?.(check.message, "warning");
        return;
      }

      // Main's refusal is shown as it says it; any other failure isn't
      let refusal: string | undefined;
      let edited: KitEdit | undefined;
      const result = await stereoHandling.linkVoicesForStereo(
        primaryVoice,
        voiceData,
        sampleData,
        async (voice, updates) => {
          try {
            edited = (await writeStereoMode(voice, updates)) ?? edited;
          } catch (error) {
            if (error instanceof StereoRefusal) refusal = error.message;
            throw error;
          }
        },
      );
      if (!result.success) {
        props.onMessage?.(
          refusal ??
            `Voices ${primaryVoice} and ${primaryVoice + 1} weren't linked. Check that the kit is editable and voice ${primaryVoice + 1} is empty, then try again.`,
          "error",
        );
      }
      await props.onKitUpdated?.(edited);
    },
    [
      stereoHandling,
      voiceData,
      sampleData,
      stereoSamples,
      writeStereoMode,
      props,
    ],
  );

  // Unlinking is always allowed and moves nothing; it says what changes on
  // the card, and Romper won't link the voice automatically again (#537)
  const handleVoiceUnlink = React.useCallback(
    async (primaryVoice: number) => {
      let edited: KitEdit | undefined;
      const result = await stereoHandling.unlinkVoices(
        primaryVoice,
        voiceData,
        async (voice, updates) => {
          edited = (await writeStereoMode(voice, updates)) ?? edited;
        },
      );
      if (!result.success) {
        props.onMessage?.(
          `Voices ${primaryVoice} and ${primaryVoice + 1} weren't unlinked. Check that the kit is editable, then try again.`,
          "error",
        );
        return;
      }
      const stereo = hasStereoSamples(primaryVoice);
      props.onMessage?.(
        describeUnlink(primaryVoice, stereo),
        stereo ? "warning" : "info",
      );
      await props.onKitUpdated?.(edited);
    },
    [stereoHandling, voiceData, writeStereoMode, hasStereoSamples, props],
  );

  // A drop of a stereo sample on a mono voice that rule 2 would link asks
  // Link or Keep mono, and the answer is remembered (#537)
  const [stereoPrompt, setStereoPrompt] = useState<{
    fileName: string;
    resolve: (link: boolean) => void;
    voice: number;
  } | null>(null);
  const stereoPromptId = useId();
  const answerStereoPrompt = React.useCallback(
    (link: boolean) => {
      stereoPrompt?.resolve(link);
      setStereoPrompt(null);
    },
    [stereoPrompt],
  );
  // A prompt still open when the panels go away keeps the voice as it is
  const stereoPromptRef = useLatestRef(stereoPrompt);
  React.useEffect(
    () => () => stereoPromptRef.current?.resolve(false),
    [stereoPromptRef],
  );
  // Link takes focus when the prompt opens, after the dialog's own focus
  // (a parent's effect runs after its children's)
  const stereoLinkButtonRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (stereoPrompt) stereoLinkButtonRef.current?.focus();
  }, [stereoPrompt]);

  const { onKitUpdated, onMessage: showMessage } = props;
  const stereoDrop = React.useMemo<StereoDropHandlers>(
    () => ({
      report: async (voice: number, added: AddedDropFile[]) => {
        if (isVoiceLinked(voice)) {
          // A mono sample on a stereo pair is added with a warning; the
          // kit is quarantined until it's fixed (rule 4)
          const warnings = added
            .filter((f) => f.channels === 1)
            .map((f) => describeMonoOnStereoPair(f.fileName, voice));
          if (warnings.length > 0) {
            showMessage?.(warnings.join(" "), "warning");
          }
          return;
        }
        const stereoAdded = added.filter((f) => (f.channels ?? 0) > 1);
        if (stereoAdded.length === 0) return;
        // Would rule 2 link the voice, now the drop is in?
        const after = [
          ...stereoSamples,
          ...added.map((f) => ({
            filename: f.fileName,
            voice_number: voice,
            wav_channels: f.channels,
          })),
        ];
        if (!planKitStereo(voiceData, after).autoLinks.includes(voice)) {
          return; // A mono voice: its note says it's mixed down
        }
        const link = await new Promise<boolean>((resolve) =>
          setStereoPrompt({
            fileName: stereoAdded[0].fileName,
            resolve,
            voice,
          }),
        );
        try {
          // Link, or record Keep mono so it isn't linked automatically
          const edited = await writeStereoMode(voice, { stereo_mode: link });
          await onKitUpdated?.(edited);
        } catch (error) {
          showMessage?.(
            error instanceof StereoRefusal
              ? error.message
              : `Voices ${voice} and ${voice + 1} weren't linked. Check that the kit is editable and voice ${voice + 1} is empty, then try again.`,
            "error",
          );
        }
      },
    }),
    [
      isVoiceLinked,
      onKitUpdated,
      showMessage,
      stereoSamples,
      voiceData,
      writeStereoMode,
    ],
  );

  // State to track internal drag operations across all voices
  const [internalDraggedSample, setInternalDraggedSample] = useState<{
    sampleName: string;
    slot: number;
    voice: number;
  } | null>(null);

  // Once per kit open, main checks the kit's sample files in one batch, so
  // missing and unreadable files show early (#537): every file is checked
  // to still exist, and only files not known to be readable are read. A
  // change reloads the kit.
  const checkedKits = React.useRef(new Set<string>());
  const { onKitUpdated: reloadKitAfterCheck } = props;
  const checkSampleFilesOnce = React.useCallback(
    async (loaded: Sample[]) => {
      const kitName = hookProps.kitName;
      if (checkedKits.current.has(kitName)) return;
      if (loaded.length === 0) return;
      checkedKits.current.add(kitName);
      const checked =
        await globalThis.electronAPI?.checkKitSampleFiles?.(kitName);
      if (checked?.success && (checked.data?.changed ?? 0) > 0) {
        await reloadKitAfterCheck?.();
      }
    },
    [hookProps.kitName, reloadKitAfterCheck],
  );

  // Check the kit's files once its rows are on screen
  React.useEffect(() => {
    if (kitRows) void checkSampleFilesOnce(kitRows);
  }, [kitRows, checkSampleFilesOnce]);

  // Each step of a knob's turn goes on screen at once, so SampleWaveform
  // plays it from the next trigger; the turn is saved once it ends.
  // Main marks the kit modified with the gain; the saved gain and
  // the flag go into the loaded kit, so its card and its rows show them
  // without a reload (#452). If main doesn't save it, the knob goes back
  // and a message says so.
  const { onGainSaved, onMessage } = props;
  // The kit on screen, so a gain that fails after you step to another kit
  // isn't put back on the new kit's slot (#565)
  const kitRef = useLatestRef(hookProps.kitName);
  const setSlotGain = React.useCallback(
    (key: string, gainDb: number) => {
      const kitName = hookProps.kitName;
      setGainEdits((prev) => ({
        gains: {
          ...(prev?.kitName === kitName ? prev.gains : {}),
          [key]: gainDb,
        },
        kitName,
      }));
    },
    [hookProps.kitName],
  );
  const handleGainChange = React.useCallback(
    (
      voice: number,
      slotNumber: number,
      _sampleName: string,
      gainDb: number,
    ) => {
      const key = slotKey(voice, slotNumber);
      pendingGains.current.set(key, gainDb);
      setSlotGain(key, gainDb);
    },
    [setSlotGain],
  );
  // Main answered for the slot's latest gain: it's no longer waiting
  const settleGain = React.useCallback((key: string, gainDb: number) => {
    if (pendingGains.current.get(key) === gainDb) {
      pendingGains.current.delete(key);
    }
  }, []);
  const handleGainCommit = React.useCallback(
    (
      voice: number,
      slotNumber: number,
      sampleName: string,
      gainDb: number,
      fromDb: number,
    ) => {
      const kitName = hookProps.kitName;
      const key = slotKey(voice, slotNumber);
      void saveGain({
        current: fromDb,
        key,
        onSaved: () => {
          if (kitRef.current === kitName) settleGain(key, gainDb);
          onGainSaved?.(kitName, voice, slotNumber, gainDb);
        },
        report: (saved) =>
          onMessage?.(
            `Couldn't save the gain for ${sampleName}, so it's back to ${formatGain(saved)}. Try again.`,
            "error",
          ),
        restore: (saved) => {
          if (kitRef.current !== kitName) return;
          settleGain(key, gainDb);
          setSlotGain(key, saved);
        },
        send: () =>
          globalThis.electronAPI?.updateSampleGain?.(
            kitName,
            voice,
            slotNumber,
            gainDb,
          ),
        value: gainDb,
        what: `the gain for voice ${voice} slot ${slotNumber}`,
      });
    },
    [
      hookProps.kitName,
      kitRef,
      onGainSaved,
      onMessage,
      saveGain,
      setSlotGain,
      settleGain,
    ],
  );

  // Track which voices were recently visible so content stays rendered during collapse animation
  const [deferredSecondaries, setDeferredSecondaries] = useState<Set<number>>(
    new Set(),
  );

  const { getVoiceLinkingStatus } = stereoHandling;
  const currentSecondaries = React.useMemo(() => {
    const secondaries = new Set<number>();
    for (const voice of voiceData) {
      const status = getVoiceLinkingStatus(voice.voice_number, voiceData);
      if (status.isLinked && !status.isPrimary) {
        secondaries.add(voice.voice_number);
      }
    }
    return secondaries;
  }, [voiceData, getVoiceLinkingStatus]);

  // If a voice just became secondary, delay hiding its content until
  // animation completes; otherwise follow the linking straight away
  const newlyHidden = [...currentSecondaries].some(
    (v) => !deferredSecondaries.has(v),
  );
  if (!newlyHidden && !sameVoices(deferredSecondaries, currentSecondaries)) {
    setDeferredSecondaries(currentSecondaries);
  }
  React.useEffect(() => {
    if (!newlyHidden) return;
    const timer = setTimeout(() => {
      setDeferredSecondaries(currentSecondaries);
    }, 300); // Match transition duration
    return () => clearTimeout(timer);
  }, [currentSecondaries, newlyHidden]);

  return (
    <SampleToolsContext.Provider value={sampleTools.tools}>
      <div className="flex flex-col w-full">
        {stereoPlan.quarantine.length > 0 && (
          <div
            className="mb-2 px-3 py-2 rounded-lg border border-accent-danger/30 bg-accent-danger/10 text-xs text-text-primary"
            data-testid="kit-quarantine-notice"
            role="status"
          >
            <p className="font-medium">
              <span
                className="mr-2 px-1.5 py-0.5 rounded bg-accent-danger text-text-inverse"
                data-testid="kit-quarantined-label"
              >
                {STEREO_LABELS.quarantined}
              </span>
              {QUARANTINE_NOTICE}
            </p>
            <ul className="mt-1 list-disc pl-5 space-y-0.5">
              {stereoPlan.quarantine.map((problem) => (
                <li
                  key={`${problem.kind}-${problem.voiceNumber}-${"filename" in problem ? problem.filename : ""}`}
                >
                  {describeQuarantineProblem(problem)}
                </li>
              ))}
            </ul>
          </div>
        )}
        {missingFiles.length > 0 && (
          <FindMissingFiles
            data-testid="kit-missing-files-find"
            disabled={removing || props.scanning === true}
            kitName={hookProps.kitName}
            onBusyChange={setFinding}
            onError={(error) => showRemoveError?.(error, "error")}
          >
            {({ button, results }) => (
              <div
                className="mb-2 px-3 py-2 rounded-lg border border-accent-warning/30 bg-accent-warning/10 text-xs text-text-primary"
                data-testid="kit-missing-files-notice"
                role="status"
              >
                <div className="flex items-start justify-between gap-3">
                  <ul className="list-disc pl-5 space-y-0.5">
                    {missingFiles.map((file) => (
                      <li key={`${file.voice_number}-${file.slot_number}`}>
                        {describeMissingSampleFile(
                          file.filename,
                          file.voice_number ?? 1,
                        )}
                      </li>
                    ))}
                  </ul>
                  <div className="flex shrink-0 flex-wrap justify-end items-start gap-2">
                    {props.onRescanKit && (
                      <button
                        aria-busy={props.scanning === true}
                        aria-disabled={props.scanning === true || finding}
                        aria-label={describeScanKit(hookProps.kitName)}
                        className={`shrink-0 btn-secondary h-7 px-2.5 text-xs ${
                          props.scanning || finding ? "opacity-60" : ""
                        }`}
                        data-testid="kit-missing-files-scan"
                        onClick={() => {
                          if (!props.scanning && !finding)
                            props.onRescanKit?.();
                        }}
                        type="button"
                      >
                        <ArrowsClockwiseIcon aria-hidden="true" size={14} />
                        {SCAN_KIT_LABEL}
                      </button>
                    )}
                    {removableCount > 0 && (
                      <RemoveMissingSamplesButton
                        busy={removing}
                        count={removableCount}
                        data-testid="kit-missing-files-remove"
                        disabled={
                          removing || props.scanning === true || finding
                        }
                        kitName={hookProps.kitName}
                        onRemove={() => void removeMissing()}
                      />
                    )}
                    {removableCount > 0 && button}
                  </div>
                </div>
                {results}
              </div>
            )}
          </FindMissingFiles>
        )}
        <div
          className="flex w-full min-w-[760px] relative rounded-lg border border-border-subtle bg-surface-2 overflow-hidden"
          data-testid="voice-panels-row"
        >
          {/* Global slot numbers column. Its top padding is what sits above a
            panel's first row (the voice header and its margin, then the
            panel's border and padding), so each number lines up with its row */}
          <div className="flex flex-col justify-start pt-[43px] w-9 flex-shrink-0">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((slotNumber) => (
              <div
                className="h-7 flex items-center justify-center"
                key={`global-slot-${slotNumber}`}
              >
                <span
                  className="text-[11px] tabular-nums text-text-tertiary select-none"
                  data-testid={`global-slot-number-${slotNumber - 1}`}
                >
                  {slotNumber}
                </span>
              </div>
            ))}
          </div>

          {/* Voice panels flex layout */}
          <div className="flex flex-1 min-w-0" data-testid="voice-panels-flex">
            {[1, 2, 3, 4].map((voice) => {
              // Get voice linking status
              const linkingStatus = stereoHandling.getVoiceLinkingStatus(
                voice,
                voiceData,
              );
              const isSecondary =
                linkingStatus.isLinked && !linkingStatus.isPrimary;
              const isPrimary =
                linkingStatus.isLinked && linkingStatus.isPrimary;
              const nextVoiceLinked =
                voice < 4 &&
                stereoHandling.getVoiceLinkingStatus(voice + 1, voiceData)
                  .isLinked;
              // Linking is an edit: no link control on a read-only kit
              const showChainIcon =
                Boolean(props.isEditable) &&
                voice < 4 &&
                !isPrimary &&
                !isSecondary &&
                !nextVoiceLinked;

              return (
                <div
                  className={[
                    "@container/voice group/panel relative border-l border-border-subtle transition-all duration-300 ease-in-out overflow-hidden",
                    isSecondary ? "opacity-0" : "flex-1 w-0 opacity-100",
                  ].join(" ")}
                  data-testid={`voice-panel-${voice}`}
                  key={`${hookProps.kitName}-voicepanel-${voice}`}
                  style={(() => {
                    if (isSecondary)
                      return { flex: 0, gap: 0, minWidth: 0, padding: 0 };
                    if (isPrimary) return { flex: 2 };
                    return undefined;
                  })()}
                >
                  {!deferredSecondaries.has(voice) && (
                    <KitVoicePanel
                      dataTestIdVoiceName={`voice-name-${voice}`}
                      gainsUnknown={gainsUnknown}
                      gainsUnreadable={gainsUnreadable}
                      isActive={voice === hookProps.selectedVoice}
                      isDisabled={isSecondary}
                      isEditable={props.isEditable ?? false}
                      isFlashing={props.flashVoices?.has(voice) ?? false}
                      isLinkedPrimary={isPrimary}
                      kitName={hookProps.kitName}
                      kitSamples={kitRows}
                      linkedAutomatically={
                        isPrimary &&
                        voiceData.some(
                          (v) =>
                            v.voice_number === voice &&
                            isLinkedAutomatically(v),
                        )
                      }
                      linkedWith={linkingStatus.linkedWith}
                      onGainChange={handleGainChange}
                      onGainCommit={handleGainCommit}
                      onMessage={props.onMessage}
                      onPlay={hookProps.onPlay}
                      onSampleAdd={props.onSampleAdd}
                      onSampleDelete={props.onSampleDelete}
                      onSampleMove={props.onSampleMove}
                      onSampleSelect={hookProps.onSampleSelect}
                      onSaveVoiceName={hookProps.onSaveVoiceName}
                      onStop={hookProps.onStop}
                      onVoiceUnlink={handleVoiceUnlink}
                      onWaveformPlayingChange={
                        hookProps.onWaveformPlayingChange
                      }
                      playsStereo={stereoPlan.links.includes(voice)}
                      sampleMetadata={sampleMetadata}
                      samples={hookProps.samples[voice] || []}
                      selectedIdx={
                        voice === hookProps.selectedVoice
                          ? hookProps.selectedSampleIdx
                          : -1
                      }
                      setSharedDraggedSample={setInternalDraggedSample}
                      sharedDraggedSample={internalDraggedSample}
                      slotPlayback={hookProps.slotPlayback}
                      stereoDrop={stereoDrop}
                      stereoNote={(() => {
                        const mixdown = stereoPlan.mixdowns.find(
                          (m) => m.voiceNumber === voice,
                        );
                        return mixdown
                          ? describeMixdownNote(mixdown)
                          : undefined;
                      })()}
                      voice={voice}
                      voiceName={
                        hookProps.kit?.voices?.find(
                          (v) => v.voice_number === voice,
                        )?.voice_alias || null
                      }
                    />
                  )}
                  {/* Chain icon — right edge of panel, always visible */}
                  {showChainIcon && (
                    <div
                      className="absolute right-2 top-1.5 z-10"
                      data-testid={`chain-icon-${voice}-${voice + 1}`}
                    >
                      <button
                        className="btn-quiet w-6 h-6 !text-text-tertiary hover:!text-text-primary"
                        data-testid={`link-button-${voice}-${voice + 1}`}
                        onClick={() => handleVoiceLink(voice)}
                        title="Click to link stereo channels"
                        type="button"
                      >
                        <LinkIcon size={14} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {openPanel && openSample && (
            <SamplePanel
              key={`${openPanel.voice}:${openPanel.slot}:${openPanel.source}`}
              kitName={hookProps.kitName}
              lookForNote={sampleTools.lookForNote}
              note={sampleTools.notes.get(noteId(openSample))}
              onClose={sampleTools.closePanel}
              onEdit={(edit) =>
                sampleTools.tools?.editSample(
                  openPanel.voice,
                  openPanel.slot,
                  edit,
                )
              }
              onPickKey={sampleTools.pickKey}
              onPlay={() => hookProps.onPlay(openPanel.voice, openPanel.slot)}
              panel={openPanel}
              sample={openSample}
              tuningKey={sampleTools.key}
            />
          )}
          {stereoPrompt && (
            <ModalDialog
              aria-labelledby={stereoPromptId}
              className="dialog-frame p-5 w-full max-w-md"
              data-testid="stereo-drop-prompt"
              // Escape keeps the voice as it is
              onClose={() => answerStereoPrompt(false)}
            >
              <p
                className="text-[13px] leading-5 text-text-primary"
                id={stereoPromptId}
              >
                {describeStereoDropPrompt(
                  stereoPrompt.fileName,
                  stereoPrompt.voice,
                )}
              </p>
              <div className="flex justify-end gap-2 mt-4">
                <button
                  className="btn-secondary h-8 px-3 text-[13px]"
                  data-testid="stereo-drop-keep-mono"
                  onClick={() => answerStereoPrompt(false)}
                  type="button"
                >
                  Keep mono
                </button>
                <button
                  className="btn-primary h-8 px-3 text-[13px]"
                  data-testid="stereo-drop-link"
                  onClick={() => answerStereoPrompt(true)}
                  ref={stereoLinkButtonRef}
                  type="button"
                >
                  Link
                </button>
              </div>
            </ModalDialog>
          )}
        </div>
      </div>
    </SampleToolsContext.Provider>
  );
};

export default KitVoicePanels;

/** Whether two sets hold the same voices */
function sameVoices(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  return a.size === b.size && [...a].every((v) => b.has(v));
}
