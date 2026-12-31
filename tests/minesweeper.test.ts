import assert from 'node:assert/strict';
import { test } from 'node:test';
import { minefieldLevels, minesAround, minesLeft, neighbours, newMinefield, reveal, toggleFlag, type Minefield, type MinefieldLevel } from '../src/domain/minesweeper.ts';

// Deterministic pseudo-random numbers.
const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
// 3×3 with one mine in the top left corner.
const small = (extra: Partial<Minefield> = {}): Minefield => ({ cols: 3, rows: 3, mines: 1, status: 'playing', mined: [true, ...Array(8).fill(false)],
  open: Array(9).fill(false), flags: Array(9).fill(false), exploded: null, ...extra });

test('campo minato: la prima casella apre sempre una zona, con il numero giusto di mine', () => {
  for (const level of Object.keys(minefieldLevels) as MinefieldLevel[]) for (const shape of ['tall', 'wide', 'large'] as const) for (let seed = 1; seed <= 40; seed++) {
    const start = newMinefield(level, shape);
    const first = (seed * 7) % start.open.length;
    const field = reveal(start, first, seeded(seed));
    assert.equal(field.mined.filter(Boolean).length, shape === 'large' ? minefieldLevels[level].large.mines : minefieldLevels[level].mines);
    assert.equal(minesAround(field, first), 0);
    assert.ok([first, ...neighbours(field, first)].every((i) => field.open[i]));
    assert.ok(field.open.every((open, i) => !open || !field.mined[i]));
  }
});

test('campo minato: il campo grande ha le stesse proporzioni a ogni difficoltà e la stessa densità di mine', () => {
  for (const { cols, rows, mines, large } of Object.values(minefieldLevels)) {
    assert.equal(large.cols / large.rows, 1.75);
    assert.ok(Math.abs(large.mines / (large.cols * large.rows) - mines / (cols * rows)) < 0.005);
  }
});

test('campo minato: vicini ai bordi, vittoria con bandierine automatiche e sconfitta', () => {
  assert.deepEqual(neighbours({ cols: 3, rows: 3 }, 0), [1, 3, 4]);
  assert.equal(neighbours({ cols: 3, rows: 3 }, 4).length, 8);
  const won = reveal(small(), 8);
  assert.equal(won.status, 'won');
  assert.equal(minesLeft(won), 0);
  const lost = reveal(small(), 0);
  assert.deepEqual([lost.status, lost.exploded], ['lost', 0]);
  assert.equal(reveal(lost, 5), lost);
  assert.equal(toggleFlag(lost, 5), lost);
});

test('campo minato: una bandierina protegge la casella; un numero completo apre intorno, anche su una mina', () => {
  const flagged = toggleFlag(small(), 0);
  assert.equal(minesLeft(flagged), 0);
  assert.equal(reveal(flagged, 0), flagged);
  assert.equal(minesLeft(toggleFlag(flagged, 0)), 1);
  const number = reveal(flagged, 4);
  assert.equal(number.status, 'playing');
  assert.equal(reveal(number, 4).status, 'won');
  const wrong = reveal(toggleFlag(small(), 1), 4);
  assert.equal(reveal(wrong, 4).status, 'lost');
  assert.equal(reveal(reveal(small(), 4), 4).status, 'playing', 'senza bandierine non apre');
  assert.equal(toggleFlag(number, 4), number);
});
