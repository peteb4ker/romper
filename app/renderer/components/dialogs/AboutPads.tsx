import React, { useEffect, useRef, useState } from "react";

import { getLedDisplay } from "../led-matrix/ledDisplay";
import { createFrame, light } from "../led-matrix/ledFrame";
import {
  loadPadSounds,
  PAD_ROWS,
  type PadSound,
  playPad,
} from "../led-matrix/padSounds";
import {
  prefersLessMotion,
  useCanvasFrames,
} from "../led-matrix/useCanvasFrames";
import { silenceAllVoices } from "../voiceChoke";

const STEPS = 16;
const DEFAULT_BPM = 100;
/** How far ahead of its time a step is handed to the audio clock */
const LOOKAHEAD_MS = 100;
/** Lit until you draw your own, if no kit has a beat to start from */
const FIRST_BEAT = ["x-----x---x-----", "----x-------x---", "--x---x---x---x-"];

/**
 * The About box's lights, which play: drag across them to draw a beat of 16
 * steps, two rows for each voice, on the samples of the kit you had open. It
 * starts with the first light you touch, and loops while any are lit.
 */
const AboutPads: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef(createFrame(STEPS, PAD_ROWS));
  const [startingPads] = useState(firstPads);
  // Whether each light is lit, row by row
  const padsRef = useRef(startingPads);
  const soundsRef = useRef<PadSound[]>([]);
  // What a drag does to the lights it crosses; null between drags
  const drawingRef = useRef<boolean | null>(null);
  const clockRef = useRef<{
    /** Steps handed to the audio clock and not heard yet */
    due: { at: number; step: number }[];
    /** When the next step is due (performance.now() ms) */
    nextAt: number;
    nextStep: number;
    /** The step that's sounding */
    step: number;
  } | null>(null);
  const flashRef = useRef(new Float32Array(STEPS * PAD_ROWS));

  useEffect(() => {
    let isOpen = true;
    void loadPadSounds().then((sounds) => {
      if (isOpen) soundsRef.current = sounds;
    });
    return () => {
      isOpen = false;
      if (clockRef.current) silenceAllVoices();
      clockRef.current = null;
    };
  }, []);

  /** Schedule the steps that are nearly due, and note the one that's heard */
  const runClock = () => {
    const clock = clockRef.current;
    if (!clock) return;
    const nowMs = performance.now();
    const stepMs = 60000 / (getLedDisplay().beat?.bpm ?? DEFAULT_BPM) / 4;
    // The window was hidden: carry on from now rather than catch up
    if (clock.nextAt < nowMs - stepMs) clock.nextAt = nowMs;
    while (clock.nextAt < nowMs + LOOKAHEAD_MS) {
      for (const sound of soundsOn(
        padsRef.current,
        clock.nextStep,
        soundsRef.current,
      )) {
        playPad(sound, clock.nextAt);
      }
      clock.due.push({ at: clock.nextAt, step: clock.nextStep });
      clock.nextAt += stepMs;
      clock.nextStep = (clock.nextStep + 1) % STEPS;
    }
    while (clock.due.length > 0 && clock.due[0].at <= nowMs) {
      clock.step = clock.due.shift()?.step ?? 0;
      for (let row = 0; row < PAD_ROWS; row++) {
        const pad = row * STEPS + clock.step;
        if (padsRef.current[pad]) flashRef.current[pad] = 1;
      }
    }
  };

  useCanvasFrames(canvasRef, (now, dt, colors) => {
    runClock();
    const calm = prefersLessMotion();
    const frame = frameRef.current;
    frame.pixels.fill(0);
    padsRef.current.forEach((isLit, pad) => {
      const col = pad % STEPS;
      const row = Math.floor(pad / STEPS);
      flashRef.current[pad] *= Math.exp(-dt * 6);
      const drift = calm ? 0 : 0.03 * Math.sin(col * 0.7 + row + now);
      const unlit = col === clockRef.current?.step ? 0.22 : 0.07 + drift;
      const level = isLit ? 0.6 + flashRef.current[pad] * 0.4 : unlit;
      light(frame, col, row, colors[Math.floor(row / 2)], level);
    });
    return frame;
  });

  const padAt = (event: React.PointerEvent): number => {
    const box = event.currentTarget.getBoundingClientRect();
    const col = ((event.clientX - box.left) / box.width) * STEPS;
    const row = ((event.clientY - box.top) / box.height) * PAD_ROWS;
    return (
      Math.floor(clamp(row, PAD_ROWS)) * STEPS + Math.floor(clamp(col, STEPS))
    );
  };

  const draw = (pad: number) => {
    const isLit = drawingRef.current;
    const pads = padsRef.current;
    if (isLit === null || pads[pad] === isLit) return;
    pads[pad] = isLit;
    // The loop ends with the last light, and starts again with the next
    if (!pads.some(Boolean)) clockRef.current = null;
    else clockRef.current ??= startClock();
  };

  return (
    <canvas
      aria-hidden="true"
      className="block w-full aspect-[2/1] cursor-crosshair touch-none"
      data-testid="about-pads"
      onPointerCancel={() => {
        drawingRef.current = null;
      }}
      onPointerDown={(event) => {
        // The open kit's own beat would fight with this one for the voices
        const { beat } = getLedDisplay();
        if (beat?.playing) beat.stop();
        const pad = padAt(event);
        drawingRef.current = !padsRef.current[pad];
        draw(pad);
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onPointerMove={(event) => draw(padAt(event))}
      onPointerUp={() => {
        drawingRef.current = null;
      }}
      ref={canvasRef}
    />
  );
};

function clamp(value: number, size: number): number {
  return Math.min(size - 1, Math.max(0, value));
}

/** The last kit's beat on each voice's first row, or one to start from */
function firstPads(): boolean[] {
  const pads = new Array<boolean>(STEPS * PAD_ROWS).fill(false);
  const steps = getLedDisplay().beat?.steps;
  const isOn = steps?.some((row) => row.some((velocity) => velocity > 0))
    ? (voice: number, step: number) => (steps[voice]?.[step] ?? 0) > 0
    : (voice: number, step: number) => FIRST_BEAT[voice]?.[step] === "x";
  for (let voice = 0; voice < PAD_ROWS / 2; voice++) {
    for (let step = 0; step < STEPS; step++) {
      pads[voice * 2 * STEPS + step] = isOn(voice, step);
    }
  }
  return pads;
}

/** One sound for each voice: a voice plays one at a time, so its second row
 * wins where both are lit */
function soundsOn(
  pads: boolean[],
  step: number,
  sounds: PadSound[],
): PadSound[] {
  const byVoice = new Map<number, PadSound>();
  sounds.forEach((sound, row) => {
    if (pads[row * STEPS + step]) byVoice.set(sound.voice, sound);
  });
  return [...byVoice.values()];
}

function startClock() {
  return { due: [], nextAt: performance.now(), nextStep: 0, step: -1 };
}

export default AboutPads;
