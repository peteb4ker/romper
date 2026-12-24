import type { SliceStep } from "@romper/shared/sliceTypes";

import {
  CaretRightIcon,
  DiceFiveIcon,
  LockSimpleIcon,
  ScissorsIcon,
} from "@phosphor-icons/react";
import React from "react";
import ReactDOM from "react-dom";

import type { SlotPlaybackStore } from "./hooks/kit-management/slotPlaybackStore";
import type { RolledSteps } from "./hooks/kit-management/useSlicerEditor";
import type { StereoLinks } from "./KitStepSequencer";

import { isContextMenuKey } from "../utils/keyboardShortcuts";
import { slotKey } from "../utils/slotKey";
import { sequentialSliceStep } from "./hooks/shared/sliceConstants";
import {
  type FocusedStep,
  SAMPLE_MODE_LABELS,
  type SampleMode,
} from "./hooks/shared/stepPatternConstants";
import {
  STEP_STRENGTHS,
  type StepStrength,
  STRENGTH_LABELS,
  STRENGTH_VELOCITY,
  strengthOf,
} from "./hooks/shared/stepStrength";
import { usePopoverDismiss } from "./hooks/shared/usePopoverDismiss";
import RowSound from "./RowSound";
import {
  HEADER_HEIGHT,
  LABEL_GAP,
  LABEL_WIDTH,
  MUTE_WIDTH,
  PAD_GAP,
  PADS_GAP,
  PADS_LEFT,
  ROW_GAP,
  SOLO_WIDTH,
  stepOffset,
  swingShift,
  TRY_WIDTH,
} from "./sequencerLayout";
import SequencerMenu, {
  SequencerMenuHeading,
  SequencerMenuItem,
} from "./SequencerMenu";
import SliceStepEditor from "./SliceStepEditor";

const SAMPLE_MODES: SampleMode[] = [
  "first",
  "random",
  "round-robin",
  "velocity",
];

const SAMPLE_MODE_TITLES: Record<SampleMode, string> = {
  first: "Always play the voice's first sample",
  random: "Play a random sample from the voice each time",
  "round-robin": "Play the voice's samples in turn",
  velocity:
    "Pick the sample by the step's strength: soft steps play the first ones, hard steps the last",
};

/** Space between the last pad and the row's settings. */
const SETTINGS_GAP = 20;

const NO_VOICES: ReadonlySet<number> = new Set();

const SLICE_COLUMN_WIDTH = 30;
const MODE_COLUMN_WIDTH = 132;
const LEVEL_COLUMN_WIDTH = 112;

const headerClass =
  "text-[10px] font-semibold uppercase tracking-wide text-text-tertiary";

/** What a step on a slice-mode row shows. */
export interface StepSliceDisplay {
  flash: boolean; // just changed by a roll
  lengthSlices: number;
  locked: boolean;
  random: boolean;
  startSlice: number;
}

interface StepButtonProps {
  isFiring: boolean;
  isFocused: boolean;
  isOn: boolean;
  isPlayhead: boolean;
  ledGlow: string;
  onClick: (e: React.MouseEvent) => void;
  onColor: string;
  onContextMenu: (e: React.MouseEvent) => void;
  onMouseDown: (e: React.MouseEvent) => void;
  onMouseEnter: (e: React.MouseEvent) => void;
  /** How far swing moves the pad to the right, in px */
  shift: number;
  slice?: StepSliceDisplay;
  stepIdx: number;
  /** Unset when the step is off */
  strength?: StepStrength;
  voiceIdx: number;
  voiceName: string;
  voiceNumber: number;
}

/** Off pads alternate shade by beat, like the TR-808's step groups. */
function offPadClass(stepIdx: number): string {
  return Math.floor(stepIdx / 4) % 2 === 0
    ? "bg-surface-3 border-border-default"
    : "bg-surface-4 border-border-default";
}

function sliceAriaSuffix(slice?: StepSliceDisplay): string {
  if (!slice) return "";
  const parts: string[] = [];
  if (slice.random) {
    parts.push("random slice");
  } else {
    parts.push(`slice ${slice.startSlice + 1}`);
    if (slice.lengthSlices > 1) {
      parts.push(`${slice.lengthSlices} slices long`);
    }
  }
  if (slice.locked) parts.push("locked");
  return `, ${parts.join(", ")}`;
}

function sliceToggleTitle(enabled: boolean, unavailable: boolean): string {
  if (enabled) {
    return "Slice mode on: each step plays a slice of the sample. Click to play whole samples again.";
  }
  if (unavailable) return "Add a sample to this voice to slice it";
  return "Slice mode: play parts of a long sample from each step";
}

