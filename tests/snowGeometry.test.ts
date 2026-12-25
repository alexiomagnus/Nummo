import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cornerDrop, snowCells, snowGrowth, snowHeight, snowLevel, snowLip, snowPaths, wipedCells } from '../src/components/snowGeometry.ts';
import { breakSnow, moveLump } from '../src/components/snowBurst.ts';

const wipe = (cells: number[], from: number, to: number) => {
  const [first, last] = wipedCells(cells.length, 358, from, to);
  cells.fill(0, first, last + 1);
};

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
  wipe(cells, 100, 140);
  const wiped = crest(cells);
  assert.equal(wiped.length, 2);
  for (const [x] of wiped.flat()) assert.ok(x < 110 || x > 130);
  const height = (list: [number, number][][]) => -Math.min(...list.flat().filter(([x]) => x > 112 && x < 128).map(([, y]) => y));
  const half = crest(cells.map((ms) => Math.min(100, ms + 50)));
  assert.equal(half.length, 1);
  assert.ok(height(half) > 0 && height(half) < height(whole));
  assert.deepEqual(crest(cells.map((ms) => Math.min(100, ms + 100))), whole);
  // The corners go with what is beside them, and nothing is left of a full pass.
  wipe(cells, 20, 340);
  assert.deepEqual(crest(cells), []);
});

test('neve sul riquadro: il tratto tolto ha i lati morbidi', () => {
  const cells = Array.from({ length: snowCells(358) }, () => 100);
  wipe(cells, 100, 140);
  const level = snowLevel(cells, (ms) => ms / 100);
  for (let x = 80; x < 160; x += 1) assert.ok(Math.abs(level(x + 1) - level(x)) < 0.15);
});

test('neve sul riquadro: ricresce subito e poi sempre più piano', () => {
  assert.equal(snowGrowth(-10, 25_000), 0);
  assert.equal(snowGrowth(25_000, 25_000), 1);
  const at = (seconds: number) => snowGrowth(seconds * 1000, 25_000);
  assert.ok(at(3.2) > 0.33 && at(3.2) < 0.43 && at(5) > 0.45 && at(5) < 0.58);
  for (let second = 1; second < 24; second += 1) assert.ok(at(second + 1) - at(second) < at(second) - at(second - 1));
});

test('neve spazzata: i grumi seguono il gesto, saltano e ricadono; dove non c’è neve nessuno', () => {
  const full = Array.from({ length: 40 }, () => 1);
  assert.deepEqual(breakSnow(full.map(() => 0.03), 50, 358, 24, 500, () => 0), []);
  const mean = (sweep: number) => { const lumps = breakSnow(full, 50, 358, 24, sweep, () => 0.3); return lumps.reduce((sum, { vx }) => sum + vx, 0) / lumps.length; };
  assert.ok(mean(600) > mean(0) && mean(0) > mean(-600));
  const [lump] = breakSnow(full, 50, 358, 24, 0, () => 0.3);
  const start = lump!.y;
  let top = start, time = 0;
  while (lump!.y <= start && time < 3) { moveLump(lump!, 1 / 60); top = Math.min(top, lump!.y); time += 1 / 60; }
  assert.ok(start - top > 4 && start - top < 40 && time < 1);
});
