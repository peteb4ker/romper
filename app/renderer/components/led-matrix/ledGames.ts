/** The matrix's two games. Cells and food hold a voice number, 1 to 4. */

export type Direction = readonly [number, number];

export interface Snake {
  /** Head first, as [column, row] */
  body: [number, number][];
  direction: Direction;
  food: { at: [number, number]; voice: number };
  /** The last direction it moved, so two quick keys can't turn it back */
  moved: Direction;
  over: boolean;
  score: number;
}
type Random = () => number;

const START_LENGTH = 4;

export function startSnake(
  cols: number,
  rows: number,
  random: Random = Math.random,
): Snake {
  const row = Math.floor(rows / 2);
  const body = Array.from(
    { length: START_LENGTH },
    (_, i): [number, number] => [START_LENGTH + 2 - i, row],
  );
  return {
    body,
    direction: [1, 0],
    food: placeFood(body, cols, rows, random),
    moved: [1, 0],
    over: false,
    score: 0,
  };
}

/** The next generation of Conway's Life on a grid whose edges meet. A cell
 * is born in the color of one of its parents. */
export function stepLife(
  cells: Uint8Array,
  cols: number,
  random: Random = Math.random,
): Uint8Array {
  const rows = cells.length / cols;
  return cells.map((cell, i) => {
    const parents: number[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const x = ((i % cols) + dx + cols) % cols;
        const y = (Math.floor(i / cols) + dy + rows) % rows;
        const neighbor = cells[y * cols + x];
        if (neighbor) parents.push(neighbor);
      }
    }
    if (cell) return parents.length === 2 || parents.length === 3 ? cell : 0;
    return parents.length === 3 ? parents[Math.floor(random() * 3)] : 0;
  });
}

/** Move the snake one LED. It passes through the edges, and ends by running
 * into itself. */
export function stepSnake(
  snake: Snake,
  cols: number,
  rows: number,
  random: Random = Math.random,
): Snake {
  if (snake.over) return snake;
  const { body, direction, food } = snake;
  const head: [number, number] = [
    (body[0][0] + direction[0] + cols) % cols,
    (body[0][1] + direction[1] + rows) % rows,
  ];
  const ate = isAt(food.at, head);
  // The tail moves out of the way, unless the snake grows
  const rest = ate ? body : body.slice(0, -1);
  if (rest.some((cell) => isAt(cell, head))) return { ...snake, over: true };
  const grown = [head, ...rest];
  return {
    ...snake,
    body: grown,
    food: ate ? placeFood(grown, cols, rows, random) : food,
    moved: direction,
    score: snake.score + (ate ? 1 : 0),
  };
}

/** Turn, unless that's straight back into its own neck */
export function turnSnake(snake: Snake, direction: Direction): Snake {
  const { moved } = snake;
  if (direction[0] === -moved[0] && direction[1] === -moved[1]) return snake;
  return { ...snake, direction };
}

function isAt(a: readonly number[], b: readonly number[]): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

function placeFood(
  body: [number, number][],
  cols: number,
  rows: number,
  random: Random,
): Snake["food"] {
  const free: [number, number][] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!body.some((cell) => isAt(cell, [x, y]))) free.push([x, y]);
    }
  }
  return {
    at: free[Math.floor(random() * free.length)] ?? body[0],
    voice: 1 + Math.floor(random() * 4),
  };
}
