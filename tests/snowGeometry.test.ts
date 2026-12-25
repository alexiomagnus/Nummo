import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cornerDrop, settleSnow, snowCells, snowHeight, snowLevel, snowLip, snowPaths, wipeSnow } from '../src/components/snowGeometry.ts';

const points = (path: string) => path.replace(/[MZ]/g, '').split('L').map((pair) => pair.split(' ').map(Number) as [number, number]);
// A closed shape goes along its top and comes back under it, with as many points.
const topOf = (path: string) => points(path).slice(0, points(path).length / 2);

test('neve sul riquadro: niente all’inizio o senza spazio', () => {
  assert.equal(snowPaths(358, 24, () => 0).body, '');
  assert.equal(snowPaths(0, 24, () => 1).body, '');
});

test('neve sul riquadro: altezza, base piatta ed estremità sugli angoli a ogni larghezza', () => {
  for (const width of [288, 358, 700, 1180]) {
    const { body } = snowPaths(width, 24, () => 1);
    const top = topOf(body), all = points(body), base = all.slice(top.length);
    for (const [x, y] of all) assert.ok(Number.isFinite(y) && x >= 0 && x <= width);
    const highest = -Math.min(...top.map(([, y]) => y));
    assert.ok(highest > 9 && highest <= snowHeight, `${width}: ${highest}`);
    for (const [x, y] of base) if (x > 50 && x < width - 50) assert.equal(y, snowLip);
    for (const [x, y] of [top[0]!, top.at(-1)!]) assert.ok(Math.abs(y - cornerDrop(x, width, 24)) < 0.01);
  }
});

test('neve sul riquadro: cresce senza mai calare', () => {
  const middle = (growth: number) => -topOf(snowPaths(358, 24, () => growth).crest)[40]![1];
  assert.ok(middle(0.2) > 0 && middle(0.2) < middle(0.6) && middle(0.6) < middle(1));
});

test('neve sul riquadro: tolta dove passa il puntatore, poi si riforma', () => {
  const growthOf = (ms: number) => Math.min(1, Math.max(0, ms) / 100);
  const crest = (cells: readonly number[]) => snowPaths(358, 24, snowLevel(cells, growthOf)).crest.split('M').filter(Boolean).map((piece) => topOf(piece));
  const cells = Array.from({ length: snowCells(358) }, () => 100);
  const whole = crest(cells);
  assert.equal(whole.length, 1);
  wipeSnow(cells, 358, 100, 140, -20);
  const wiped = crest(cells);
  assert.equal(wiped.length, 2);
  for (const [x] of wiped.flat()) assert.ok(x < 110 || x > 130);
  const height = (list: [number, number][][]) => -Math.min(...list.flat().filter(([x]) => x > 112 && x < 128).map(([, y]) => y));
  const half = crest(cells.map((ms) => Math.min(100, ms + 70)));
  assert.equal(half.length, 1);
  assert.ok(height(half) > 0 && height(half) < height(whole));
  assert.deepEqual(crest(cells.map((ms) => Math.min(100, ms + 120))), whole);
  // The corners go with what is beside them, and nothing is left of a full pass.
  wipeSnow(cells, 358, 20, 340);
  assert.deepEqual(crest(cells), []);
});

test('neve sul riquadro: il tratto tolto si riempie anche dai lati, senza gradini, fino a coprire tutto', () => {
  let cells = Array.from({ length: snowCells(358) }, () => 1000);
  assert.deepEqual(settleSnow(cells, 33, 1000), cells);
  wipeSnow(cells, 358, 100, 140, -60);
  for (let done = 0; done < 1060; done += 33) {
    const before = Math.min(...cells);
    cells = settleSnow(cells, 33, 1000);
    assert.ok(Math.min(...cells) >= Math.min(1000, before + 33) - 1e-6);
    if (done > 300) for (let cell = 1; cell < cells.length; cell += 1) assert.ok(Math.abs(cells[cell]! - cells[cell - 1]!) < 200);
  }
  assert.ok(cells.every((ms) => ms === 1000));
});
