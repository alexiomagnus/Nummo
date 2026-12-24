import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rowOffsets, scrollAreaOf, visibleRange } from '../src/components/windowing.ts';

const keys = (count: number) => Array.from({ length: count }, (_, index) => `row-${index}`);

test('lista a finestra: posizioni dalle altezze misurate, stima per le righe mai disegnate', () => {
  const heights = new Map([['row-1', 100], ['row-3', 10]]);
  const offsets = rowOffsets(keys(5), heights, 50);
  assert.deepEqual([...offsets.starts], [0, 50, 150, 200, 210, 260]);
  assert.equal(offsets.total, 260);
  assert.equal(rowOffsets([], heights, 50).total, 0);
});

test('lista a finestra: righe della fascia visibile più il margine, mai fuori dalla lista', () => {
  const offsets = rowOffsets(keys(1000), new Map(), 50);
  // Rows 20–29 are on screen (1000–1500 px); one screen of margin each side → rows 10–40 (row 40 starts on the edge).
  assert.deepEqual(visibleRange(offsets, 1000, 1000, 1500, 500), { start: 10, end: 41 });
  // Top of the list: from row 0; the end of the list is never passed.
  assert.deepEqual(visibleRange(offsets, 1000, -300, 200, 500), { start: 0, end: 15 });
  assert.deepEqual(visibleRange(offsets, 1000, 49_800, 50_300, 500), { start: 986, end: 1000 });
  // Scrolled past the end (a list that just got shorter): the last rows, never an empty window.
  assert.deepEqual(visibleRange(offsets, 1000, 90_000, 90_500, 0, 5), { start: 999, end: 1000 });
  assert.deepEqual(visibleRange(offsets, 0, 0, 500, 500), { start: 0, end: 0 });
});

test('lista a finestra: almeno `minimum` righe anche senza misure', () => {
  const offsets = rowOffsets(keys(100), new Map(), 1000);
  assert.deepEqual(visibleRange(offsets, 100, 0, 800, 0, 12), { start: 0, end: 12 });
});

test('lista a finestra: 50 000 righe, posizioni in un passaggio e ricerca binaria', () => {
  const many = keys(50_000);
  const heights = new Map(many.filter((_, index) => index % 3 === 0).map((key) => [key, 80]));
  const started = performance.now();
  const offsets = rowOffsets(many, heights, 60);
  const range = visibleRange(offsets, many.length, offsets.total / 2, offsets.total / 2 + 900, 900);
  assert.ok(range.end - range.start < 60, `${range.end - range.start} rows drawn`);
  assert.ok(offsets.starts[range.start]! <= offsets.total / 2 - 900 + 80);
  // Generous bound (a computer does it in a few ms): the work must not grow with what is drawn.
  assert.ok(performance.now() - started < 500);
});

test('lista a finestra: il contenitore della pagina vale anche con lo scorrimento bloccato', () => {
  type Node = { parentElement: Node | null; overflow: string; hasAttribute: (name: string) => boolean };
  const node = (parentElement: Node | null, overflow: string, page = false): Node => ({ parentElement, overflow, hasAttribute: (name) => page && name === 'data-page-scroll' });
  const overflowOf = (value: Node) => value.overflow;
  // Desktop, coming from a page that fits: AppShell keeps the panel's overflow hidden until the taller page is measured.
  const locked = node(node(null, 'hidden'), 'hidden', true);
  assert.equal(scrollAreaOf(node(node(locked, 'visible'), 'visible'), overflowOf), locked);
  // A screen with its own scroll area inside the page wins; without any area the window scrolls.
  const screen = node(locked, 'auto');
  assert.equal(scrollAreaOf(node(node(screen, 'hidden'), 'visible'), overflowOf), screen);
  assert.equal(scrollAreaOf(node(node(null, 'hidden'), 'visible'), overflowOf), null);
});
