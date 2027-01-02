import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ringPath } from '../src/features/shared/ringPath.ts';

const corners = (path: string) => {
  const n = path.match(/-?\d+(\.\d+)?/g)!.map(Number);
  // M x y, A rx ry rot large sweep x y, L x y, A rx ry rot large sweep x y
  return { outStart: n.slice(0, 2), outLarge: n[5], outEnd: n.slice(7, 9), inEnd: n.slice(9, 11), inStart: n.slice(16, 18) };
};

test('the space between two halves has parallel sides, the same at the top and at the bottom', () => {
  const right = corners(ringPath(118, 116, 86, 0, 0.5, 4)), left = corners(ringPath(118, 116, 86, 0.5, 0.5, 4));
  for (const point of [right.outStart, right.inStart, right.outEnd, right.inEnd]) assert.equal(point[0], 120);
  for (const point of [left.outStart, left.inStart, left.outEnd, left.inEnd]) assert.equal(point[0], 116);
  assert.ok(right.outStart[1]! < 118 && right.outEnd[1]! > 118);
});

test('a thin part stays visible, a large one takes the long way, a whole ring has no joint', () => {
  const thin = corners(ringPath(118, 116, 86, 0, 0.002, 4));
  assert.ok(Math.hypot(thin.outEnd[0]! - thin.outStart[0]!, thin.outEnd[1]! - thin.outStart[1]!) > 0.9);
  assert.ok(thin.outEnd[0]! > thin.outStart[0]!);
  assert.equal(corners(ringPath(118, 116, 86, 0, 0.75, 4)).outLarge, 1);
  assert.equal(ringPath(118, 116, 86, 0, 1, 4).match(/Z/g)!.length, 2);
});
