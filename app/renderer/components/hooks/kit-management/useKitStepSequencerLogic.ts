import type { SequenceId, SequenceOrder } from "@romper/shared/sequenceTypes";
import type { VoiceSliceSettings } from "@romper/shared/sliceTypes";

import { DEFAULT_SEQUENCE_ORDER } from "@romper/shared/sequenceTypes";
import React from "react";

import type { StereoLinks } from "../../KitStepSequencer";
import type { PlayOptions, StopHandle } from "../../kitTypes";
import type { SequenceEditMeta } from "./useSequenceHistory";

import { isModalDialogOpen } from "../../../utils/modalDialog";
import {
  createSequencerEngine,
  dueVelocity,
  type EngineState,
  LOOKAHEAD_MS,
  type PlayingBar,
  START_LEAD_MS,
} from "../../sequencerEngine";
import { type Sequence, sequenceAt } from "../shared/sequences";
import { type SliceView } from "../shared/sliceConstants";
import {
  ensureValidStepPattern,
  type FocusedStep,
  LED_GLOWS,
  NUM_STEPS,
  NUM_VOICES,
  ROW_COLORS,
  type SampleMode,
} from "../shared/stepPatternConstants";
import { nextStrength, STRENGTH_VELOCITY } from "../shared/stepStrength";
import { useLatestRef } from "../shared/useLatestRef";

const FIRST_BAR: PlayingBar = { position: 0, sequence: "A" };

interface UseKitStepSequencerLogicParams {
  bpm?: number;
  gridRef?: React.RefObject<HTMLDivElement>;
  /** Whether a slot of a kit has loaded its sample, or can't */
  isSlotLoaded?: NonNullable<EngineState["isSlotLoaded"]>;
  kitName?: string; // Add kit name for secure playback
  /**
   * Called as another kit comes on screen while the sequencer plays: what
   * plays the leaving kit's samples until the next bar line
   */
  letGoOfKit?: () => EngineState["onPlaySample"];
  /** Set when the steps can't be edited; called instead of an edit */
  onEditRefused?: () => void;
  /** Extra grid keys (slicer shortcuts); return true when handled. */
  onGridKeyDown?: (
    e: React.KeyboardEvent<HTMLDivElement>,
    focusedStep: FocusedStep,
  ) => boolean;
  onPlaySample: (
    voice: number,
    slot: number,
    volume?: number,
    options?: PlayOptions,
  ) => StopHandle | void;
  /** Called when a slice-mode step fires, with the slice it played. */
  onSliceTriggered?: (voiceNumber: number, view: SliceView) => void;
  /** The order the sequences play in; just A if unset */
  order?: SequenceOrder;
  sampleModes?: Record<number, SampleMode>;
  samples: { [voice: number]: string[] };
  sequencerOpen: boolean;
  /** What plays; `stepPattern` in both if unset */
  sequences?: Record<SequenceId, Sequence>;
  setSequencerOpen: (open: boolean) => void;
  setStepPattern: (
    pattern: number[][],
    meta?: SequenceEditMeta,
  ) => Promise<void> | void;
  slicerDivision?: number;
  sliceSettings?: Record<number, VoiceSliceSettings>;
  /** The steps on screen, which the grid edits */
  stepPattern: null | number[][];
  stereoLinks?: StereoLinks;
  /** Percent of each pair of steps before its second step: 50 is straight */
  swing?: number;
  /** Slots to play whatever the sample mode says, by voice */
  triedSlots?: NonNullable<EngineState["triedSlots"]>;
  voiceMutes?: Record<number, boolean>;
  voiceVolumes?: Record<number, number>;
}

/**
 * Main business logic hook for KitStepSequencer component
 * Handles worker management, playback, pattern management, and keyboard navigation
 */
