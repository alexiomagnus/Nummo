import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newSnake, snakePace, step, togglePause, turn, type Snake } from '../src/domain/snake.ts';

// 4×4, head on cell 6 going right, coin in the last cell.
const small = (extra: Partial<Snake> = {}): Snake => ({ cols: 4, rows: 4, status: 'playing', body: [6, 5, 4], left: null, heading: 'right', turns: [], coin: 15, coins: 0, ...extra });

test('snake: parte alla prima mossa, con la moneta fuori dal serpente', () => {
  for (let n = 0; n < 20; n++) {
    const start = newSnake(15, 19, () => n / 20);
    assert.equal(start.status, 'ready');
    assert.ok(start.coin !== null && !start.body.includes(start.coin));
    assert.equal(step(start), start);
    assert.equal(turn(start, 'left').status, 'playing', 'indietro parte senza girare');
    assert.deepEqual(turn(start, 'left').turns, []);
  }
});

test('snake: avanza, cresce con la moneta e la rimette in una casella libera', () => {
  assert.deepEqual([step(small()).body, step(small()).left], [[7, 6, 5], 4]);
  const fed = step(small({ coin: 7 }), () => 0.999);
  assert.deepEqual([fed.body, fed.left, fed.coins, fed.coin], [[7, 6, 5, 4], null, 1, 15]);
});

test('snake: due svolte rapide valgono entrambe, quella opposta no', () => {
  const turned = turn(turn(small(), 'down'), 'left');
  assert.deepEqual(turned.turns, ['down', 'left']);
  assert.equal(turn(turned, 'up'), turned);
  assert.deepEqual(step(step(turned)).body, [9, 10, 6]);
  assert.deepEqual(turn(small(), 'left').turns, []);
});

test('snake: bordi e corpo chiudono la partita, la coda che si sposta no', () => {
  assert.equal(step(small({ body: [7, 6, 5] })).status, 'lost', 'non rientra dalla riga dopo');
  assert.equal(step(small({ body: [2, 6], heading: 'up' })).status, 'lost');
  assert.equal(step(small({ body: [5, 9, 10, 6, 7] })).status, 'lost');
  assert.equal(step(small({ body: [5, 9, 10, 6] })).status, 'playing');
  const lost = small({ status: 'lost' });
  assert.equal(turn(lost, 'up'), lost);
  assert.equal(togglePause(lost), lost);
});

test('snake: pausa e campo pieno', () => {
  const paused = togglePause(small());
  assert.equal(step(paused), paused);
  assert.equal(turn(paused, 'up').status, 'playing');
  const full = step(small({ cols: 2, rows: 2, body: [0, 2, 3], coin: 1 }));
  assert.deepEqual([full.status, full.coin], ['won', null]);
});

test('snake: ogni moneta accelera, sempre meno e con un limite', () => {
  const paces = Array.from({ length: 300 }, (_, coins) => snakePace(coins));
  assert.equal(paces[0], 180);
  assert.ok(paces.slice(1, 100).every((pace, index) => pace < paces[index]!));
  assert.ok(paces.every((pace) => pace >= 75));
  assert.ok(paces[0]! - paces[1]! > paces[20]! - paces[21]!);
});
