import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expandOccurrences } from '../src/domain/history.ts';
import { parseExpenseRequest } from '../src/domain/contract.ts';
import { dataOf } from '../src/domain/expense.ts';
import { applyReactivation, reactivationMinDate } from '../src/domain/reactivation.ts';
import { parseCalendarChanges } from '../src/domain/recurrence.ts';
import { parseStatusChanges } from '../src/domain/subscription.ts';
import type { ExpenseEntry } from '../src/domain/history.ts';

const series = (extra: Partial<ExpenseEntry> = {}): ExpenseEntry => ({
  id: 's', amount_minor: 1000, description: 'Streaming', category_id: null, expense_date: '2026-01-05', recurrence: 'monthly',
  created_at: '2026-01-05T08:00:00.000Z', status_changes: [{ date: '2026-03-10', status: 'cancelled' }], ...extra,
} as ExpenseEntry);
const dates = (entry: ExpenseEntry, until: string) => expandOccurrences([entry], until).map((item) => item.date).sort();

test('riattivazione con nuovo giorno: il giorno scelto è il primo pagamento, poi stessa frequenza', () => {
  const entry = series();
  const result = applyReactivation(entry, '2026-05-18', true);
  assert.ok(result.ok);
  assert.equal(result.schema_version, 3);
  const after = { ...entry, status_changes: result.status_changes, calendar_changes: result.calendar_changes };
  // Jan, Feb, Mar (before the cancellation), nothing in April and on 5 May (cancelled), then 18 May, 18 June, 18 July.
  assert.deepEqual(dates(after, '2026-07-31'), ['2026-01-05', '2026-02-05', '2026-03-05', '2026-05-18', '2026-06-18', '2026-07-18']);
  // What is stored must be accepted by the readers (the Rules check the same shapes).
  assert.deepEqual(parseCalendarChanges(result.calendar_changes, '2026-01-05', 'monthly'), result.calendar_changes);
  assert.deepEqual(parseStatusChanges(result.status_changes), result.status_changes);
  assert.deepEqual(dates(after, '2026-05-17'), ['2026-01-05', '2026-02-05', '2026-03-05']);
});

test('riattivazione "come prima": stesso calendario, pagamenti dal giorno dopo', () => {
  const entry = series();
  const result = applyReactivation(entry, '2026-05-18', false);
  assert.ok(result.ok);
  assert.equal(result.schema_version, undefined);
  assert.equal('calendar_changes' in result, false);
  assert.deepEqual(dates({ ...entry, status_changes: result.status_changes }, '2026-07-31'), ['2026-01-05', '2026-02-05', '2026-03-05', '2026-06-05', '2026-07-05']);
});

test('riattivazione: giorno già sul calendario = nessun cambio di calendario; limiti di data', () => {
  const entry = series();
  const same = applyReactivation(entry, '2026-05-05', true);
  assert.ok(same.ok);
  assert.equal('calendar_changes' in same, false);
  assert.equal(reactivationMinDate(entry, true), '2026-03-11');
  assert.equal(reactivationMinDate(entry, false), '2026-03-10');
  assert.deepEqual(applyReactivation(entry, '2026-03-10', true), { ok: false, error: 'before-last' });
  // Right the day after the cancellation: nothing was skipped in between.
  const next = applyReactivation(entry, '2026-03-11', true);
  assert.ok(next.ok);
  assert.deepEqual(dates({ ...entry, status_changes: next.status_changes, calendar_changes: next.calendar_changes }, '2026-05-31'), ['2026-01-05', '2026-02-05', '2026-03-05', '2026-03-11', '2026-04-11', '2026-05-11']);
});

test('riattivazione ripetuta: ogni ripresa si somma ai cambi di calendario senza perdere i pagamenti', () => {
  let entry = series();
  const first = applyReactivation(entry, '2026-05-18', true);
  assert.ok(first.ok);
  entry = { ...entry, status_changes: [...first.status_changes, { date: '2026-07-20', status: 'cancelled' }], calendar_changes: first.calendar_changes };
  const second = applyReactivation(entry, '2026-10-02', true);
  assert.ok(second.ok);
  const after = { ...entry, status_changes: second.status_changes, calendar_changes: second.calendar_changes };
  assert.deepEqual(dates(after, '2026-11-30'), ['2026-01-05', '2026-02-05', '2026-03-05', '2026-05-18', '2026-06-18', '2026-07-18', '2026-10-02', '2026-11-02']);
});

test('riattivazione: il record risultante è accettato dal controllo prima del salvataggio, con o senza nuovo calendario', () => {
  const base = { ...series(), currency: 'EUR' as const, price_changes: [], status_changes: [{ date: '2026-03-10', status: 'cancelled' as const }], fund_id: null, list_id: null, list_items: [],
    source: 'web_app' as const, schema_version: 1 as const };
  const trial = { ...base, schema_version: 2 as const, first_payment_date: '2026-02-05' };
  for (const record of [base, trial]) {
    // "Come prima" (also on the very day of the cancellation), a day already on the calendar, a new day.
    for (const [date, restart] of [['2026-05-18', false], ['2026-03-10', false], ['2026-05-05', true], ['2026-05-18', true]] as const) {
      const result = applyReactivation(record, date, restart);
      assert.ok(result.ok);
      const { ok: _, ...changes } = result;
      const request = { ...dataOf(record), ...changes, expense_id: '11111111-1111-4111-8111-111111111111' };
      assert.ok(parseExpenseRequest(request, new Date('2026-12-25T12:00:00Z')), `schema ${record.schema_version}, ${date}, ${restart}`);
    }
  }
});
