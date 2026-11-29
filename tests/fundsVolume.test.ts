import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseBackup } from '../src/domain/backup.ts';
import { expandOccurrences, forecastOccurrences } from '../src/domain/history.ts';
import { balanceAt, fundEntries, fundMonth, monthOverview } from '../src/domain/funds.ts';
import { expensePolicy } from '../src/domain/policy.ts';

// The funds' figures are grouped and expanded once per archive (funds.ts, 29 November 2026). Each figure must still be the
// one computed from scratch, and a change of funds, expenses or day must never reuse an earlier answer.
// The volume backup of docs/testing (4.6 MB): without it in the checkout the two tests are skipped, saying so.
const file = new URL('../docs/testing/nummo-collaudo-volume-v12.json', import.meta.url);
const skip = existsSync(file) ? false : 'docs/testing/nummo-collaudo-volume-v12.json assente';
const data = skip ? parseBackup({ format: 'nummo-backup', version: 12, expenses: [], categories: [] }) : parseBackup(JSON.parse(readFileSync(file, 'utf8')));
const sum = (items: readonly { amount_minor: number }[]) => items.reduce((total, item) => total + item.amount_minor, 0);

test('fondi su 7.515 spese: saldo, apertura e spese del mese uguali al calcolo da zero', { skip }, () => {
  const sources = { funds: data.funds, movements: data.movements, expenses: data.expenses };
  for (const today of ['2026-11-29', '2025-03-10']) for (const month of ['2025-01', '2026-11', '2027-02']) {
    for (const fund of data.funds) {
      const item = fundMonth(sources, fund.id, month, today)!;
      const before = new Date(Date.parse(`${month}-01T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
      assert.equal(item.opening, sum(fundEntries(sources, fund.id, expensePolicy.minDate, before, today)));
      assert.equal(item.balance, sum(fundEntries(sources, fund.id, expensePolicy.minDate, today, today)));
      assert.equal(item.balance, balanceAt(sources, fund.id, today, today));
      // Spending of the month straight from the fund's own expenses (paid up to today, forecast after it).
      const own = data.expenses.filter((expense) => expense.fund_id === fund.id);
      const paid = expandOccurrences(own, today).filter((o) => o.date.startsWith(month));
      const planned = `${month}-31` > today ? forecastOccurrences(own, today, `${month}-31`).filter((o) => o.date.startsWith(month)) : [];
      assert.equal(item.spent, sum(paid), `${fund.name} ${month} ${today}`);
      assert.equal(item.forecastSpent, sum(planned), `${fund.name} ${month} ${today} (previsione)`);
    }
  }
});

test('fondi: nessuna risposta riusata dopo un cambio di fondi, spese o giorno', { skip }, () => {
  const sources = { funds: data.funds, movements: data.movements, expenses: data.expenses };
  const month = '2026-11';
  const first = monthOverview(sources, month, '2026-11-29');
  assert.deepEqual(monthOverview({ ...sources }, month, '2026-11-29'), first);
  // A fund removed: its expenses count as «Senza fondo» at once.
  const [gone, ...funds] = data.funds;
  const without = monthOverview({ ...sources, funds }, month, '2026-11-29');
  assert.equal(without.funds.length, data.funds.length - 1);
  assert.ok(without.unassigned.count > first.unassigned.count);
  assert.equal(without.spent, first.spent);
  // An expense added to the fund: a new array, new figures.
  const added = { ...data.expenses.find((expense) => expense.fund_id === gone!.id && expense.recurrence === null)!, id: 'aaaaaaaa-0000-4000-8000-000000000001', expense_date: '2026-11-20', amount_minor: 12_345 };
  const more = monthOverview({ ...sources, expenses: [...data.expenses, added] }, month, '2026-11-29');
  assert.equal(more.spent, first.spent + 12_345);
  // Another day: payments after it are no longer paid.
  const earlier = monthOverview(sources, month, '2026-11-10');
  assert.ok(earlier.spent < first.spent);
  assert.deepEqual(monthOverview(sources, month, '2026-11-29'), first);
});
