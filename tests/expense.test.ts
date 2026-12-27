import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ungroupAmount, amountInputFits, newDraft, amountRest, padDecimals, parseAmountMinor, validateDraft } from '../src/domain/expense.ts';
import { expensePolicy, civilToday } from '../src/domain/policy.ts';

const now = new Date('2026-11-02T12:00:00Z');
const categories = [{ id: 'groceries', label: 'Alimentari', icon: null }];
const draft = { amount: '12,30', description: 'Pane', categoryId: 'groceries', date: '2026-11-02', repeat: false, recurrence: '' as const, promo: false, promoAmount: '', promoAfter: '', fundId: '', trial: false, firstPaymentDate: '' };

for (const [input, expected] of [['0,01', 1], ['12,3', 1230], ['12.30', 1230], ['99999,99', 9999999], ['999999999,99', 99999999999], [' 42 ', 4200]] as const) {
  test(`importo esatto: ${input}`, () => assert.equal(parseAmountMinor(input), expected));
}
for (const input of ['', '0', '-1', '1,001', '1.000,00', '1e3', '1000000000', 'Infinity', '1,', '1 00', '0.009', '12abc']) {
  test(`importo rifiutato senza arrotondamento: ${input}`, () => assert.equal(parseAmountMinor(input), null));
}
test('normalizza il modulo in centesimi e conserva il nome come testo', () => {
  const result = validateDraft({ ...draft, description: '=IMPORTXML("url")' }, categories, now);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.amount_minor, 1230);
    assert.equal(result.data.description, '=IMPORTXML("url")');
    assert.equal(result.data.currency, 'EUR');
  }
});
for (const date of ['2026-02-29', '2024-02-30', '2026-13-01', '2026-11-03', '1999-12-31', '02/11/2026']) {
  test(`data rifiutata: ${date}`, () => assert.equal(validateDraft({ ...draft, date }, categories, now).ok, false));
}
for (const date of ['2000-01-01', '2024-02-29', '2026-11-02']) {
  test(`data ammessa: ${date}`, () => assert.equal(validateDraft({ ...draft, date }, categories, now).ok, true));
}
test('rifiuta categorie sconosciute', () => assert.equal(validateDraft({ ...draft, categoryId: 'unknown' }, categories, now).ok, false));
test('la categoria è facoltativa', () => {
  const result = validateDraft({ ...draft, categoryId: '' }, [], now);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.data.category_id, null);
});
test('il nome dell’acquisto è obbligatorio, normalizzato e limitato in punti di codice', () => {
  assert.equal(validateDraft({ ...draft, description: '   ' }, categories, now).ok, false);
  const result = validateDraft({ ...draft, description: '  Pane   e latte ' }, categories, now);
  assert.equal(result.ok && result.data.description, 'Pane e latte');
  assert.equal(validateDraft({ ...draft, description: '😀'.repeat(100) }, categories, now).ok, true);
  assert.equal(validateDraft({ ...draft, description: 'a'.repeat(101) }, categories, now).ok, false);
});
test('la data precompilata usa Roma a cavallo della mezzanotte e in ora legale', () => {
  assert.equal(civilToday(new Date('2026-11-01T23:30:00Z')), '2026-11-02');
  assert.equal(civilToday(new Date('2026-07-01T22:30:00Z')), '2026-07-02');
  assert.equal(newDraft().date, '');
});
test('la data automatica viene risolta alla validazione anche se cambia il giorno', () => {
  const result = validateDraft({ ...draft, date: '' }, categories, new Date('2026-11-02T23:30:00Z'));
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.data.expense_date, '2026-11-03');
});
test('una data esplicita resta invariata', () => {
  const result = validateDraft({ ...draft, date: '2026-10-31' }, categories, now);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.data.expense_date, '2026-10-31');
});
test('accetta solo categorie presenti nella lista fornita', () => {
  assert.equal(validateDraft(draft, [], now).ok, false);
  assert.equal(validateDraft({ ...draft, categoryId: 'personal-id' }, [{ id: 'personal-id', label: 'Libri', icon: null }], now).ok, true);
  assert.equal(validateDraft(draft, [{ id: 'personal-id', label: 'Libri', icon: null }], now).ok, false);
});
test('spesa ricorrente: serve la ricorrenza solo se attivata', () => {
  assert.equal(validateDraft({ ...draft, repeat: true }, categories, now).ok, false);
  const result = validateDraft({ ...draft, repeat: true, recurrence: 'monthly' }, categories, now);
  assert.equal(result.ok && result.data.recurrence, 'monthly');
  const oneOff = validateDraft({ ...draft, repeat: false, recurrence: 'monthly' }, categories, now);
  assert.equal(oneOff.ok && oneOff.data.recurrence, null);
});
test('messaggi brevi per importo mancante o non valido', () => {
  const missing = validateDraft({ ...draft, amount: '  ' }, categories, now);
  assert.equal(!missing.ok && missing.errors.amount, 'Inserisci l’importo.');
  const invalid = validateDraft({ ...draft, amount: '1,001' }, categories, now);
  assert.equal(!invalid.ok && invalid.errors.amount, 'Importo non valido (es. 12,50).');
});

