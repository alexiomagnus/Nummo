// Minesweeper, the game behind the easter egg of the Info page (24 December, on request). Pure rules: no clock, no storage.
export type Minefield = Readonly<{
  cols: number; rows: number; mines: number;
  status: 'ready' | 'playing' | 'won' | 'lost';
  // Empty until the first cell is opened: the mines are laid then, away from it.
  mined: readonly boolean[];
  open: readonly boolean[];
  flags: readonly boolean[];
  // The mine that ended the game.
  exploded: number | null;
}>;

export const minefieldLevels = {
  easy: { cols: 8, rows: 10, mines: 10, wide: { cols: 10, rows: 8 }, large: { cols: 14, rows: 8, mines: 14 } },
  medium: { cols: 9, rows: 14, mines: 20, wide: { cols: 14, rows: 9 }, large: { cols: 21, rows: 12, mines: 40 } },
  // Phones: less tall than the 10 × 18 on its side, so that its cells stay large enough for a finger.
  hard: { cols: 12, rows: 15, mines: 35, wide: { cols: 18, rows: 10 }, large: { cols: 28, rows: 16, mines: 87 } },
} as const;
export type MinefieldLevel = keyof typeof minefieldLevels;

// `wide`: as many cells in a lower field, for wide windows. `large`: a bigger field for the desktop, always in the same proportions and
// with as many mines per cell (31 December, on request).
export type MinefieldShape = 'tall' | 'wide' | 'large';
export function newMinefield(level: MinefieldLevel, shape: MinefieldShape = 'tall'): Minefield {
  const base = minefieldLevels[level];
  const { cols, rows, mines } = { ...base, ...(shape === 'tall' ? null : base[shape]) };
  const none = Array<boolean>(cols * rows).fill(false);
  return { cols, rows, mines, status: 'ready', mined: [], open: none, flags: none, exploded: null };
}

export function neighbours({ cols, rows }: Pick<Minefield, 'cols' | 'rows'>, index: number): number[] {
  const x = index % cols, y = Math.floor(index / cols), found: number[] = [];
  for (let j = Math.max(0, y - 1); j <= Math.min(rows - 1, y + 1); j++) {
    for (let i = Math.max(0, x - 1); i <= Math.min(cols - 1, x + 1); i++) if (i !== x || j !== y) found.push(j * cols + i);
  }
  return found;
}
export const minesAround = (field: Minefield, index: number): number => neighbours(field, index).filter((i) => field.mined[i]).length;
export const minesLeft = (field: Minefield): number => field.mines - field.flags.filter(Boolean).length;

// Mines everywhere but on the first cell and around it, so the first move always opens an area. `random`: 0 ≤ n < 1.
function layMines(field: Minefield, first: number, random: () => number): boolean[] {
  const safe = new Set([first, ...neighbours(field, first)]);
  const free = field.open.map((_, i) => i).filter((i) => !safe.has(i));
  const mined = field.open.map(() => false);
  for (let n = 0; n < field.mines; n++) {
    const pick = n + Math.floor(random() * (free.length - n));
    [free[n], free[pick]] = [free[pick]!, free[n]!];
    mined[free[n]!] = true;
  }
  return mined;
}

function openCells(field: Minefield, cells: readonly number[]): Minefield {
  const hit = cells.find((i) => field.mined[i]);
  const open = [...field.open];
  if (hit !== undefined) { open[hit] = true; return { ...field, open, status: 'lost', exploded: hit }; }
  const queue = [...cells];
  while (queue.length) {
    const i = queue.pop()!;
    if (open[i] || field.flags[i]) continue;
    open[i] = true;
    if (minesAround(field, i) === 0) queue.push(...neighbours(field, i));
  }
  const won = open.every((value, i) => value || field.mined[i]);
  return won ? { ...field, open, status: 'won', flags: [...field.mined] } : { ...field, open, status: 'playing' };
}

const over = (field: Minefield) => field.status === 'won' || field.status === 'lost';

// A closed cell opens (a flagged one does not). An open number whose mines are all flagged opens the cells around it.
export function reveal(field: Minefield, index: number, random: () => number = Math.random): Minefield {
  if (over(field) || field.flags[index]) return field;
  if (field.status === 'ready') return openCells({ ...field, mined: layMines(field, index, random) }, [index]);
  if (!field.open[index]) return openCells(field, [index]);
  const around = neighbours(field, index);
  const closed = around.filter((i) => !field.open[i] && !field.flags[i]);
  return closed.length && around.filter((i) => field.flags[i]).length === minesAround(field, index) ? openCells(field, closed) : field;
}

export function toggleFlag(field: Minefield, index: number): Minefield {
  if (over(field) || field.open[index]) return field;
  return { ...field, flags: field.flags.map((value, i) => (i === index ? !value : value)) };
}
