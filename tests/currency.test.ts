import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { exportCsv, makeBackup, parseBackup, planImport } from '../src/domain/backup.ts';
import { csvAmountMinor } from '../src/domain/csvImport.ts';
import { currencies, currencyDecimals, currencySign, hasAmounts, parseCurrencySetting, suggestedCurrency } from '../src/domain/currency.ts';
import { newDraft, validateDraft } from '../src/domain/expense.ts';
import { normalizeAmount } from '../src/domain/prefillLink.ts';
import { amountText, parseAiReceipt } from '../src/domain/receipt.ts';
import { equalShares, isEqualSplit } from '../src/domain/sharedExpense.ts';
import { currencyName, currencyUnit, formatCurrency, formatRate, sameSign } from '../src/i18n/translate.ts';

const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');
const none = { expenses: [], categories: [], funds: [], movements: [], lists: [] };
const record = { id: '11111111-1111-4111-8111-111111111111', amount_minor: 1250, currency: 'CHF' as const, description: 'Caffè', category_id: null, expense_date: '2026-01-31', recurrence: null,
  price_changes: [], status_changes: [], fund_id: null, list_id: null, list_items: [], source: 'web_app' as const, schema_version: 1 as const, created_at: '2026-01-31T12:00:00.000Z' };

test('valute: proposta dalla regione del dispositivo, euro se non si capisce', () => {
  assert.equal(suggestedCurrency(['it-CH', 'it']), 'CHF');
  assert.equal(suggestedCurrency(['en-US']), 'USD');
  assert.equal(suggestedCurrency(['ja-JP']), 'JPY');
  assert.equal(suggestedCurrency(['it-IT']), 'EUR');
  assert.equal(suggestedCurrency(['bg-BG']), 'EUR'); // in the euro since 1 January 2026
  assert.equal(suggestedCurrency([]), 'EUR');
  assert.equal(new Set(currencies).size, currencies.length);
  assert.throws(() => parseCurrencySetting({ currency: 'XXX' }), /aggiorna Nummo/);
});

test('valute: ogni codice ha nome, simbolo e formato in entrambe le lingue, con i decimali della tabella', () => {
  for (const code of currencies) for (const language of ['it', 'en'] as const) {
    assert.notEqual(currencyName(code, language), code);
    assert.ok(currencyUnit(code, language).length > 0);
    assert.equal(/[.,]\d{2}(?!\d)/.test(formatCurrency(100, language, code)), currencyDecimals(code) === 2, `${code} ${language}`);
  }
  assert.equal(plain(formatCurrency(123456, 'it')), plain(formatCurrency(123456, 'it', 'EUR')));
  assert.equal(plain(formatCurrency(50000, 'en', 'JPY')), '¥500');
});

test('valute: simboli leggibili accanto alle cifre e cambi scritti come gli importi intorno', () => {
  for (const code of currencies) for (const language of ['it', 'en'] as const) {
    assert.doesNotMatch(currencyUnit(code, language), /[\u0590-\u08ff\u20c0-\u20cf]/, `${code} ${language}`);
    assert.ok(plain(formatCurrency(100, language, code)).includes(plain(currencyUnit(code, language))), `${code} ${language}`);
  }
  // The Arabic sign turned "10 ؋ = 0,13916 €" round.
  assert.equal(plain(formatCurrency(1250, 'it', 'AFN')), '12,50 AFN');
  assert.equal(plain(`${formatRate(10, 'it', 'AFN')} = ${formatRate(0.13916, 'it', 'EUR')}`), '10 AFN = 0,13916 €');
  assert.equal(plain(formatRate(1.1955, 'en', 'EUR')), '€1.1955');
  assert.equal(plain(formatRate(100, 'it', 'JPY')), '100 ¥');
  assert.equal(plain(formatRate(0.65, 'it', 'USD', true)), '0,65 USD');
  assert.equal(plain(formatRate(1234567.8, 'it', 'IRR')), '1.234.568 IRR');
  assert.equal(sameSign('AUD', 'USD', 'it'), true);
  assert.equal(sameSign('AFN', 'EUR', 'it'), false);
});

