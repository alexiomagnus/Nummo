import assert from 'node:assert/strict';
import test from 'node:test';
import { iconCells, iconCellsMinHeight, largestIconCell } from '../src/features/categories/iconCells.ts';

const used = (count: number, width: number, { size, gap }: { size: number; gap: number }) =>
  Math.ceil(count / Math.floor((width + gap) / (size + gap))) * (size + gap) - gap;

test('icons keep their full size where there is room', () => {
  assert.deepEqual(iconCells(40, 342, 500), largestIconCell);
});

test('icons shrink to stay inside a short room', () => {
  for (const [width, height] of [[272, 270], [342, 300], [796, 120]] as const) {
    const cell = iconCells(40, width, height);
    assert.ok(cell.size < largestIconCell.size && cell.size >= 32);
    assert.ok(used(40, width, cell) <= height, `${width}x${height}`);
  }
});

test('with too little room the smallest icons ask for the height they need', () => {
  const cell = iconCells(40, 272, 50);
  assert.equal(cell.size, 32);
  assert.equal(iconCellsMinHeight(40, 272), used(40, 272, cell));
});
