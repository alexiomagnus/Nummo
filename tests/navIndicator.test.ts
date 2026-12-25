import assert from 'node:assert/strict';
import test from 'node:test';
import { indicatorShift, indicatorWidth, isHorizontalDrag, pillGeometry, slotAt } from '../src/components/navIndicator.ts';
import { spatialSpring } from '../src/theme/tokens.ts';

test('pillola: slot uguali con spaziatura e margine, nessuna geometria prima della misura', () => {
  assert.deepEqual(pillGeometry(4 * 2 + 4 * 3 + 4 * 80, 4, 4, 4), { slot: 80, step: 84 });
  assert.equal(pillGeometry(0, 4, 4, 4), null);
  assert.equal(pillGeometry(Number.NaN, 4, 4, 4), null);
  assert.equal(pillGeometry(10, 4, 4, 4), null);
  assert.equal(pillGeometry(300, 0, 4, 4), null);
});

test('pillola: l\'indicatore in percentuale coincide con la geometria misurata', () => {
  for (const count of [3, 4]) for (const width of [240, 331.5, 396]) {
    const [, padding, slots] = /^calc\(\(100% - (\d+)px\) \/ (\d+)\)$/.exec(indicatorWidth(count, 4))!;
    const own = (width - Number(padding)) / Number(slots);
    const { slot, step } = pillGeometry(width, count, 4, 0)!;
    assert.ok(Math.abs(own - slot) < 1e-9);
    for (const position of [0, 0.4, 1, 2.05]) assert.ok(Math.abs(parseFloat(indicatorShift(position)) / 100 * own - position * step) < 1e-9);
  }
  assert.equal(indicatorWidth(0, 4), 'calc((100% - 8px) / 1)');
});

test('pillola: il dito al centro di uno slot lo seleziona, ai bordi resta sul primo/ultimo', () => {
  const width = 4 * 2 + 4 * 3 + 4 * 80; // slots start at 4, 88, 172, 256
  assert.equal(slotAt(4 + 40, width, 4, 4, 4), 0);
  assert.equal(slotAt(88 + 40, width, 4, 4, 4), 1);
  assert.equal(slotAt(256 + 40, width, 4, 4, 4), 3);
  assert.equal(slotAt(-50, width, 4, 4, 4), 0);
  assert.equal(slotAt(width + 50, width, 4, 4, 4), 3);
  assert.equal(Math.round(slotAt(88 + 40 + 41, width, 4, 4, 4)), 1); // just before the midpoint between 1 and 2
  assert.equal(Math.round(slotAt(88 + 40 + 43, width, 4, 4, 4)), 2);
  assert.equal(slotAt(100, 0, 4, 4, 4), 0);
});

test('pillola: solo uno spostamento orizzontale netto diventa trascinamento', () => {
  assert.equal(isHorizontalDrag(4, 0), false);
  assert.equal(isHorizontalDrag(-12, 3), true);
  assert.equal(isHorizontalDrag(10, 14), false);
  assert.equal(isHorizontalDrag(10, 10), false);
});

test('molla spaziale M3 Expressive: rapporto di smorzamento 0,8', () => {
  const ratio = spatialSpring.damping / (2 * Math.sqrt(spatialSpring.stiffness * spatialSpring.mass));
  assert.ok(Math.abs(ratio - 0.8) < 1e-9);
});

test('barra mobile: su iPhone entra nella safe area senza toccare l’indicatore home, altrove resta sopra', async () => {
  const { floatingBarBottomSpace, isIPhone } = await import('../src/components/navIndicator.ts');
  assert.equal(floatingBarBottomSpace(34, 12, true), 22); // Face ID: 24 pt più in basso di prima (46)
  assert.equal(floatingBarBottomSpace(34, 12, false), 46); // Android/desktop invariati
  assert.equal(floatingBarBottomSpace(0, 12, true), 12); // iPhone SE / Safari con barra: nessuna safe area
  assert.equal(floatingBarBottomSpace(20, 12, true), 12); // mai sotto il margine minimo
  const { floatingBarSideSpace, pillInsideCorner } = await import('../src/components/navIndicator.ts');
  assert.equal(floatingBarSideSpace(true, 12, 4), 12);
  assert.equal(floatingBarSideSpace(false, 12, 4), 4); // Android invariato
  // iPhone 16 Pro Max (angolo ≈ 62 pt): a 4 pt dai lati la pillola alta 64 usciva dalla curva, a 12 pt resta dentro.
  assert.equal(pillInsideCorner(4, 12, 64, 62), false);
  for (const bottom of [12, 22]) for (const corner of [55, 62]) assert.equal(pillInsideCorner(12, bottom, 64, corner), true);
  assert.equal(isIPhone('Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'), true);
  assert.equal(isIPhone('Mozilla/5.0 (iPad; CPU OS 26_1 like Mac OS X) AppleWebKit/605.1.15'), false);
  assert.equal(isIPhone('Mozilla/5.0 (Linux; Android 16; Pixel 8) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36'), false);
});
