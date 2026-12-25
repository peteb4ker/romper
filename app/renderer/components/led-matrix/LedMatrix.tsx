import React, { useEffect, useRef, useState } from "react";

import { isModalDialogOpen } from "../../utils/modalDialog";
import { getAllLevels } from "./audioLevels";
import { getLedDisplay } from "./ledDisplay";
import { type Direction, turnSnake } from "./ledGames";
import {
  createScene,
  LED_COLS,
  LED_ROWS,
  type Point,
  renderScene,
  type Ripple,
  RIPPLE_SECONDS,
} from "./ledScenes";
import { type FoodSound, loadFoodSounds, playFood } from "./snakeSounds";
import { prefersLessMotion, useCanvasFrames } from "./useCanvasFrames";

const ARROWS: Record<string, Direction> = {
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
};

/**
 * The matrix in the app's header: the open kit and its beat, the tempo, the
 * write to the card, and a few things to find. Opens the About box.
 */
const LedMatrix: React.FC = React.memo(() => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [scene] = useState(createScene);
  const pointerRef = useRef<null | Point>(null);
  const ripplesRef = useRef<Ripple[]>([]);
  const lastInputRef = useRef(performance.now() / 1000);

  // Any key or movement counts as using Romper
  useEffect(() => {
    const onInput = () => {
      lastInputRef.current = performance.now() / 1000;
    };
    const events = ["keydown", "pointerdown", "pointermove", "wheel"];
    for (const event of events) {
      globalThis.addEventListener(event, onInput, { passive: true });
    }
    return () => {
      for (const event of events) {
        globalThis.removeEventListener(event, onInput);
      }
    };
  }, []);

  // While the snake runs, the arrow keys are its own, unless a dialog is open
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const direction = ARROWS[event.key];
      if (!direction || scene.snake?.endedAt !== null) return;
      if (isModalDialogOpen()) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      scene.snake.state = turnSnake(scene.snake.state, direction);
    };
    globalThis.addEventListener("keydown", onKeyDown, true);
    return () => globalThis.removeEventListener("keydown", onKeyDown, true);
  }, [scene]);

  // Its food plays the last kit's samples, loaded as a game starts
  const foodRef = useRef<{ since: number; sounds: FoodSound[] } | null>(null);
  const loadFood = (since: null | number) => {
    if (since === null || foodRef.current?.since === since) return;
    const food = { since, sounds: [] as FoodSound[] };
    foodRef.current = food;
    void loadFoodSounds().then((sounds) => {
      food.sounds = sounds;
    });
  };

  useCanvasFrames(
    canvasRef,
    (now, dt, colors) => {
      const display = getLedDisplay();
      loadFood(display.snakeSince);
      ripplesRef.current = ripplesRef.current.filter(
        (ripple) => now - ripple.startedAt < RIPPLE_SECONDS,
      );
      renderScene(scene, {
        calm: prefersLessMotion(),
        colors,
        date: new Date(),
        display,
        dt,
        lastInputAt: lastInputRef.current,
        levels: getAllLevels(),
        now,
        onEat: (voice) => {
          const sound = foodRef.current?.sounds[voice - 1];
          if (sound) playFood(sound);
        },
        pointer: pointerRef.current,
        ripples: ripplesRef.current,
      });
      return scene.frame;
    },
    () => scene.isIdle,
  );

  const pointAt = (event: React.MouseEvent): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * LED_COLS - 0.5,
      y: ((event.clientY - box.top) / box.height) * LED_ROWS - 0.5,
    };
  };

  return (
    <button
      aria-label="About Romper"
      className="flex-shrink-0 rounded-[5px] bg-[#0a0909] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-primary"
      data-testid="led-matrix"
      onClick={(event) => {
        // A key press has no position: the ring starts in the middle
        const isKey = event.detail === 0;
        const at = isKey
          ? { x: LED_COLS / 2, y: LED_ROWS / 2 }
          : pointAt(event);
        ripplesRef.current.push({ ...at, startedAt: performance.now() / 1000 });
        globalThis.dispatchEvent(new CustomEvent("menu-about"));
      }}
      onMouseLeave={() => {
        pointerRef.current = null;
      }}
      onMouseMove={(event) => {
        pointerRef.current = pointAt(event);
      }}
      type="button"
    >
      <canvas className="block h-[33px] w-[126px]" ref={canvasRef} />
    </button>
  );
});

LedMatrix.displayName = "LedMatrix";

export default LedMatrix;
