import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backgroundPace } from '../src/theme/background.ts';

test('sfondo animato: pieno durante l’uso, poi rallenta e si ferma, se richiesto', () => {
  assert.equal(backgroundPace(0, true), 1);
  assert.equal(backgroundPace(-5, true), 1);
  assert.equal(backgroundPace(15_000, true), 1);
  assert.equal(backgroundPace(16_000, true), 0.5);
  assert.equal(backgroundPace(17_000, true), 0);
  assert.equal(backgroundPace(3_600_000, true), 0);
});

test('sfondo animato: senza la scelta non si ferma mai', () => {
  for (const idle of [0, 15_000, 17_000, 3_600_000]) assert.equal(backgroundPace(idle, false), 1);
});