test('valuta senza decimali: importo intero, testo del campo e parti uguali in unità intere', () => {
  const draft = { ...newDraft(), expense_date: '2026-01-31', description: 'Ramen', amount: '500' };
  const now = new Date('2026-02-01T12:00:00Z');
  const whole = validateDraft(draft, [], now, [], [], 'JPY');
  assert.deepEqual(whole.ok && [whole.data.amount_minor, whole.data.currency], [50000, 'JPY']);
  const refused = validateDraft({ ...draft, amount: '500,50' }, [], now, [], [], 'JPY');
  assert.ok(!refused.ok && refused.errors.amount);
  const euros = validateDraft({ ...draft, amount: '500,50' }, [], now);
  assert.equal(euros.ok && euros.data.currency, 'EUR');
  assert.equal(amountText(50000, ',', 0), '500');
  assert.equal(amountText(50000), '500,00');
  const shares = equalShares(100000, ['a', 'b', 'c'], 100)!;
  assert.deepEqual(shares.map((share) => share.amount_minor), [33400, 33300, 33300]);
  assert.equal(isEqualSplit({ amount_minor: 100000, shares }, 100), true);
  assert.equal(equalShares(200, ['a', 'b', 'c'], 100), null);
});

test('testi con simboli: la valuta dell’archivio è letta, un’altra è rifiutata', () => {
  assert.equal(csvAmountMinor('CHF 12,50', 'CHF'), 1250);
  assert.equal(csvAmountMinor('$12.50', 'USD'), 1250);
  assert.equal(csvAmountMinor('12,50 €', 'CHF'), null);
  assert.equal(csvAmountMinor('12,50 €'), 1250);
  assert.equal(normalizeAmount('12,50 CHF', 'CHF'), normalizeAmount('12,50'));
  assert.equal(normalizeAmount('12,50 €', 'CHF'), null);
  assert.equal('12 euro'.replace(currencySign('EUR', 'end'), ''), '12');
  const receipt = (currency: string) => parseAiReceipt(JSON.stringify({ merchant: 'Coop', date: '2026-01-31', total: '12.50', currency, items: [] }), [], '2026-02-01', 'CHF');
  assert.equal(receipt('CHF').foreignTotal, undefined);
  assert.match(receipt('EUR').foreignTotal ?? '', /EUR/);
});

test('backup v15: valuta in andata e ritorno, file precedenti in euro, incoerenze rifiutate, piano di importazione', () => {
  const file = JSON.parse(makeBackup({ ...none, currency: 'CHF', expenses: [record] }));
  const data = parseBackup(file);
  assert.equal(data.currency, 'CHF');
  assert.match(exportCsv(data.expenses, [], '2026-02-01', [], [], undefined, data.currency), /CHF/);
  assert.throws(() => parseBackup({ ...file, currency: 'EUR' }), /Valuta nel backup/);
  assert.throws(() => parseBackup({ ...file, currency: undefined }), /Valuta nel backup/);
  assert.throws(() => parseBackup({ ...file, version: 14 }), /versione 15/);
  const { currency: _, ...older } = { ...file, version: 14, expenses: [{ ...record, currency: 'EUR' }] };
  assert.equal(parseBackup(older).currency, 'EUR');
  assert.equal(planImport(data, none, 'merge').setCurrency, 'CHF');
  const euros = { ...none, expenses: [{ ...record, id: '22222222-2222-4222-8222-222222222222', currency: 'EUR' as const }] };
  assert.equal(hasAmounts(euros), true);
  const refused = planImport(data, euros, 'merge');
  assert.deepEqual([refused.setCurrency, refused.conflicts.map((c) => c.kind)], [null, ['currency']]);
  assert.equal(planImport(data, euros, 'replace').setCurrency, 'CHF');
  assert.equal(planImport({ ...none, currency: 'EUR' }, { ...none, currency: 'CHF', expenses: [record] }, 'merge').conflicts.length, 0);
});

test('data di oggi: quella del dispositivo, in ogni fuso', () => {
  const today = (zone: string) => execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e',
    `import { civilToday } from '${new URL('../src/domain/policy.ts', import.meta.url).href}'; console.log(civilToday(new Date('2026-12-27T23:30:00Z')))`],
  { env: { ...process.env, TZ: zone } }).toString().trim();
  assert.equal(today('Europe/Rome'), '2026-12-28');
  assert.equal(today('America/New_York'), '2026-12-27');
  assert.equal(today('Pacific/Kiritimati'), '2026-12-28');
  assert.equal(today('Pacific/Pago_Pago'), '2026-12-27');
});
