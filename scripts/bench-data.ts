// Timing of the data work behind the pages, on the synthetic volumes of generate-volume.ts (no browser, no storage).
// node --experimental-strip-types scripts/bench-data.ts [--sizes 100,1000,…] [--runs 7]
// Median of `runs` (after one warm-up) in ms. These are Node figures on the computer: the phone is several times slower.
import { categoryUsage } from '../src/domain/category.ts';
import { breakdown, expandOccurrences, searchAndSort, subscriptionSummaries, filterByFund } from '../src/domain/history.ts';
import { monthOverview, monthOf } from '../src/domain/funds.ts';
import { rankMerchants } from '../src/domain/merchant.ts';
import { monthRenewals } from '../src/domain/monthSpending.ts';
import { makeBackup, parseBackup, planImport } from '../src/domain/backup.ts';
import { categoryPresentation } from '../src/features/dashboard/categoryPresentation.ts';
import { dashboardInsights } from '../src/features/dashboard/insights.ts';
import { expenseMonths } from '../src/features/history/expenseMonths.ts';
import { defaultSizes, volumeData } from './generate-volume.ts';

const option = (name: string) => { const index = process.argv.indexOf(`--${name}`); return index < 0 ? undefined : process.argv[index + 1]; };
const sizes = option('sizes')?.split(',').map(Number) ?? [100, 1000, 5000, 7515, 10000, 25000, 50000];
const runs = Number(option('runs') ?? 7);
const today = '2026-11-29';

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
function time<T>(work: () => T): number {
  work();
  const values: number[] = [];
  for (let run = 0; run < runs; run++) { const start = performance.now(); work(); values.push(performance.now() - start); }
  return Math.round(median(values) * 100) / 100;
}

const rows: Record<string, number | string>[] = [];
for (const size of sizes) {
  const data = volumeData(size);
  const text = makeBackup(data);
  const occurrences = expandOccurrences(data.expenses, today);
  const oneOff = occurrences.filter((item) => item.recurrence === null);
  const source = breakdown(occurrences, data.categories, 'calendar-year', today);
  const { others } = categoryPresentation(source);
  const insights = dashboardInsights(source, occurrences, data.categories, today);
  const otherKeys = new Set(others.map((item) => item.key));
  const detail = insights.current.filter((item) => otherKeys.has(insights.keyOf(item)));
  rows.push({
    size, occurrences: occurrences.length, others: detail.length,
    expand: time(() => expandOccurrences(data.expenses, today)),
    subscriptions: time(() => subscriptionSummaries(data.expenses, today)),
    merchants: time(() => rankMerchants(data.merchants ?? [], data.expenses, today)),
    // A new expense array (as after every write): no grouping or expansion kept from a previous call.
    funds: time(() => monthOverview({ funds: data.funds, movements: data.movements, expenses: [...data.expenses] }, monthOf(today), today)),
    fundsSame: time(() => monthOverview({ funds: data.funds, movements: data.movements, expenses: data.expenses }, monthOf(today), today)),
    usage: time(() => categoryUsage(data.expenses)),
    renewals: time(() => monthRenewals(data.expenses, monthOf(today), today)),
    oneOff: time(() => filterByFund(occurrences.filter((item) => item.recurrence === null), 'all', new Set())),
    listMonth: time(() => searchAndSort(oneOff.filter((item) => item.date.slice(0, 7) === '2026-11'), '', 'date-desc')),
    listSearch: time(() => searchAndSort(oneOff, 'spesa', 'date-desc')),
    listMonths: time(() => expenseMonths(oneOff)),
    breakdownYear: time(() => breakdown(occurrences, data.categories, 'calendar-year', today)),
    breakdownMonth: time(() => breakdown(occurrences, data.categories, 'month', today)),
    insights: time(() => dashboardInsights(source, occurrences, data.categories, today)),
    detailSort: time(() => [...detail].sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key))
      .map((item) => data.categories.find((category) => category.id === item.category_id))),
    backupParse: time(() => parseBackup(JSON.parse(text))),
    backupMake: time(() => makeBackup(data)),
    importPlan: time(() => planImport(data, data, 'merge')),
  });
}
console.table(rows);
export { defaultSizes };
