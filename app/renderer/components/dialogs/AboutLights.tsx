import React, { useEffect, useRef } from "react";

import type { Point } from "../led-matrix/ledScenes";

import { getLedDisplay } from "../led-matrix/ledDisplay";
import { type Rgb } from "../led-matrix/ledFrame";
import {
  createPond,
  dropIn,
  NAME_TOP,
  type Pond,
  POND_COLS,
  renderPond,
} from "../led-matrix/ledPond";
import {
  prefersLessMotion,
  useCanvasFrames,
} from "../led-matrix/useCanvasFrames";

/** Without a beat or a touch, a small drop falls about this often */
const RAIN_SECONDS = 2.4;

/**
 * The LED matrix behind the About box's text. The pointer leaves a wake, a
 * click drops a ring in the next voice's color, and a kit that's playing
 * drops one for each hit. The text over it lets the pointer through.
 */
const AboutLights: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pondRef = useRef<null | Pond>(null);
  const pointerRef = useRef<null | Point>(null);
  /** What to let fall on the next frame */
  const dropsRef = useRef<{ at: Point; size: number; voice: number }[]>([]);
  const nextVoiceRef = useRef(0);
  const stepRef = useRef(-1);
  const rainAtRef = useRef(0);

  // The box covers its lights with text, so they follow the whole box
  useEffect(() => {
    const canvas = canvasRef.current;
    const box = canvas?.parentElement;
    if (!canvas || !box) return;
    const pointAt = (event: PointerEvent): Point => {
      const { height, left, top, width } = canvas.getBoundingClientRect();
      const rows = pondRef.current?.frame.rows ?? 1;
      return {
        x: ((event.clientX - left) / width) * POND_COLS - 0.5,
        y: ((event.clientY - top) / height) * rows - 0.5,
      };
    };
    const onMove = (event: PointerEvent) => {
      const at = pointAt(event);
      const from = pointerRef.current;
      pointerRef.current = at;
      if (!from) return;
      const moved = Math.hypot(at.x - from.x, at.y - from.y);
      const size = Math.min(0.5, moved * 0.12);
      if (size > 0.02) dropsRef.current.push({ at, size, voice: 0 });
    };
    const onLeave = () => {
      pointerRef.current = null;
    };
    const onDown = (event: PointerEvent) => {
      if ((event.target as Element).closest("button")) return;
      const voice = nextVoiceRef.current;
      nextVoiceRef.current = (voice + 1) % 4;
      dropsRef.current.push({ at: pointAt(event), size: 2.6, voice });
    };
    box.addEventListener("pointermove", onMove);
    box.addEventListener("pointerleave", onLeave);
    box.addEventListener("pointerdown", onDown);
    return () => {
      box.removeEventListener("pointermove", onMove);
      box.removeEventListener("pointerleave", onLeave);
      box.removeEventListener("pointerdown", onDown);
    };
  }, []);

  /** The kit's hits on the step that just sounded, or now and then some rain */
  const fallOnItsOwn = (pond: Pond, now: number, colors: Rgb[]) => {
    const { rows } = pond.frame;
    const { beat } = getLedDisplay();
    if (beat?.playing) {
      rainAtRef.current = now + RAIN_SECONDS;
      if (beat.step === stepRef.current) return;
      stepRef.current = beat.step;
      beat.steps.forEach((steps, voice) => {
        const velocity = steps[beat.step] ?? 0;
        if (velocity === 0) return;
        const at = { x: ((voice + 0.5) / 4) * POND_COLS, y: NAME_TOP + 10 };
        dropIn(pond, at, colors[voice], 0.6 + (velocity / 127) * 1.1);
      });
      return;
    }
    stepRef.current = -1;
    if (now < rainAtRef.current) return;
    rainAtRef.current = now + RAIN_SECONDS * (0.6 + randomPart() * 0.8);
    const at = { x: randomPart() * POND_COLS, y: randomPart() * rows };
    dropIn(pond, at, colors[Math.floor(randomPart() * 4)], 1.3);
  };

  useCanvasFrames(canvasRef, (now, dt, colors) => {
    const calm = prefersLessMotion();
    const canvas = canvasRef.current;
    const pitch = (canvas?.clientWidth ?? 0) / (POND_COLS + 0.5);
    const rows = Math.max(
      1,
      Math.round((canvas?.clientHeight ?? 0) / (pitch || 1) - 0.5),
    );
    let pond = pondRef.current;
    if (pond?.frame.rows !== rows) {
      const isFirst = pond === null;
      pond = createPond(rows, pond?.openedAt ?? now);
      pondRef.current = pond;
      if (isFirst) {
        rainAtRef.current = now + RAIN_SECONDS;
        const middle = { x: (POND_COLS - 1) / 2, y: NAME_TOP + 3 };
        dropsRef.current.push({ at: middle, size: 3, voice: 0 });
      }
    }
    if (!calm) {
      fallOnItsOwn(pond, now, colors);
      for (const { at, size, voice } of dropsRef.current) {
        dropIn(pond, at, colors[voice], size);
      }
    }
    dropsRef.current = [];
    return renderPond(pond, {
      calm,
      colors,
      dt,
      now,
      pointer: pointerRef.current,
    });
  });

  return (
    <canvas
      className="absolute inset-0 h-full w-full"
      data-testid="about-lights"
      ref={canvasRef}
    />
  );
};

function randomPart(): number {
  return Math.random(); // NOSONAR - where a drop falls, not security
}

export default AboutLights;
