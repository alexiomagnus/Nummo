import assert from 'node:assert/strict';
import { test } from 'node:test';
import { axisPosition, barLevels, highestHz, levelDb, lowestHz, strongestHz } from '../src/domain/spectrum.ts';

const binHz = 48_000 / 8192;
const tone = (hz: number) => {
  const bins = new Uint8Array(4096), at = Math.round(hz / binHz);
  bins[at - 1] = 150; bins[at] = 220; bins[at + 1] = 150;
  return bins;
};

test('frequenze: ogni suono cade nella barra della sua posizione, anche tra i bassi', () => {
  assert.deepEqual([lowestHz, highestHz], [20, 20_000]);
  assert.deepEqual([axisPosition(lowestHz), axisPosition(highestHz)], [0, 1]);
  for (const count of [32, 56]) for (const hz of [30, 60, 440, 1000, 9000, 18_000]) {
    const levels = barLevels(tone(hz), binHz, count);
    assert.equal(levels.length, count);
    assert.ok(levels.every((level) => level >= 0 && level <= 1));
    const loudest = levels.indexOf(Math.max(...levels));
    assert.ok(Math.abs(loudest - axisPosition(hz) * count) <= 1.5, `${hz} Hz nella barra ${loudest} di ${count}`);
  }
});

test('frequenze: la più forte, tra due intervalli, e nessuna nel silenzio', () => {
  assert.ok(Math.abs(strongestHz(tone(440), binHz)! - 440) < binHz);
  const between = new Uint8Array(4096);
  between[99] = 100; between[100] = 200; between[101] = 200;
  assert.ok(Math.abs(strongestHz(between, binHz)! - 100.5 * binHz) < 0.01);
  assert.equal(strongestHz(new Uint8Array(4096).fill(40), binHz), null);
  assert.equal(strongestHz(new Uint8Array(0), binHz), null);
  assert.deepEqual(barLevels(new Uint8Array(0), binHz, 2), [0, 0]);
});

test('livello: dB sotto il massimo del microfono', () => {
  assert.equal(levelDb(new Float32Array(1024).fill(1)), 0);
  assert.ok(Math.abs(levelDb(new Float32Array(1024).fill(0.1))! + 20) < 1e-3);
  assert.ok(Math.abs(levelDb(Array.from({ length: 1000 }, (_, i) => Math.sin(i * Math.PI / 50)))! + 3.01) < 0.01);
  assert.equal(levelDb(new Float32Array(1024).fill(1e-7)), -100);
  assert.equal(levelDb(new Float32Array(1024)), null);
  assert.equal(levelDb([]), null);
});