/** Slice number (or dice), length bar and lock mark on a lit pad. */
const StepSliceContent: React.FC<{
  slice: StepSliceDisplay;
  stepIdx: number;
  voiceIdx: number;
}> = ({ slice, stepIdx, voiceIdx }) => (
  <span
    className="absolute inset-0 pointer-events-none select-none"
    data-testid={`seq-slice-${voiceIdx}-${stepIdx}`}
    style={{ zIndex: 1 }}
  >
    <span className="absolute inset-0 flex items-center justify-center text-[13px] font-bold tabular-nums">
      {slice.random ? (
        <DiceFiveIcon size={16} weight="bold" />
      ) : (
        slice.startSlice + 1
      )}
    </span>
    {slice.lengthSlices > 1 && !slice.random && (
      <span
        className="absolute bottom-1 left-1 h-[3px] rounded bg-current opacity-80"
        style={{
          // A quarter of the pad per slice of length, full at 4+
          width: `calc(${Math.min(1, slice.lengthSlices / 4) * 100}% - 8px)`,
        }}
      />
    )}
    {slice.locked && (
      <LockSimpleIcon
        className="absolute top-1.5 right-1"
        size={9}
        weight="fill"
      />
    )}
  </span>
);

const StepButton: React.FC<StepButtonProps> = ({
  isFiring,
  isFocused,
  isOn,
  isPlayhead,
  ledGlow,
  onClick,
  onColor,
  onContextMenu,
  onMouseDown,
  onMouseEnter,
  shift,
  slice,
  stepIdx,
  strength,
  voiceIdx,
  voiceName,
  voiceNumber,
}) => {
  const showSlice = slice && isOn;
  // The voice's color, or for a soft step a dim cap outlined in it
  const isSoft = strength === "soft";

  return (
    <button
      aria-label={`${voiceName}, step ${stepIdx + 1}, ${strength ?? "off"}${isOn ? sliceAriaSuffix(slice) : ""}`}
      aria-pressed={isOn}
      className={`relative shrink-0 rounded-md border-2 focus:outline-none transition-colors ${onColor} ${ledGlow}${slice?.flash ? " ring-2 ring-white" : ""}`}
      data-firing={isFiring || undefined}
      data-playhead={isPlayhead || undefined}
      data-slice-step={slice ? `${voiceIdx}:${stepIdx}` : undefined}
      data-strength={strength}
      data-testid={`seq-step-${voiceIdx}-${stepIdx}`}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onMouseDown={onMouseDown}
      onMouseEnter={onMouseEnter}
      role="gridcell"
      style={{
        backgroundColor: isSoft
          ? `color-mix(in srgb, var(--voice-${voiceNumber}) 28%, var(--surface-2))`
          : undefined,
        color: isOn && !isSoft ? `var(--voice-${voiceNumber}-ink)` : undefined,
        height: "var(--seq-pad-h)",
        left: shift || undefined,
        width: "var(--seq-pad)",
      }}
      type="button"
    >
      {/* A hard step has a bright bar along its top, unless it's all lit */}
      {strength === "hard" && !isFiring && (
        <span
          className="absolute inset-x-1 top-1 h-1 rounded-full bg-white pointer-events-none"
          data-testid={`seq-hard-${voiceIdx}-${stepIdx}`}
        />
      )}
      {/* The whole cap flashes as it fires, and fades unless motion is
          reduced */}
      {isFiring && (
        <span
          className="absolute -inset-0.5 rounded-md bg-white/70 pointer-events-none motion-safe:animate-seq-flash"
          data-testid={`seq-fire-${voiceIdx}-${stepIdx}`}
        />
      )}
      {showSlice && (
        <StepSliceContent slice={slice} stepIdx={stepIdx} voiceIdx={voiceIdx} />
      )}
      {isFocused && (
        <span
          className="absolute -inset-[3px] rounded-lg pointer-events-none"
          data-testid="seq-step-focus-ring"
          style={{
            boxShadow: "0 0 0 2px var(--focus-ring)",
            zIndex: 2,
          }}
        />
      )}
    </button>
  );
};

// Step options popover (right-click)
interface StepOptionsProps {
  onClose: () => void;
  /** Sets the step's strength; no choice without it */
  onStrengthChange?: (strength: StepStrength) => void;
  position: { x: number; y: number };
  sliceSection?: React.ReactNode;
  /** Unset when the step is off */
  strength?: StepStrength;
}

/**
 * The keys that open the focused step's options, the keyboard's right-click
 * (Q-06, RE-48): C, the context-menu key, or Shift+F10.
 */
export function isStepOptionsKey(
  e: Pick<
    React.KeyboardEvent,
    "altKey" | "ctrlKey" | "key" | "metaKey" | "shiftKey"
  >,
): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  return e.key === "c" || e.key === "C" || isContextMenuKey(e);
}

