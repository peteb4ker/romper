import { describe, expect, it } from "vitest";

import {
  type Snake,
  startSnake,
  stepLife,
  stepSnake,
  turnSnake,
} from "../ledGames";

const first = () => 0;

describe("[UC-37] Life on the LED matrix", () => {
  it("turns a line of three, and keeps its color", () => {
    const cells = new Uint8Array(25);
    cells[11] = cells[12] = cells[13] = 2;
    const next = stepLife(cells, 5, first);
    expect([...next.entries()].filter(([, v]) => v)).toEqual([
      [7, 2],
      [12, 2],
      [17, 2],
    ]);
  });
});

describe("[UC-37] Snake on the LED matrix", () => {
  const game = (change: Partial<Snake> = {}): Snake => ({
    ...startSnake(28, 7, first),
    ...change,
  });

  it("moves, and comes back in at the other edge", () => {
    const snake = stepSnake(
      game({
        body: [
          [27, 3],
          [26, 3],
        ],
      }),
      28,
      7,
      first,
    );
    expect(snake.body).toEqual([
      [0, 3],
      [27, 3],
    ]);
  });

  it("grows and scores when it eats, and gets new food off its body", () => {
    const start = game({ food: { at: [7, 3], voice: 2 } });
    const snake = stepSnake(start, 28, 7, first);
    expect(snake.score).toBe(1);
    expect(snake.body).toHaveLength(start.body.length + 1);
    expect(snake.body).not.toContainEqual(snake.food.at);
  });

  it("ends when it runs into itself, but can follow its own tail", () => {
    const square: [number, number][] = [
      [1, 1],
      [2, 1],
      [2, 2],
      [1, 2],
    ];
    const down = { body: square, direction: [0, 1] as const };
    expect(stepSnake(game(down), 28, 7, first).over).toBe(false);
    const longer = { ...down, body: [...square, [0, 2] as [number, number]] };
    const ended = stepSnake(game(longer), 28, 7, first);
    expect(ended.over).toBe(true);
    expect(stepSnake(ended, 28, 7, first)).toBe(ended);
  });

  it("won't turn back on itself, even with two quick keys", () => {
    const up = turnSnake(game(), [0, -1]);
    expect(up.direction).toEqual([0, -1]);
    expect(turnSnake(up, [-1, 0]).direction).toEqual([0, -1]);
  });
});
