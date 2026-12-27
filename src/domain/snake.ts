// Snake, one of the games behind the easter egg of the Info page (27 December, on request). Pure rules: no clock, no storage.
export type Heading = 'up' | 'down' | 'left' | 'right';
export type Snake = Readonly<{
  cols: number; rows: number;
  status: 'ready' | 'playing' | 'paused' | 'won' | 'lost';
  // Cell indexes, head first.
  body: readonly number[];
  // The cell the tail left at the last step, for the movement between two steps; null when the snake grew.
  left: number | null;
  heading: Heading;
  // Turns not yet made, one per step: two quick ones are both kept.
  turns: readonly Heading[];
  // null only on a full board.
  coin: number | null;
  coins: number;
}>;

// Milliseconds between two steps: every coin makes the snake a little faster, less and less, never under `fastest` (27 December, on
// request, in place of three speeds to choose from).
const slowest = 180, fastest = 75;
export const snakePace = (coins: number): number => fastest + (slowest - fastest) * 0.95 ** coins;

const maxTurns = 2;
const startLength = 3;
const opposite: Record<Heading, Heading> = { up: 'down', down: 'up', left: 'right', right: 'left' };

// `random`: 0 ≤ n < 1.
function placeCoin(cells: number, body: readonly number[], random: () => number): number | null {
  const taken = new Set(body);
  const free = Array.from({ length: cells }, (_, i) => i).filter((i) => !taken.has(i));
  return free[Math.floor(random() * free.length)] ?? null;
}

export function newSnake(cols: number, rows: number, random: () => number = Math.random): Snake {
  const head = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
  const body = Array.from({ length: startLength }, (_, i) => head - i);
  return { cols, rows, status: 'ready', body, left: null, heading: 'right', turns: [], coin: placeCoin(cols * rows, body, random), coins: 0 };
}

// The first turn starts the game, or resumes it. Going back on itself is ignored.
export function turn(snake: Snake, to: Heading): Snake {
  if (snake.status === 'won' || snake.status === 'lost') return snake;
  const started = snake.status === 'playing' ? snake : { ...snake, status: 'playing' as const };
  const last = snake.turns.at(-1) ?? snake.heading;
  return to === last || to === opposite[last] || snake.turns.length >= maxTurns ? started : { ...started, turns: [...snake.turns, to] };
}

export function togglePause(snake: Snake): Snake {
  if (snake.status === 'playing') return { ...snake, status: 'paused' };
  return snake.status === 'paused' || snake.status === 'ready' ? { ...snake, status: 'playing' } : snake;
}

export function step(snake: Snake, random: () => number = Math.random): Snake {
  if (snake.status !== 'playing') return snake;
  const { cols, rows, body } = snake;
  const heading = snake.turns[0] ?? snake.heading;
  const turns = snake.turns.slice(1);
  const x = body[0]! % cols + (heading === 'right' ? 1 : heading === 'left' ? -1 : 0);
  const y = Math.floor(body[0]! / cols) + (heading === 'down' ? 1 : heading === 'up' ? -1 : 0);
  const head = y * cols + x;
  const eats = head === snake.coin;
  // The tail leaves its cell in the same step, unless the snake grows.
  const kept = eats ? body : body.slice(0, -1);
  if (x < 0 || y < 0 || x >= cols || y >= rows || kept.includes(head)) return { ...snake, heading, turns, status: 'lost' };
  const next = [head, ...kept];
  if (!eats) return { ...snake, heading, turns, body: next, left: body.at(-1)! };
  const coin = placeCoin(cols * rows, next, random);
  return { ...snake, heading, turns, body: next, left: null, coin, coins: snake.coins + 1, status: coin === null ? 'won' : 'playing' };
}