const StepOptions: React.FC<StepOptionsProps> = ({
  onClose,
  onStrengthChange,
  position,
  sliceSection,
  strength,
}) => {
  const popoverRef = React.useRef<HTMLDivElement>(null);
  const [adjustedPos, setAdjustedPos] = React.useState(position);

  usePopoverDismiss(popoverRef, onClose);

  // Take focus so Escape and typing go to the popover, not the grid behind
  React.useEffect(() => {
    popoverRef.current
      ?.querySelector<HTMLElement>('[data-testid^="strength-"]')
      ?.focus();
  }, []);

  React.useEffect(() => {
    const el = popoverRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 8;
    let { x, y } = position;
    if (rect.bottom > window.innerHeight - margin) {
      y = window.innerHeight - rect.height - margin;
    }
    if (rect.right > window.innerWidth - margin) {
      x = window.innerWidth - rect.width - margin;
    }
    if (x !== position.x || y !== position.y) {
      setAdjustedPos({ x, y });
    }
  }, [position]);

  return (
    <div
      aria-label="Step options"
      className="fixed z-50 bg-surface-2 border border-border-strong rounded-lg shadow-lg py-1 min-w-[220px]"
      data-testid="step-options"
      // Keep typing in the popover from reaching the grid's shortcuts
      // (portals still bubble React events); Escape must reach the dismiss hook.
      onKeyDown={(e) => {
        if (e.key === "Escape") return;
        e.stopPropagation();
      }}
      ref={popoverRef}
      role="dialog"
      style={{ left: adjustedPos.x, top: adjustedPos.y }}
    >
      {sliceSection && (
        <div className="border-b border-border-subtle mb-1 last:mb-0 last:border-b-0">
          {sliceSection}
        </div>
      )}
      {onStrengthChange && (
        <div className="px-3 pt-1 pb-2">
          <div className={`pb-1 ${headerClass}`}>Strength</div>
          <div
            aria-label="Strength"
            className="flex rounded-md border border-border-default bg-surface-2 p-0.5"
            role="group"
          >
            {STEP_STRENGTHS.map((option) => (
              <button
                aria-pressed={option === strength}
                className={`flex-1 rounded py-0.5 text-[11px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary transition-colors ${option === strength ? "bg-surface-4 text-text-primary" : "text-text-tertiary hover:text-text-primary"}`}
                data-testid={`strength-${option}`}
                key={option}
                onClick={() => onStrengthChange(option)}
                type="button"
              >
                {STRENGTH_LABELS[option]}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/** The pads a drag crossed: a quick one can skip pads within a row */
function cellsBetween(from: FocusedStep, to: FocusedStep): FocusedStep[] {
  if (from.voice !== to.voice) return [from, to];
  const first = Math.min(from.step, to.step);
  return Array.from({ length: Math.abs(to.step - from.step) + 1 }, (_, i) => ({
    step: first + i,
    voice: to.voice,
  }));
}

/** The step ruler: numbers, beat starts emphasised, and the running light. */
const StepRuler: React.FC<{ isSeqPlaying: boolean; playheadStep: number }> = ({
  isSeqPlaying,
  playheadStep,
}) => (
  <div
    aria-hidden
    className="flex items-end"
    data-testid="seq-step-ruler"
    style={{ gap: PAD_GAP, marginLeft: PADS_LEFT }}
  >
    {Array.from({ length: 16 }, (_, step) => {
      const lit = isSeqPlaying && step === playheadStep;
      return (
        <span
          className="flex flex-col items-center gap-0.5 shrink-0"
          key={step}
          style={{ width: "var(--seq-pad)" }}
        >
          <span
            className={`text-[10px] leading-none tabular-nums ${step % 4 === 0 ? "font-bold text-text-secondary" : "text-text-tertiary"}`}
          >
            {step + 1}
          </span>
          <span
            className={`block h-[3px] w-1/2 rounded-full ${lit ? "bg-transport-play" : "bg-border-subtle"}`}
            data-lit={lit || undefined}
            data-testid={`seq-ruler-led-${step}`}
          />
        </span>
      );
    })}
  </div>
);

interface StepSequencerGridProps {
  /** What the grid shows, for assistive technology */
  ariaLabel?: string;
  currentSeqStep: number;
  /** Rows that fire on the current step (they flash). */
  firingVoices?: boolean[];
  focusedStep: FocusedStep;
  gridRef: React.RefObject<HTMLDivElement | null>;
  handleStepGridKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  /** The kit still playing while the one on screen waits for the bar line */
  heldKit?: string;
  isSeqPlaying: boolean;
  /** Whether the sequence on screen is the one playing; its pads flash */
  isShownPlaying?: boolean;
  LED_GLOWS: string[];
  NUM_STEPS: number;
  NUM_VOICES: number;
  /** The row menu's actions; the row numbers open no menu without them */
  onClearRow?: (voiceIdx: number) => void;
  onCopyRow?: (fromVoiceIdx: number, toVoiceIdx: number) => void;
  /** Step through a step's strengths (Shift+click) */
  onCycleStrength?: (voiceIdx: number, stepIdx: number) => void;
  /** Move the sample being tried to the voice's first slot; no choice
   * without it */
  onMakeFirst?: (voiceNumber: number) => void;
  onMuteToggle?: (voiceNumber: number) => void;
  /** A drag across the pads: turn these steps on or off */
  onPaintSteps?: (cells: FocusedStep[], on: boolean, stroke: number) => void;
  /** Play the row's sample */
  onPlayRow?: (voiceNumber: number) => void;
  onSampleModeChange?: (voiceNumber: number, mode: SampleMode) => void;
  onSliceStepUpdate?: (
    voiceIdx: number,
    stepIdx: number,
    edit: (step: SliceStep) => SliceStep,
  ) => void;
  onSliceToggle?: (voiceNumber: number) => void;
  onSoloToggle?: (voiceNumber: number) => void;
  /** Replaces the default click (toggle) — used for slice-row selection. */
  onStepClick?: (voiceIdx: number, stepIdx: number) => void;
  onStepHover?: (step: FocusedStep | null) => void;
  /** Set a step's strength, as a velocity */
  onStepVelocity?: (
    voiceIdx: number,
    stepIdx: number,
    velocity: number,
  ) => void;
  onStepWheel?: (
    voiceIdx: number,
    stepIdx: number,
    delta: number,
    length: boolean,
  ) => void;
  /** Try the voice's next sample, or go back to its sample mode */
  onTryNext?: (voiceNumber: number) => void;
  onTryStop?: (voiceNumber: number) => void;
  onVolumeChange?: (voiceNumber: number, volume: number) => void;
  rolledSteps?: null | RolledSteps;
  ROW_COLORS: string[];
  safeStepPattern: number[][];
  sampleModes?: Record<number, SampleMode>;
  /** Each voice's sample names by slot */
  samples?: Record<number, string[]>;
  setFocusedStep: (step: FocusedStep) => void;
  /** Voices (by number) in slice mode. */
  sliceEnabled?: Record<number, boolean>;
  slicerDivision?: number;
  sliceSteps?: (null | SliceStep)[][];
  /** Voices (by number) that can't be sliced (no samples). */
  sliceUnavailable?: Record<number, boolean>;
  sliceViews?: { lengthSlices: number; startSlice: number }[][];
  /** Holds the decoded samples the rows draw */
  slotPlayback?: SlotPlaybackStore;
  soloed?: ReadonlySet<number>;
  stereoLinks?: StereoLinks;
  swing?: number;
  toggleStep: (voiceIdx: number, stepIdx: number) => void;
  /** The slots being tried, by voice */
  triedSlots?: Record<number, number | undefined>;
  voiceMutes?: Record<number, boolean>;
  /** The voices' names, by number */
  voiceNames?: Record<number, null | string | undefined>;
  voiceVolumes?: Record<number, number>;
}

/** Which of a voice's samples is being tried, such as "2 of 3" */
function tryingLabel(samples: string[], slot?: number): string | undefined {
  if (slot === undefined) return undefined;
  const upTo = samples.slice(0, slot + 1).filter(Boolean).length;
  return `${upTo} of ${samples.filter(Boolean).length}`;
}

const StepSequencerGrid: React.FC<StepSequencerGridProps> = ({
  ariaLabel = "Step sequencer grid",
  currentSeqStep,
  firingVoices = [],
  focusedStep,
  gridRef,
  handleStepGridKeyDown,
  heldKit,
  isSeqPlaying,
  isShownPlaying = true,
  LED_GLOWS,
  NUM_STEPS: _NUM_STEPS,
  NUM_VOICES,
  onClearRow,
  onCopyRow,
  onCycleStrength,
  onMakeFirst,
  onMuteToggle,
  onPaintSteps,
  onPlayRow,
  onSampleModeChange,
  onSliceStepUpdate,
  onSliceToggle,
  onSoloToggle,
  onStepClick,
  onStepHover,
  onStepVelocity,
  onStepWheel,
  onTryNext,
  onTryStop,
  onVolumeChange,
  rolledSteps,
  ROW_COLORS,
  safeStepPattern,
  sampleModes = {},
  samples = {},
  setFocusedStep,
  sliceEnabled = {},
  slicerDivision = 16,
  sliceSteps,
  sliceUnavailable = {},
  sliceViews,
  slotPlayback,
  soloed = NO_VOICES,
  stereoLinks,
  swing = 50,
  toggleStep,
  triedSlots = {},
  voiceMutes = {},
  voiceNames = {},
  voiceVolumes = {},
}) => {
  const [popover, setPopover] = React.useState<{
    stepIdx: number;
    voiceIdx: number;
    x: number;
    y: number;
  } | null>(null);
  // The focus ring shows only while the grid has keyboard focus
  const [hasFocus, setHasFocus] = React.useState(false);

  const [rowMenu, setRowMenu] = React.useState<{
    position: { x: number; y: number };
    voiceIdx: number;
  } | null>(null);
  const chipRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const closeRowMenu = () => {
    if (rowMenu) chipRefs.current[rowMenu.voiceIdx]?.focus();
    setRowMenu(null);
  };

  // Dragging across pads paints them. The pad it starts on decides whether
  // it turns steps on or off; until it reaches another pad it's a click.
  const strokeRef = React.useRef<{
    at: FocusedStep;
    id: number;
    on: boolean;
    painting: boolean;
  } | null>(null);
  const strokeCount = React.useRef(0);

  const startStroke = (e: React.MouseEvent, at: FocusedStep) => {
    strokeRef.current = null;
    if (e.button !== 0 || e.shiftKey || !onPaintSteps) return;
    strokeCount.current += 1;
    strokeRef.current = {
      at,
      id: strokeCount.current,
      on: safeStepPattern[at.voice][at.step] <= 0,
      painting: false,
    };
  };

  const continueStroke = (e: React.MouseEvent, to: FocusedStep) => {
    const stroke = strokeRef.current;
    if (!stroke || (e.buttons & 1) === 0) return;
    stroke.painting = true;
    onPaintSteps?.(cellsBetween(stroke.at, to), stroke.on, stroke.id);
    stroke.at = to;
  };

  const handleStepClick = (
    e: React.MouseEvent,
    voiceIdx: number,
    stepIdx: number,
  ) => {
    // A drag that ends where it began isn't a click
    if (strokeRef.current?.painting) return;
    if (e.shiftKey && onCycleStrength) {
      setFocusedStep({ step: stepIdx, voice: voiceIdx });
      onCycleStrength(voiceIdx, stepIdx);
      return;
    }
    if (onStepClick) {
      onStepClick(voiceIdx, stepIdx);
      return;
    }
    setFocusedStep({ step: stepIdx, voice: voiceIdx });
    toggleStep(voiceIdx, stepIdx);
  };

  // Scroll wheel over a slice step nudges its slice (Shift: its length).
  // A native non-passive listener so the page doesn't scroll meanwhile.
  React.useEffect(() => {
    const el = gridRef.current;
    if (!el || !onStepWheel) return;
    const onWheel = (e: WheelEvent) => {
      const target = (e.target as HTMLElement | null)?.closest?.(
        "[data-slice-step]",
      ) as HTMLElement | null | undefined;
      const id = target?.dataset.sliceStep;
      if (!id) return;
      const delta = e.deltaY || e.deltaX;
      if (!delta) return;
      e.preventDefault();
      const [voiceIdx, stepIdx] = id.split(":").map(Number);
      onStepWheel(voiceIdx, stepIdx, delta < 0 ? 1 : -1, e.shiftKey);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [gridRef, onStepWheel]);

  const stepSlice = (
    voiceIdx: number,
    stepIdx: number,
  ): StepSliceDisplay | undefined => {
    if (!sliceEnabled[voiceIdx + 1]) return undefined;
    const view = sliceViews?.[voiceIdx]?.[stepIdx];
    if (!view) return undefined;
    const cell = sliceSteps?.[voiceIdx]?.[stepIdx];
    return {
      flash:
        rolledSteps?.voiceIdx === voiceIdx &&
        rolledSteps.steps.includes(stepIdx),
      lengthSlices: view.lengthSlices,
      locked: cell?.locked ?? false,
      random: cell?.random ?? false,
      startSlice: view.startSlice,
    };
  };

  const handleStepContextMenu = (
    e: React.MouseEvent,
    voiceIdx: number,
    stepIdx: number,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    // The step being edited becomes the selected step, so the slice strip
    // and the popover always talk about the same step
    setFocusedStep({ step: stepIdx, voice: voiceIdx });
    setPopover({ stepIdx, voiceIdx, x: e.clientX, y: e.clientY });
  };

  // The keyboard's way in: open the focused step's options under its pad
  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const onPad =
      target === e.currentTarget ||
      target.getAttribute?.("role") === "gridcell";
    if (onPad && isStepOptionsKey(e)) {
      const { step: stepIdx, voice: voiceIdx } = focusedStep;
      const pad = gridRef.current?.querySelector<HTMLElement>(
        `[data-testid="seq-step-${voiceIdx}-${stepIdx}"]`,
      );
      const rect = pad?.getBoundingClientRect();
      e.preventDefault();
      e.stopPropagation();
      setPopover({
        stepIdx,
        voiceIdx,
        x: rect?.left ?? 0,
        y: (rect?.bottom ?? 0) + 4,
      });
      return;
    }
    handleStepGridKeyDown(e);
  };

  const closePopover = React.useCallback(() => {
    setPopover(null);
    gridRef.current?.focus();
  }, [gridRef]);

  return (
    <div
      aria-label={ariaLabel}
      className="relative flex flex-col"
      data-testid="kit-step-sequencer-grid"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setHasFocus(false);
        }
      }}
      onFocus={() => setHasFocus(true)}
      onKeyDown={handleGridKeyDown}
      onMouseLeave={() => onStepHover?.(null)}
      ref={gridRef}
      role="grid"
      style={{ gap: ROW_GAP, outline: "none" }}
      tabIndex={0}
    >
      {/* Playhead: a lit column across the ruler and all rows */}
      {isSeqPlaying && (
        <div
          aria-hidden
          className="absolute -top-1 -bottom-1 rounded-md pointer-events-none"
          data-testid="seq-playhead-column"
          style={{
            background: "var(--seq-playhead-band)",
            left: `calc(${PADS_LEFT - PAD_GAP / 2}px + ${stepOffset(currentSeqStep)})`,
            width: "var(--seq-pitch)",
            zIndex: 3,
          }}
        />
      )}

      {/* Header: step ruler and the row-settings column titles */}
      <div className="flex items-end" style={{ height: HEADER_HEIGHT }}>
        <span
          className="absolute left-0 truncate text-xs text-text-secondary"
          data-testid="held-kit"
          role="status"
          style={{ maxWidth: PADS_LEFT - PADS_GAP }}
        >
          {heldKit && `Playing ${heldKit} until the next bar`}
        </span>
        <StepRuler isSeqPlaying={isSeqPlaying} playheadStep={currentSeqStep} />
        <div
          className="flex items-end gap-2.5"
          style={{ marginLeft: SETTINGS_GAP }}
        >
          {onSliceToggle && (
            <span
              aria-hidden
              className={`${headerClass} text-center`}
              style={{ width: SLICE_COLUMN_WIDTH }}
            >
              Slice
            </span>
          )}
          <span
            aria-hidden
            className={`${headerClass} text-center`}
            style={{ width: MODE_COLUMN_WIDTH }}
          >
            Sample
          </span>
          <span
            aria-hidden
            className={headerClass}
            style={{ width: LEVEL_COLUMN_WIDTH }}
          >
            Level
          </span>
        </div>
      </div>

      {Array.from({ length: NUM_VOICES }, (_, index) => index).map(
        (voiceIdx) => {
          const voiceNumber = voiceIdx + 1;
          const isLinkedSecondary =
            stereoLinks?.linkedSecondaries.has(voiceNumber) ?? false;

          const volume = voiceVolumes[voiceNumber] ?? 100;
          const mode = sampleModes[voiceNumber] || "first";
          const isMuted = voiceMutes[voiceNumber] ?? false;
          const isSoloed = soloed.has(voiceNumber);
          // Solo wins over mute
          const isSilent = soloed.size > 0 ? !isSoloed : isMuted;
          const voiceName = voiceNames[voiceNumber] || `Voice ${voiceNumber}`;
          const voiceSamples = samples[voiceNumber] ?? [];
          const sampleCount = voiceSamples.filter(Boolean).length;
          const triedSlot = triedSlots[voiceNumber];
          const shownSlot = triedSlot ?? 0;
          const voiceLabel =
            stereoLinks?.primaryLabels[voiceNumber] ?? voiceNumber;
          const isFiring = firingVoices[voiceIdx] ?? false;

          return (
            <div
              aria-hidden={isLinkedSecondary || undefined}
              className={`flex flex-row items-center${isLinkedSecondary ? " overflow-hidden" : ""}`}
              data-testid={
                isLinkedSecondary ? undefined : `seq-row-${voiceIdx}`
              }
              key={`seq-row-voice-${voiceIdx}`}
              role={isLinkedSecondary ? undefined : "row"}
              style={
                isLinkedSecondary
                  ? { height: 0, marginTop: -ROW_GAP, opacity: 0 }
                  : { height: "var(--seq-pad-h)" }
              }
            >
              {/* Voice number chip: lit in the voice color, flashes on a hit */}
              <button
                aria-haspopup="dialog"
                aria-label={`Voice ${voiceLabel}: copy or clear the row`}
                className="relative flex items-center justify-center h-[min(36px,var(--seq-pad-h))] text-sm font-bold rounded-md shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
                data-testid={`seq-voice-label-${voiceIdx}`}
                disabled={isLinkedSecondary || !onClearRow}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setRowMenu({
                    position: { x: rect.left, y: rect.bottom + 4 },
                    voiceIdx,
                  });
                }}
                ref={(el) => {
                  chipRefs.current[voiceIdx] = el;
                }}
                style={{
                  background: `var(--voice-${voiceNumber})`,
                  color: `var(--voice-${voiceNumber}-ink)`,
                  marginRight: LABEL_GAP,
                  width: LABEL_WIDTH,
                }}
                title="Copy or clear this row"
                type="button"
              >
                {voiceLabel}
                {isFiring && (
                  <span
                    className="absolute inset-0 rounded-md bg-white/35 motion-safe:animate-seq-fire"
                    data-testid={`seq-voice-fire-${voiceIdx}`}
                    // Restart the flash on every step this voice fires
                    key={currentSeqStep}
                  />
                )}
              </button>

              <RowSound
                name={voiceName}
                onPlay={() => onPlayRow?.(voiceNumber)}
                sampleName={voiceSamples[shownSlot] || undefined}
                slotKey={slotKey(voiceNumber, shownSlot)}
                slotPlayback={slotPlayback}
                trying={tryingLabel(voiceSamples, triedSlot)}
                voiceNumber={voiceNumber}
              />
              <button
                aria-label={`Try the next sample on ${voiceName}`}
                className="flex items-center justify-center h-[min(30px,var(--seq-pad-h))] rounded-md border border-border-default bg-surface-2 text-text-tertiary shrink-0 hover:text-text-primary hover:bg-surface-3 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary transition-colors"
                data-testid={`try-next-${voiceIdx}`}
                disabled={sampleCount < 2}
                onClick={() => onTryNext?.(voiceNumber)}
                style={{ marginInline: LABEL_GAP, width: TRY_WIDTH }}
                title="Try this voice's next sample. Nothing is saved; click the row's number to keep it or go back."
                type="button"
              >
                <CaretRightIcon size={13} weight="bold" />
              </button>

              {/* Mute: a performance control, so it sits with the row label */}
              <button
                aria-label={`${isMuted ? "Unmute" : "Mute"} voice ${voiceNumber}`}
                aria-pressed={isMuted}
                className={`flex items-center justify-center h-[min(30px,var(--seq-pad-h))] rounded-md border text-xs font-bold shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary transition-colors ${isMuted ? "bg-accent-warning border-accent-warning text-[#1a1d23]" : "bg-surface-2 border-border-default text-text-tertiary hover:text-text-primary hover:bg-surface-3"}`}
                data-testid={`voice-mute-${voiceIdx}`}
                onClick={() => onMuteToggle?.(voiceNumber)}
                style={{ marginRight: LABEL_GAP, width: MUTE_WIDTH }}
                title={
                  isMuted
                    ? "Muted for this session. Click to unmute."
                    : "Mute this voice (for this session only)"
                }
                type="button"
              >
                M
              </button>

              <button
                aria-label={`${isSoloed ? "Stop soloing" : "Solo"} voice ${voiceNumber}`}
                aria-pressed={isSoloed}
                className={`flex items-center justify-center h-[min(30px,var(--seq-pad-h))] rounded-md border text-xs font-bold shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary transition-colors ${isSoloed ? "bg-transport-play border-transport-play text-[#1a1d23]" : "bg-surface-2 border-border-default text-text-tertiary hover:text-text-primary hover:bg-surface-3"}`}
                data-testid={`voice-solo-${voiceIdx}`}
                onClick={() => onSoloToggle?.(voiceNumber)}
                style={{ marginRight: PADS_GAP, width: SOLO_WIDTH }}
                title={
                  isSoloed
                    ? "Soloed for this session. Click to stop."
                    : "Solo: silence the voices that aren't soloed (for this session only)"
                }
                type="button"
              >
                S
              </button>

              {/* Pads */}
              <div
                className={`flex items-center transition-opacity${isSilent && !isLinkedSecondary ? " opacity-35" : ""}`}
                style={{ gap: PAD_GAP }}
              >
                {Array.from({ length: 16 }, (_, stepIdx) => {
                  const velocity = safeStepPattern[voiceIdx][stepIdx];
                  const isOn = velocity > 0;
                  const isPlayhead = isSeqPlaying && currentSeqStep === stepIdx;

                  return (
                    <StepButton
                      isFiring={isPlayhead && isFiring && isShownPlaying}
                      isFocused={
                        hasFocus &&
                        focusedStep.voice === voiceIdx &&
                        focusedStep.step === stepIdx
                      }
                      isOn={isOn}
                      isPlayhead={isPlayhead}
                      key={`seq-step-voice-${voiceIdx}-step-${stepIdx}`}
                      ledGlow={
                        strengthOf(velocity) === "hard" && isOn
                          ? LED_GLOWS[voiceIdx]
                          : ""
                      }
                      onClick={(e) => handleStepClick(e, voiceIdx, stepIdx)}
                      onColor={
                        isOn ? ROW_COLORS[voiceIdx] : offPadClass(stepIdx)
                      }
                      onContextMenu={(e) =>
                        handleStepContextMenu(e, voiceIdx, stepIdx)
                      }
                      onMouseDown={(e) =>
                        startStroke(e, { step: stepIdx, voice: voiceIdx })
                      }
                      onMouseEnter={(e) => {
                        const pad = { step: stepIdx, voice: voiceIdx };
                        continueStroke(e, pad);
                        onStepHover?.(pad);
                      }}
                      shift={swingShift(stepIdx, swing)}
                      slice={stepSlice(voiceIdx, stepIdx)}
                      stepIdx={stepIdx}
                      strength={isOn ? strengthOf(velocity) : undefined}
                      voiceIdx={voiceIdx}
                      voiceName={voiceName}
                      voiceNumber={voiceNumber}
                    />
                  );
                })}
              </div>

              {/* Saved voice settings */}
              <div
                className="flex items-center gap-2.5"
                style={{ marginLeft: SETTINGS_GAP }}
              >
                {onSliceToggle && (
                  <button
                    aria-label={`Slice mode for voice ${voiceNumber}`}
                    aria-pressed={sliceEnabled[voiceNumber] ?? false}
                    className={`flex items-center justify-center h-[min(30px,var(--seq-pad-h))] rounded-md border focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${sliceEnabled[voiceNumber] ? "bg-surface-3 border-border-strong" : "bg-surface-2 border-border-default text-text-tertiary hover:text-text-primary hover:bg-surface-3"}`}
                    data-testid={`slice-toggle-${voiceIdx}`}
                    disabled={
                      !sliceEnabled[voiceNumber] &&
                      sliceUnavailable[voiceNumber]
                    }
                    onClick={() => onSliceToggle(voiceNumber)}
                    style={{
                      color: sliceEnabled[voiceNumber]
                        ? `var(--voice-${voiceNumber})`
                        : undefined,
                      width: SLICE_COLUMN_WIDTH,
                    }}
                    title={sliceToggleTitle(
                      sliceEnabled[voiceNumber] ?? false,
                      sliceUnavailable[voiceNumber] ?? false,
                    )}
                    type="button"
                  >
                    <ScissorsIcon size={15} weight="bold" />
                  </button>
                )}

                {/* Sample mode: which of the voice's samples each hit plays */}
                <div
                  aria-label={`Sample mode for voice ${voiceNumber}`}
                  className="flex h-[min(30px,var(--seq-pad-h))] rounded-md border border-border-default bg-surface-2 p-0.5"
                  data-testid={`sample-mode-${voiceIdx}`}
                  role="group"
                  style={{ width: MODE_COLUMN_WIDTH }}
                >
                  {SAMPLE_MODES.map((m) => (
                    <button
                      aria-pressed={m === mode}
                      className={`flex-1 rounded text-[11px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary transition-colors ${m === mode ? "bg-surface-4 text-text-primary" : "text-text-tertiary hover:text-text-primary"}`}
                      data-testid={`sample-mode-${voiceIdx}-${m}`}
                      key={m}
                      onClick={() => {
                        if (m !== mode) onSampleModeChange?.(voiceNumber, m);
                      }}
                      title={SAMPLE_MODE_TITLES[m]}
                      type="button"
                    >
                      {SAMPLE_MODE_LABELS[m]}
                    </button>
                  ))}
                </div>

                {/* Level */}
                <label
                  className="flex items-center gap-2"
                  style={{ width: LEVEL_COLUMN_WIDTH }}
                  title={`Volume for voice ${voiceNumber}: ${volume}`}
                >
                  <input
                    aria-label={`Volume for voice ${voiceNumber}`}
                    className="flex-1 min-w-0 h-1 cursor-pointer"
                    data-testid={`voice-volume-${voiceIdx}`}
                    max={100}
                    min={0}
                    onChange={(e) =>
                      onVolumeChange?.(
                        voiceNumber,
                        Number.parseInt(e.target.value, 10),
                      )
                    }
                    style={{ accentColor: `var(--voice-${voiceNumber})` }}
                    type="range"
                    value={volume}
                  />
                  <span className="w-7 text-right text-[11px] tabular-nums text-text-secondary">
                    {volume}
                  </span>
                </label>
              </div>
            </div>
          );
        },
      )}

      {rowMenu && onClearRow && (
        <SequencerMenu
          label={`Row ${rowMenu.voiceIdx + 1}`}
          onClose={closeRowMenu}
          position={rowMenu.position}
          testId="seq-row-menu"
        >
          {triedSlots[rowMenu.voiceIdx + 1] !== undefined && (
            <>
              <SequencerMenuHeading>
                Trying sample {(triedSlots[rowMenu.voiceIdx + 1] ?? 0) + 1}
              </SequencerMenuHeading>
              {onMakeFirst && (triedSlots[rowMenu.voiceIdx + 1] ?? 0) > 0 && (
                <SequencerMenuItem
                  onClick={() => {
                    onMakeFirst(rowMenu.voiceIdx + 1);
                    closeRowMenu();
                  }}
                  testId="make-first"
                >
                  Make it the first sample
                </SequencerMenuItem>
              )}
              <SequencerMenuItem
                onClick={() => {
                  onTryStop?.(rowMenu.voiceIdx + 1);
                  closeRowMenu();
                }}
                testId="stop-trying"
              >
                Stop trying it
              </SequencerMenuItem>
              <div className="my-1 border-t border-border-subtle" />
            </>
          )}
          <SequencerMenuHeading>Copy this row to</SequencerMenuHeading>
          {Array.from({ length: NUM_VOICES }, (_, to) => to)
            .filter(
              (to) =>
                to !== rowMenu.voiceIdx &&
                !stereoLinks?.linkedSecondaries.has(to + 1),
            )
            .map((to) => (
              <SequencerMenuItem
                key={to}
                onClick={() => {
                  onCopyRow?.(rowMenu.voiceIdx, to);
                  closeRowMenu();
                }}
                testId={`copy-row-to-${to}`}
              >
                Voice {stereoLinks?.primaryLabels[to + 1] ?? to + 1}
              </SequencerMenuItem>
            ))}
          <div className="my-1 border-t border-border-subtle" />
          <SequencerMenuItem
            onClick={() => {
              onClearRow(rowMenu.voiceIdx);
              closeRowMenu();
            }}
            testId="clear-row"
          >
            Clear this row
          </SequencerMenuItem>
        </SequencerMenu>
      )}

      {/* Step options popover — portal to body to escape overflow:hidden + transform */}
      {popover &&
        ReactDOM.createPortal(
          <StepOptions
            onClose={closePopover}
            onStrengthChange={
              onStepVelocity &&
              ((strength) =>
                onStepVelocity(
                  popover.voiceIdx,
                  popover.stepIdx,
                  STRENGTH_VELOCITY[strength],
                ))
            }
            position={popover}
            sliceSection={
              sliceEnabled[popover.voiceIdx + 1] && onSliceStepUpdate ? (
                <SliceStepEditor
                  division={slicerDivision}
                  onChange={(edit) =>
                    onSliceStepUpdate(popover.voiceIdx, popover.stepIdx, edit)
                  }
                  step={
                    sliceSteps?.[popover.voiceIdx]?.[popover.stepIdx] ??
                    sequentialSliceStep(popover.stepIdx, slicerDivision)
                  }
                />
              ) : undefined
            }
            strength={
              safeStepPattern[popover.voiceIdx][popover.stepIdx] > 0
                ? strengthOf(safeStepPattern[popover.voiceIdx][popover.stepIdx])
                : undefined
            }
          />,
          document.body,
        )}
    </div>
  );
};

export default StepSequencerGrid;