test('descrizione: la scrittura si ferma a 100 caratteri, emoji contate come uno', async () => {
  const { clipToLength, expensePolicy } = await import('../src/domain/policy.ts');
  const max = expensePolicy.maxDescriptionLength;
  assert.equal(clipToLength('d'.repeat(200), max).length, 100);
  assert.equal(clipToLength('Caffè', max), 'Caffè');
  const emoji = '🛒'.repeat(120);
  assert.equal(Array.from(clipToLength(emoji, max)).length, 100);
  assert.equal(clipToLength('d'.repeat(100), max), 'd'.repeat(100));
});

test('importo: il campo si ferma a 9 cifre intere e 2 decimali, come l’importo massimo', () => {
  for (const ok of ['', '1', '12345', '123456789', '123456789,', '123456789,1', '123456789,12', '0.5', '999999999.99', 'abc']) assert.equal(amountInputFits(ok), true, ok);
  for (const over of ['1234567890', '123456789,123', '1,234', '1234567890,1']) assert.equal(amountInputFits(over), false, over);
  // Everything the field still accepts stays within the largest amount the validation allows.
  assert.equal(parseAmountMinor('999999999,99'), expensePolicy.maxAmountMinor);
  assert.equal(parseAmountMinor('1000000000'), null);
  assert.ok(Number.isSafeInteger(expensePolicy.maxAmountMinor * 10_000)); // sums of many of them stay exact
});

test('importo: la virgola appena digitata aggiunge i due decimali, una sola volta', () => {
  assert.deepEqual(padDecimals('12', '12,'), { text: '12,00', inserted: true });
  assert.deepEqual(padDecimals('7', '7.'), { text: '7.00', inserted: true });
  for (const [before, after] of [['', ','], ['12,00', '12,0'], ['12', '12'], ['12,5', '12,'], ['12,00', '12,00,'], ['1', '12,'], ['12,', '12,'], ['', '12,']] as const)
    assert.deepEqual(padDecimals(before, after), { text: after, inserted: false }, `${before} → ${after}`);
});

test('importo: i separatori delle migliaia si tolgono, mai una cifra', () => {
  const type = (text: string, decimal: ',' | '.') => [...text].reduce((value, key) => {
    // As the field does: the zeros put by the separator are replaced by the next digits.
    const next = ungroupAmount(value, value + key, decimal);
    return amountInputFits(next) ? next : value;
  }, '');
  assert.equal(parseAmountMinor(type('1.234', ',')), 123400);
  assert.equal(parseAmountMinor(type('1.234,56', ',')), 123456);
  assert.equal(parseAmountMinor(type('1.234.567,89', ',')), 123456789);
  assert.equal(parseAmountMinor(type('1,234.56', '.')), 123456);
  assert.equal(type('12.50', ','), '12.50');
  // The separator of the language stays a decimal one, and so does the one after a zero.
  assert.equal(type('1,234', ','), '1,23');
  assert.equal(type('0.505', ','), '0.50');
  for (const [pasted, decimal, expected] of [['1.234', ',', '1234'], ['1.234,56', '.', '1234,56'], ['1,234.56', ',', '1234.56'], ['1.234.567', '.', '1234567'],
    ['1.234', '.', '1.234'], ['1.23', ',', '1.23'], ['1.2345', ',', '1.2345'], ['abc', ',', 'abc']] as const) assert.equal(ungroupAmount('', pasted, decimal), expected, pasted);
  // A digit written in the middle of "12.50".
  assert.equal(ungroupAmount('12.50', '12.350', ','), '12.350');
});

test('importo grande: la parte non ancora scritta completa i centesimi', () => {
  for (const [typed, rest] of [['', ',00'], ['12', ',00'], ['12,', '00'], ['12,5', '0'], ['12.5', '0'], ['12,50', '']]) assert.equal(amountRest(typed!, ','), rest);
});
