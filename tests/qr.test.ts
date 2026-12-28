import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { qrCode } from '../src/domain/qr.ts';

const digest = (grid: boolean[][] | null) => createHash('sha256').update(grid!.map((row) => row.map(Number).join('')).join('\n')).digest('hex').slice(0, 16);

// Matrices drawn by `qrencode -8 -l L` 4.x for the same texts, with the mask it chose.
test('QR: same modules as qrencode, from one block to many', () => {
  for (const [length, mask, size, expected] of [
    [5, 0, 21, '26ece7ba1852c28b'],
    [60, 4, 33, '469e128900145994'],
    [155, 2, 49, '1e6b123f2968c280'],
    [230, 2, 53, 'b7b271a3891c9b1a'],
    [271, 1, 57, '8afed48b13f414c1'],
    [450, 2, 73, '6bba5711bc4ec8e9'],
    [858, 2, 97, 'a7d2928b71e436a2'],
  ] as const) {
    const text = Array.from({ length }, (_, i) => 'abcdefghij~:/#=-_KXz'[(i * 7 + (i >> 3)) % 20]).join('');
    const grid = qrCode(text, mask);
    assert.equal(grid?.length, size);
    assert.equal(digest(grid), expected, String(length));
    assert.equal(qrCode(text)?.length, size);
  }
});

test('QR: a text over the limit has no code', () => {
  assert.ok(qrCode('x'.repeat(858)));
  assert.equal(qrCode('x'.repeat(859)), null);
});
