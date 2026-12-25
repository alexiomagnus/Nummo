import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cornerDrop, snowHeight, snowLip, snowPaths } from '../src/components/snowGeometry.ts';

const points = (path: string) => path.replace(/[MZ]/g, '').split('L').map((pair) => pair.split(' ').map(Number) as [number, number]);

test('neve sul riquadro: niente all’inizio o senza spazio', () => {
  assert.equal(snowPaths(358, 24, 0).body, '');
  assert.equal(snowPaths(0, 24, 1).body, '');
});

test('neve sul riquadro: altezza, base piatta ed estremità sugli angoli a ogni larghezza', () => {
  for (const width of [288, 358, 700, 1180]) {
    const { crest, body } = snowPaths(width, 24, 1);
    const top = points(crest), all = points(body), base = all.slice(top.length);
    for (const [x, y] of all) assert.ok(Number.isFinite(y) && x >= 0 && x <= width);
    const highest = -Math.min(...top.map(([, y]) => y));
    assert.ok(highest > 9 && highest <= snowHeight, `${width}: ${highest}`);
    for (const [x, y] of base) if (x > 50 && x < width - 50) assert.equal(y, snowLip);
    for (const [x, y] of [top[0]!, top.at(-1)!]) assert.ok(Math.abs(y - cornerDrop(x, width, 24)) < 0.01);
  }
});

test('neve sul riquadro: cresce senza mai calare', () => {
  const middle = (growth: number) => -points(snowPaths(358, 24, growth).crest)[40]![1];
  assert.ok(middle(0.2) > 0 && middle(0.2) < middle(0.6) && middle(0.6) < middle(1));
});
