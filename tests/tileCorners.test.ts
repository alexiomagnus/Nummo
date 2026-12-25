import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tileCorners } from '../src/theme/tileCorners.ts';

// Large corners as a string: a = top left, b = top right, c = bottom left, d = bottom right.
const large = (index: number, count: number, columns: number) => {
  const c = tileCorners(index, count, columns);
  return (c.borderTopLeftRadius === 24 ? 'a' : '') + (c.borderTopRightRadius === 24 ? 'b' : '')
    + (c.borderBottomLeftRadius === 24 ? 'c' : '') + (c.borderBottomRightRadius === 24 ? 'd' : '');
};
const all = (count: number, columns: number) => Array.from({ length: count }, (_, i) => large(i, count, columns));

test('tessere unite: angoli grandi solo ai bordi della griglia', () => {
  assert.deepEqual(all(1, 2), ['abcd']);
  assert.deepEqual(all(2, 2), ['ac', 'bd']);
  assert.deepEqual(all(4, 2), ['a', 'b', 'c', 'd']);
  assert.deepEqual(all(6, 2), ['a', 'b', '', '', 'c', 'd']);
});

test('tessere unite: ultima riga incompleta', () => {
  assert.deepEqual(all(3, 2), ['a', 'bd', 'cd']);
  assert.deepEqual(all(4, 3), ['a', '', 'bd', 'cd']);
});
