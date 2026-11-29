// Synthetic volume backups for the performance checks (docs/avvio-prestazioni.md, «Volumi»). Fictional data only:
// categories, funds, merchants, lists and receipts come from docs/testing/nummo-collaudo-volume-v12.json; one-off
// expenses are cloned from its own, with new stable IDs and dates spread back from `today` (about 10 per day), so
// every size has a realistic month density. The recurring series are kept as they are.
// node --experimental-strip-types scripts/generate-volume.ts OUTPUT_DIR [--sizes 100,1000,5000,10000,25000,50000]
// Never import these files into an archive with data to keep.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeBackup, parseBackup, type ImportData } from '../src/domain/backup.ts';

const source = new URL('../docs/testing/nummo-collaudo-volume-v12.json', import.meta.url);
export const defaultSizes = [100, 1000, 5000, 10000, 25000, 50000] as const;

const pad = (value: number, size: number) => String(value).padStart(size, '0');
const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

// `size` = total expense records (series included). The first records are the original ones, so 7515 is the file itself.
export function volumeData(size: number, base: ImportData = parseBackup(JSON.parse(readFileSync(source, 'utf8'))), today = '2026-11-29'): ImportData {
  const series = base.expenses.filter((expense) => expense.recurrence !== null);
  const oneOff = base.expenses.filter((expense) => expense.recurrence === null);
  const wanted = Math.max(0, size - series.length);
  // Receipts and list purchases point at one expense each: clones never copy them (their originals stay when kept).
  const kept = oneOff.slice(0, wanted);
  const keptIds = new Set(kept.map((expense) => expense.id));
  const clones = Array.from({ length: Math.max(0, wanted - kept.length) }, (_, index) => {
    const model = oneOff[index % oneOff.length]!;
    const date = addDays(today, -Math.floor((kept.length + index) / 10));
    return { ...model, id: `5e7a0000-0000-4000-8000-${pad(index, 12)}`, expense_date: date, created_at: `${date}T12:00:00.000Z`,
      list_id: null, list_items: [] };
  });
  return {
    ...base,
    expenses: [...series, ...kept, ...clones],
    receipts: (base.receipts ?? []).filter((receipt) => keptIds.has(receipt.id)),
    lists: base.lists.map((list) => list.expense_id && !keptIds.has(list.expense_id) ? { ...list, expense_id: null } : list),
  };
}

export function volumeBackup(size: number): string {
  const data = volumeData(size);
  return makeBackup(data, new Date('2026-11-29T12:00:00Z'));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv[2];
  if (!out) throw new Error('Pass an output directory (outside the repository, e.g. the scratchpad)');
  const index = process.argv.indexOf('--sizes');
  const sizes = index < 0 ? defaultSizes : process.argv[index + 1]!.split(',').map(Number);
  mkdirSync(out, { recursive: true });
  for (const size of sizes) {
    const file = join(out, `nummo-volume-${size}.json`);
    writeFileSync(file, volumeBackup(size) + '\n');
    console.log(file);
  }
}
