import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backgroundPace } from '../src/theme/background.ts';

test('sfondo animato: pieno durante l’uso, poi rallenta e si ferma', () => {
  assert.equal(backgroundPace(0), 1);
  assert.equal(backgroundPace(-5), 1);
  assert.equal(backgroundPace(15_000), 1);
  assert.equal(backgroundPace(16_000), 0.5);
  assert.equal(backgroundPace(17_000), 0);
  assert.equal(backgroundPace(3_600_000), 0);
});
