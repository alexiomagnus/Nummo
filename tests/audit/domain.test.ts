import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportCsv, makeBackup, parseBackup } from '../../src/domain/backup.ts';
import { csvAmountMinor, csvToImport, readCsvTable } from '../../src/domain/csvImport.ts';
import { newDraft, validateDraft } from '../../src/domain/expense.ts';
import { breakdown, expandOccurrences, searchAndSort } from '../../src/domain/history.ts';
import { analyzeReceipt } from '../../src/services/receiptAi.ts';
import { defaultAiSettings, receiptPrompt } from '../../src/domain/receiptAi.ts';
import { expensePolicy, todayInRome } from '../../src/domain/policy.ts';

const empty = { categories: [], funds: [], merchants: [] };
const today = '2026-11-30';
const header = 'Data;Descrizione;Importo\n';

test('audit input: limite in centesimi e righe non importabili', () => {
  const csv = header + [
    '2026-11-01;Massimo;999999999,99',
    '2026-11-01;Fuori limite;1000000000,00',
    '2026-11-01;Negativo;-2,50',
    '2026-11-01;Non numerico;NaN',
    '2026-11-01;Tre decimali;1,234',
    '2026-02-29;Data;1,00',
    '2026-11-01;;1,00',
    '2026-11-01;' + 'È'.repeat(expensePolicy.maxDescriptionLength + 1) + ';1,00',
  ].join('\n');
  const result = csvToImport(csv, empty, today);
  assert.deepEqual(result.data.expenses.map((e) => e.amount_minor), [expensePolicy.maxAmountMinor]);
  assert.deepEqual(result.skipped.map((skip) => skip.line), [3, 4, 5, 6, 7, 8, 9]);
  const draft = { ...newDraft(), description: 'Spesa', date: today };
  assert.equal(validateDraft({ ...draft, amount: '999999999,99' }, [], new Date(today)).ok, true);
  assert.equal(validateDraft({ ...draft, amount: '1000000000,00' }, [], new Date(today)).ok, false);
});

test('audit CSV: campi testuali neutralizzati e ripristinati come testo', () => {
  const categories = [{ id: '22222222-2222-4222-8222-222222222222', label: '+Categoria', icon: null }];
  const funds = [{ id: '33333333-3333-4333-8333-333333333333', name: '-Fondo' }];
  const row = 'Data;Descrizione;Importo;Categoria;Fondo;Esercente\n2026-11-01;"=Test; ""testo""";1,05;+Categoria;-Fondo;@Negozio';
  const original = csvToImport(row, { ...empty, categories, funds }, today).data;
  const csv = exportCsv(original.expenses, categories, today, funds, original.merchants);
  const cells = readCsvTable(csv)[1]!;
  assert.deepEqual([cells[1], cells[2], cells[6], cells[7]], ["'=Test; \"testo\"", "'+Categoria", "'-Fondo", "'@Negozio"]);
  const restored = csvToImport(csv, { categories, funds, merchants: original.merchants! }, today).data;
  assert.deepEqual(restored.expenses, original.expenses);
});

test('audit integrità: cambio anno Roma, ricerca e somma esatta in centesimi', () => {
  assert.equal(todayInRome(new Date('2025-12-31T23:15:00Z')), '2026-01-01');
  const { data } = csvToImport(header + [
    '2025-12-31;Caffè;1,25',
    '2026-01-01;Caffè;0,10',
    '2026-01-01;Caffè;0,20',
  ].join('\n'), empty, today);
  const archive = parseBackup(JSON.parse(makeBackup(data)));
  const items = expandOccurrences(archive.expenses, today);
  assert.equal(items.length, 3);
  assert.equal(searchAndSort(items, 'caffe', 'amount-asc')[0]?.amount_minor, 10);
  assert.equal(breakdown(items, [], 'calendar-year', today).total, 30);
  assert.equal(breakdown(items, [], 'calendar-year', today, -1).total, 125);
});

test('audit integrità: il backup rifiuta una riga monetaria corrotta e un ID duplicato', () => {
  const { data } = csvToImport(header + '2026-11-01;Caffè;1,25', empty, today);
  const raw = JSON.parse(makeBackup(data));
  assert.throws(() => parseBackup({ ...raw, expenses: [{ ...raw.expenses[0], amount_minor: 1.25 }] }));
  assert.throws(() => parseBackup({ ...raw, expenses: [raw.expenses[0], raw.expenses[0]] }));
});

test('audit CSV: rifiuta un importo con raggruppamento incoerente', () => {
  assert.equal(csvAmountMinor('1.2,34'), null);
  assert.equal(csvAmountMinor('1.234.567,89'), 123456789);
  assert.equal(csvAmountMinor('1 234,56 EUR'), 123456);
});

test('audit CSV: rifiuta una cella finale senza chiusura', () => {
  assert.throws(() => csvToImport(header + '2026-11-01;Caffè;"1,25', empty, today), /riga 2/);
  assert.throws(() => readCsvTable('a;b\n1;"2"3'), /riga 2/);
  const multiline = header + '2026-11-01;"Due\nrighe";1,25\n\n2026-11-01;Importo;1.2,34';
  assert.deepEqual(csvToImport(multiline, empty, today).skipped.map((row) => row.line), [5]);
});

test('audit rischio accettato (R3): oltre MAX_SAFE_INTEGER il totale mensile perde centesimi', { todo: 'Il totale usa Number senza controllo sull’intervallo aggregato.' }, () => {
  const { data } = csvToImport(header + '2026-11-01;Massimo;999999999,99', empty, today);
  const [item] = expandOccurrences(data.expenses, today);
  const count = 90_073;
  const total = breakdown(Array(count).fill(item), [], 'month', today);
  assert.equal(BigInt(total.total), BigInt(expensePolicy.maxAmountMinor) * BigInt(count));
});

test('audit privacy: il trasporto fittizio osserva nomi delle categorie nel prompt e chiave solo negli header', async () => {
  const label = 'Categoria sintetica riservata';
  const settings = { ...defaultAiSettings, provider: 'openai' as const, model: 'audit-model' };
  const prompt = receiptPrompt([{ id: 'audit', label, icon: null }], today, 'Italian');
  const key = 'audit-placeholder-only';
  await analyzeReceipt(settings, key, { mime: 'image/jpeg', base64: 'AA==' }, prompt, new AbortController().signal, async (url, request) => {
    assert.equal(new URL(url).hostname, 'api.openai.com');
    assert.ok(!url.includes(key));
    assert.ok(!String(request.body).includes(key));
    assert.ok(String(request.body).includes(label));
    assert.equal(new Headers(request.headers).get('Authorization'), 'Bearer ' + key);
    assert.equal(request.credentials, 'omit');
    assert.equal(request.cache, 'no-store');
    return { status: 200, json: async () => ({ choices: [{ message: { content: '{}' } }] }) };
  });
});
