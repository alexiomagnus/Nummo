import assert from 'node:assert/strict';
import test from 'node:test';
import { dayInMonth, periodSpan, stepPeriod } from '../src/domain/expensePeriod.ts';

const limits = { first: '2025-03', last: '2026-12' };
const today = '2026-12-26';

test('periodo delle spese: settimana da lunedì a domenica, mese e anno solare', () => {
  assert.deepEqual(periodSpan('week', '2026-12-26'), { from: '2026-12-21', to: '2026-12-27' });
  assert.deepEqual(periodSpan('week', '2026-12-27'), { from: '2026-12-21', to: '2026-12-27' });
  assert.deepEqual(periodSpan('week', '2027-01-01'), { from: '2026-12-28', to: '2027-01-03' });
  assert.deepEqual(periodSpan('month', '2028-02-10'), { from: '2028-02-01', to: '2028-02-29' });
  assert.deepEqual(periodSpan('year', '2026-05-09'), { from: '2026-01-01', to: '2026-12-31' });
  assert.equal(dayInMonth('2026-12', today), today);
  assert.equal(dayInMonth('2026-11', today), '2026-11-30');
});

test('periodo delle spese: le frecce si fermano ai mesi con dati e a oggi', () => {
  assert.equal(stepPeriod('week', today, 1, limits, today), null);
  assert.equal(stepPeriod('week', today, -1, limits, today), '2026-12-14');
  assert.equal(stepPeriod('week', '2026-12-14', 1, limits, today), '2026-12-21');
  assert.equal(stepPeriod('week', '2025-03-03', -1, limits, today), '2025-03-01'); // Saturday of the week before
  assert.equal(stepPeriod('week', '2025-03-01', -1, limits, today), null);
  assert.equal(stepPeriod('year', '2026-02-01', -1, limits, today), '2025-03-01');
  assert.equal(stepPeriod('year', '2025-04-01', -1, limits, today), null);
  assert.equal(stepPeriod('year', today, 1, limits, today), null);
  // Expenses dated in a later month stay reachable.
  assert.equal(stepPeriod('week', today, 1, { first: '2025-03', last: '2027-01' }, today), '2026-12-28');
});
