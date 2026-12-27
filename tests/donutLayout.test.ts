import assert from 'node:assert/strict';
import { test } from 'node:test';
import { donutMaxAmountFont, donutMaxSize, donutMetrics, donutTotalMetrics } from '../src/features/dashboard/donutLayout.ts';

test('ciambella: raggi validi anche con superfici più strette dello spessore originale', () => {
  for (const width of [0, 1, 32, 59, 96, 136, 240, 340, 600]) {
    const metrics = donutMetrics(width, '20,00 €');
    assert.ok(metrics.inner >= 0 && metrics.inner <= metrics.outer);
    assert.ok(metrics.size <= width && metrics.size <= donutMaxSize);
    assert.ok(metrics.centerSide * Math.SQRT2 / 2 <= metrics.inner);
    assert.ok(metrics.amountFontSize <= donutMaxAmountFont);
  }
});

test('ciambella: su desktop cresce oltre 400 con lo spessore in proporzione', () => {
  assert.equal(donutMetrics(400, '').outer - donutMetrics(400, '').inner, 40);
  const large = donutMetrics(500, '');
  assert.equal(large.size, 500);
  assert.equal(large.outer - large.inner, 50);
  assert.equal(donutMetrics(2000, '').size, donutMaxSize);
});

test('ciambella: il totale lungo riduce il font senza allargare il riquadro nel foro', () => {
  const short = donutMetrics(340, '20,00 €');
  const long = donutMetrics(340, '999.999.999,99 €');
  assert.equal(long.centerSide, short.centerSide);
  assert.ok(long.amountFontSize < short.amountFontSize);
  assert.ok(long.amountFontSize * Array.from('999.999.999,99 €').length * 0.7 <= long.centerSide);
});

test('ciambella: misure assenti o invalide non producono geometria SVG negativa o NaN', () => {
  for (const width of [-20, NaN, Infinity]) {
    const metrics = donutMetrics(width, '');
    assert.equal(metrics.size, 0);
    assert.ok(Object.values(metrics).every(Number.isFinite));
  }
});

test('ciambella: il totale del periodo sta su una riga dentro il foro', () => {
  for (const width of [0, 100, 200, 320, 640]) {
    const { inner } = donutMetrics(width, '');
    for (const amount of ['4,00 €', '1529,94 €', '999.999.999,99 €']) {
      const total = donutTotalMetrics(inner, amount);
      const large = donutTotalMetrics(inner, amount, 1.5);
      assert.ok(large.fontSize * 1.5 * Array.from(amount).length * 0.62 <= large.width + 0.01, 'testo di sistema al 150%');
      assert.ok(total.width >= 0 && total.width <= 2 * inner);
      assert.ok(total.fontSize <= donutMaxAmountFont);
      assert.ok(total.fontSize * Array.from(amount).length * 0.62 <= total.width + 1e-9);
    }
  }
});
