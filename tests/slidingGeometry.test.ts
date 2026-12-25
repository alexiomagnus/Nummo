import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scrollBack, slideOffsets } from '../src/components/slidingGeometry.ts';

test('pannello scorrevole: chiuso ciò che segue sta dove starebbe senza pannello, aperto nulla è spostato', () => {
  assert.deepEqual(slideOffsets(0, 200, 30), { below: -200, clip: -200, content: 200, page: 30 });
  for (const value of Object.values(slideOffsets(1, 200, 30))) assert.equal(Math.abs(value), 0);
  // The content stays still while the clip uncovers it, at every point (an interrupted movement included).
  for (const progress of [0, 0.25, 0.7, 1]) { const at = slideOffsets(progress, 173.5, 0); assert.equal(at.clip + at.content, 0); }
});

test('pannello scorrevole: la pagina torna indietro solo se in fondo non resta abbastanza da scorrere', () => {
  assert.equal(scrollBack(0, 800, 800, 200), 0); // a page that fits
  assert.equal(scrollBack(100, 2000, 800, 200), 0);
  assert.equal(scrollBack(1000, 2000, 800, 200), 0); // exactly enough
  assert.equal(scrollBack(1200, 2000, 800, 200), 200); // at the bottom
  assert.equal(scrollBack(50, 900, 800, 200), 50); // it will fit without scrolling
});