export function useKitStepSequencerLogic(
  params: UseKitStepSequencerLogicParams,
) {
  const {
    bpm = 120,
    gridRef,
    isSlotLoaded,
    kitName,
    letGoOfKit,
    onEditRefused,
    onGridKeyDown,
    onPlaySample,
    onSliceTriggered,
    order = DEFAULT_SEQUENCE_ORDER,
    sampleModes = {},
    samples,
    sequencerOpen,
    sequences: givenSequences,
    setStepPattern,
    slicerDivision = 16,
    sliceSettings,
    stepPattern,
    stereoLinks,
    swing = 50,
    triedSlots,
    voiceMutes = {},
    voiceVolumes = {},
  } = params;

  // Worker management
  const workerRef = React.useRef<null | Worker>(null);

  // Calculate step duration from BPM (assuming 16th notes)
  const stepDuration = React.useMemo(() => {
    return 60000 / (bpm * 4);
  }, [bpm]);

  // Create worker from inline source to avoid MIME type issues
  const workerBlob = React.useMemo(() => {
    const workerScript = `
      let isPlaying = false;
      let currentStep = 0;
      let cycleCount = 0;
      let numSteps = 16;
      let timer = null;
      let stepDuration = 125; // Default, will be overridden by START message
      let startTime = 0;
      let ticks = 0;
      let lookahead = 0; // each step is posted this long before it's due
      let lastTarget = 0; // ideal time of the last step (the clock's phase)

      // Drift-free clock: each step is timed from the start, not from the
      // previous timer firing, and carries its ideal (absolute) time. A tempo
      // change re-bases the clock on the last step's ideal time.
      function scheduleNext() {
        const target = startTime + (ticks + 1) * stepDuration;
        timer = setTimeout(() => {
          if (!isPlaying) return;
          lastTarget = target;
          ticks++;
          const prevStep = currentStep;
          currentStep = (currentStep + 1) % numSteps;
          if (prevStep === numSteps - 1 && currentStep === 0) {
            cycleCount++;
          }
          self.postMessage({
            payload: { at: performance.timeOrigin + target, currentStep, cycleCount },
            type: "STEP",
          });
          scheduleNext();
        }, Math.max(0, target - lookahead - performance.now()));
      }

      self.onmessage = function (e) {
        if (!e.data || typeof e.data !== "object") {
          return;
        }

        const { payload = {}, type } = e.data;

        if (type === "START") {
          isPlaying = true;
          numSteps = payload.numSteps ?? 16;
          stepDuration = payload.stepDuration ?? 125;
          if (timer) clearTimeout(timer);
          lookahead = payload.lookahead ?? 0;
          startTime =
            payload.at === undefined
              ? performance.now()
              : payload.at - performance.timeOrigin;
          lastTarget = startTime;
          ticks = 0;
          scheduleNext();
        } else if (type === "SET_TEMPO") {
          // Keep the step, the cycle and the phase: the step in progress now
          // ends one new step length after it began. If that is already past
          // (a much faster tempo), it ends now, not in a burst of catch-up.
          stepDuration = payload.stepDuration ?? stepDuration;
          if (isPlaying) {
            if (timer) clearTimeout(timer);
            startTime = Math.max(lastTarget, performance.now() - stepDuration);
            ticks = 0;
            scheduleNext();
          }
        } else if (type === "STOP") {
          isPlaying = false;
          if (timer) clearTimeout(timer);
          timer = null;
          currentStep = 0;
          cycleCount = 0;
          self.postMessage({ payload: { currentStep, cycleCount }, type: "STEP" });
        } else if (type === "SET_STEP") {
          currentStep = payload.currentStep ?? 0;
        }
      };
    `;

    return new Blob([workerScript], { type: "application/javascript" });
  }, []);

  // The step length the worker's clock runs at
  const tempoRef = React.useRef(stepDuration);

  // Playback state
  const [isSeqPlaying, setIsSeqPlaying] = React.useState(false);
  const [currentSeqStep, setCurrentSeqStep] = React.useState<number>(0);
  const [playingBar, setPlayingBar] = React.useState<PlayingBar>(FIRST_BAR);

  // Stopping rewinds at once rather than when the worker answers, so a quick
  // Play starts at step 1 (#893)
  const [wasPlaying, setWasPlaying] = React.useState(false);
  if (wasPlaying !== isSeqPlaying) {
    setWasPlaying(isSeqPlaying);
    // Until its first step is heard, playing shows the bar about to start
    setPlayingBar(
      isSeqPlaying
        ? { kitName, position: 0, sequence: sequenceAt(order, 0) }
        : FIRST_BAR,
    );
    if (!isSeqPlaying) setCurrentSeqStep(0);
  }

  // Focus management for keyboard navigation
  const [focusedStep, setFocusedStep] = React.useState<FocusedStep>({
    step: 0,
    voice: 0,
  });

  // The engine plays the sequence outside React (#900). It reads this state
  // after every commit, and says when a step is heard.
  const stereoSecondaries = stereoLinks?.linkedSecondaries;
  // Step pattern management
  const safeStepPattern = React.useMemo(() => {
    return ensureValidStepPattern(stepPattern);
  }, [stepPattern]);
  const sequences = React.useMemo(() => {
    if (givenSequences) return givenSequences;
    const only = { sliceSteps: [], stepPattern: safeStepPattern };
    return { A: only, B: only };
  }, [givenSequences, safeStepPattern]);
  const engineState: EngineState = {
    isSlotLoaded,
    kitName,
    onPlaySample,
    onSliceTriggered,
    order,
    sampleModes,
    samples,
    sequences,
    slicerDivision,
    sliceSettings,
    stepDuration,
    stereoSecondaries,
    swing,
    triedSlots,
    voiceMutes,
    voiceVolumes,
  };
  const [engine] = React.useState(() =>
    createSequencerEngine(engineState, (step, bar) => {
      setCurrentSeqStep(step);
      setPlayingBar((prev) =>
        prev.position === bar.position &&
        prev.sequence === bar.sequence &&
        prev.kitName === bar.kitName
          ? prev
          : bar,
      );
    }),
  );
  // Before this kit's slots go, the engine takes what it needs to play on to
  // the bar line. A layout effect's cleanup runs ahead of the slots' own.
  const letGoRef = useLatestRef(letGoOfKit);
  React.useLayoutEffect(
    () => () => {
      const letGo = letGoRef.current;
      if (letGo) engine.hold(letGo);
    },
    [engine, kitName, letGoRef],
  );
  React.useLayoutEffect(() => engine.update(engineState));
  React.useEffect(() => () => engine.stop(), [engine]);

  // Worker initialization and cleanup
  React.useEffect(() => {
    const workerUrl = URL.createObjectURL(workerBlob);
    const worker = new Worker(workerUrl);
    workerRef.current = worker;

    worker.onmessage = (e: MessageEvent) => {
      if (e.data.type !== "STEP") return;
      const { at, currentStep, cycleCount: cycle = 0 } = e.data.payload;
      const due =
        typeof at === "number"
          ? at - performance.timeOrigin
          : performance.now();
      const newTempo = engine.step(currentStep, cycle, due);
      if (newTempo !== undefined) {
        // Another kit's first bar: the worker's next step has to follow its
        // tempo, so this can't wait for a render
        tempoRef.current = newTempo;
        worker.postMessage({
          payload: { stepDuration: newTempo },
          type: "SET_TEMPO",
        });
      }
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
      URL.revokeObjectURL(workerUrl);
    };
  }, [engine, workerBlob]);

  // The kit before this one plays on until a bar line
  const isHeld =
    isSeqPlaying &&
    playingBar.kitName !== undefined &&
    playingBar.kitName !== kitName;

  // Worker playback control. Play and stop restart the worker; a tempo change
  // while playing only re-bases its clock (#892), so a held arrow key on the
  // BPM field can't keep pushing the next step away.
  const wasPlayingRef = React.useRef(false);
  React.useEffect(() => {
    const worker = workerRef.current;
    if (!worker) return;

    if (isSeqPlaying === wasPlayingRef.current) {
      // Another kit's tempo waits for its first bar
      if (isSeqPlaying && !isHeld && tempoRef.current !== stepDuration) {
        tempoRef.current = stepDuration;
        worker.postMessage({
          payload: { stepDuration },
          type: "SET_TEMPO",
        });
      }
      return;
    }
    wasPlayingRef.current = isSeqPlaying;

    if (isSeqPlaying) {
      // The first step is the engine's; later steps come from the worker,
      // on the same clock
      const at = performance.now() + START_LEAD_MS;
      tempoRef.current = stepDuration;
      engine.start(at);
      worker.postMessage({
        payload: {
          at: performance.timeOrigin + at,
          lookahead: LOOKAHEAD_MS,
          numSteps: NUM_STEPS,
          stepDuration,
        },
        type: "START",
      });
    } else {
      worker.postMessage({ type: "STOP" });
      // Every voice goes quiet at once, long samples included (#908)
      engine.stop();
    }
  }, [engine, isHeld, isSeqPlaying, stepDuration]);

  // Which rows fire on the current step (for the pads' and chips' flash):
  // on and unmuted
  const firingVoices = React.useMemo(
    () =>
      Array.from(
        { length: NUM_VOICES },
        (_, voiceIdx) =>
          isSeqPlaying &&
          !isHeld &&
          dueVelocity(
            { stereoSecondaries, voiceMutes },
            sequences[playingBar.sequence].stepPattern,
            voiceIdx,
            currentSeqStep,
          ) > 0,
      ),
    [
      currentSeqStep,
      isHeld,
      isSeqPlaying,
      playingBar.sequence,
      sequences,
      stereoSecondaries,
      voiceMutes,
    ],
  );

  // The pattern on screen, so edits in one event each see the one before
  const patternRef = useLatestRef(stepPattern);
  const editSteps = React.useCallback(
    (
      cells: FocusedStep[],
      velocityFor: (current: number) => number,
      meta: SequenceEditMeta,
    ) => {
      if (onEditRefused) {
        onEditRefused();
        return;
      }
      const pattern = patternRef.current;
      if (!pattern) return;
      const next = pattern.map((row) => [...row]);
      let changed = false;
      for (const { step, voice } of cells) {
        const velocity = velocityFor(next[voice][step]);
        changed ||= velocity !== next[voice][step];
        next[voice][step] = velocity;
      }
      if (!changed) return;
      patternRef.current = next;
      void setStepPattern(next, meta);
    },
    [onEditRefused, patternRef, setStepPattern],
  );

  const toggleStep = React.useCallback(
    (voiceIdx: number, stepIdx: number) => {
      const isOn = (patternRef.current?.[voiceIdx]?.[stepIdx] ?? 0) > 0;
      editSteps(
        [{ step: stepIdx, voice: voiceIdx }],
        () => (isOn ? 0 : STRENGTH_VELOCITY.normal),
        {
          description: `Turn step ${stepIdx + 1} on voice ${voiceIdx + 1} ${isOn ? "off" : "on"}`,
          // A slice click can toggle a step and assign its slice: one undo
          mergeKey: `step:${voiceIdx}:${stepIdx}`,
        },
      );
    },
    [editSteps, patternRef],
  );

  /**
   * Turn steps on or off as a drag crosses them; `stroke` names the drag, so
   * it undoes in one go. Steps already on keep their strength.
   */
  const paintSteps = React.useCallback(
    (cells: FocusedStep[], on: boolean, stroke: number) => {
      editSteps(
        cells,
        (current) => {
          if (!on) return 0;
          return current > 0 ? current : STRENGTH_VELOCITY.normal;
        },
        {
          description: on ? "Paint steps" : "Erase steps",
          mergeKey: `paint:${stroke}`,
        },
      );
    },
    [editSteps],
  );

  /** Set a step's strength by velocity, turning it on if it's off */
  const setStepVelocity = React.useCallback(
    (voiceIdx: number, stepIdx: number, velocity: number) => {
      editSteps([{ step: stepIdx, voice: voiceIdx }], () => velocity, {
        description: `Change the strength of step ${stepIdx + 1} on voice ${voiceIdx + 1}`,
        mergeKey: `strength:${voiceIdx}:${stepIdx}`,
      });
    },
    [editSteps],
  );

  /** Step through normal, hard and soft; an off step turns on */
  const cycleStrength = React.useCallback(
    (voiceIdx: number, stepIdx: number) => {
      const current = patternRef.current?.[voiceIdx]?.[stepIdx] ?? 0;
      setStepVelocity(
        voiceIdx,
        stepIdx,
        STRENGTH_VELOCITY[nextStrength(current)],
      );
    },
    [patternRef, setStepVelocity],
  );

  // Focus navigation — skips stereo-linked secondary voices
  const moveFocus = React.useCallback(
    (direction: "down" | "left" | "right" | "up") => {
      setFocusedStep((prev) => {
        let newVoice = prev.voice;
        let newStep = prev.step;

        switch (direction) {
          case "down": {
            let candidate = prev.voice + 1;
            while (
              candidate < NUM_VOICES &&
              stereoLinks?.linkedSecondaries.has(candidate + 1)
            ) {
              candidate++;
            }
            newVoice = Math.min(NUM_VOICES - 1, candidate);
            break;
          }
          case "left":
            newStep = Math.max(0, prev.step - 1);
            break;
          case "right":
            newStep = Math.min(NUM_STEPS - 1, prev.step + 1);
            break;
          case "up": {
            let candidate = prev.voice - 1;
            while (
              candidate >= 0 &&
              stereoLinks?.linkedSecondaries.has(candidate + 1)
            ) {
              candidate--;
            }
            newVoice = Math.max(0, candidate);
            break;
          }
        }

        return { step: newStep, voice: newVoice };
      });
    },
    [stereoLinks],
  );

  // Keyboard navigation
  const handleStepGridKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (!sequencerOpen) return;
      // Only the grid and its step pads take grid keys. The row controls
      // (mute, mode, level, ?) keep theirs, and portalled popovers bubble
      // through React to the grid but aren't part of it.
      if (!isGridKeyTarget(e.currentTarget, e.target)) return;

      const { step, voice } = focusedStep;

      if (onGridKeyDown?.(e, focusedStep)) {
        e.preventDefault();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "ArrowRight") moveFocus("right");
      else if (e.key === "ArrowLeft") moveFocus("left");
      else if (e.key === "ArrowDown") moveFocus("down");
      else if (e.key === "ArrowUp") moveFocus("up");
      else if (e.key === "Enter") toggleStep(voice, step);
      else if (e.key === "a" || e.key === "A") cycleStrength(voice, step);
      else if (e.key === " ") {
        // Space is the transport, as in every DAW. Stop it here so the
        // sequencer-wide Space handler doesn't toggle playback twice.
        e.stopPropagation();
        setIsSeqPlaying((playing) => !playing);
      } else {
        return;
      }
      e.preventDefault();
    },
    [
      sequencerOpen,
      focusedStep,
      moveFocus,
      toggleStep,
      cycleStrength,
      onGridKeyDown,
    ],
  );

  // Space plays and stops while the sequencer is open, wherever focus is,
  // unless a control that uses Space itself has it.
  React.useEffect(() => {
    if (!sequencerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== " " || e.defaultPrevented || isModalDialogOpen()) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (usesSpaceItself(e.target)) return;
      e.preventDefault();
      setIsSeqPlaying((playing) => !playing);
    };
    globalThis.addEventListener("keydown", onKeyDown);
    return () => globalThis.removeEventListener("keydown", onKeyDown);
  }, [sequencerOpen]);

  // Focus management when sequencer opens
  const gridRefInternal = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (sequencerOpen) {
      const ref = gridRef || gridRefInternal;
      if (ref?.current) {
        requestAnimationFrame(() => {
          // Step options opened from the keyboard in the meantime keep focus
          // (frames come late in a hidden window)
          if (
            (document.activeElement as HTMLElement | null)?.closest?.(
              '[data-testid="step-options"]',
            )
          ) {
            return;
          }
          ref.current?.focus();
        });
      }
    }
  }, [sequencerOpen, gridRef]);

  // UI styling constants are now imported from shared constants

  return {
    currentSeqStep,
    cycleStrength,
    firingVoices,
    focusedStep,
    gridRefInternal,
    handleStepGridKeyDown,
    // The kit still playing while this one waits for the bar line
    heldKit: isHeld ? playingBar.kitName : undefined,
    // State
    isSeqPlaying,

    LED_GLOWS,
    NUM_STEPS,
    NUM_VOICES,
    paintSteps,
    // Where the play order is; the first letter while stopped
    playingBar: isSeqPlaying
      ? playingBar
      : { ...FIRST_BAR, sequence: sequenceAt(order, 0) },
    // Constants
    ROW_COLORS,

    safeStepPattern,
    setFocusedStep,
    // Actions
    setIsSeqPlaying,
    setStepVelocity,
    toggleStep,
  };
}

/** Whether a key event came from the grid itself or one of its pads. */
function isGridKeyTarget(
  container: EventTarget | null,
  target: EventTarget | null,
): boolean {
  const grid = container as HTMLElement | null;
  if (!grid?.contains) return true; // no DOM to check (tests): assume a pad
  if (target === grid) return true;
  const el = target as HTMLElement | null;
  return !!el && grid.contains(el) && el.getAttribute?.("role") === "gridcell";
}

/**
 * Controls where Space has its own meaning (typing, pressing a button,
 * ticking a box, opening a select). The grid and its step pads are not:
 * the grid's own handler turns Space into play/stop.
 */
function usesSpaceItself(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el?.tagName) return false;
  const role = el.getAttribute?.("role");
  if (role === "grid" || role === "gridcell") return false;
  return (
    ["BUTTON", "INPUT", "SELECT", "TEXTAREA"].includes(el.tagName) ||
    el.isContentEditable === true
  );
}
