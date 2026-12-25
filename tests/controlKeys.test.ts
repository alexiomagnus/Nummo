import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextRadio, radioTabIndex } from '../src/components/controlKeys.ts';

test('radio: le frecce girano nel gruppo, gli altri tasti no', () => {
  assert.deepEqual(['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].map((key) => nextRadio(key, 0, 3)), [1, 1, 2, 2]);
  assert.equal(nextRadio('ArrowRight', 2, 3), 0);
  assert.equal(nextRadio('Tab', 0, 3), null);
  assert.equal(nextRadio('ArrowRight', 0, 1), null);
  assert.equal(nextRadio('ArrowRight', -1, 3), null);
});

test('radio: una sola fermata di Tab, anche senza scelta', () => {
  assert.deepEqual([0, 1, 2].map((i) => radioTabIndex(i === 1, true, i)), [-1, 0, -1]);
  assert.deepEqual([0, 1, 2].map((i) => radioTabIndex(false, false, i)), [0, -1, -1]);
});
