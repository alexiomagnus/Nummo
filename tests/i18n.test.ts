import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { english } from '../src/i18n/en.ts';
import { dateTimeFormat, formatCivilDate, formatCivilRange, formatCurrency, numberFormat, translate } from '../src/i18n/translate.ts';
import { seriesLabel } from '../src/features/dashboard/seriesLabel.ts';
import { otherCategoriesKey, uncategorizedKey, periodLabels, sortLabels } from '../src/domain/history.ts';
import { categoryIconLabels, defaultCategories, categoryNameError } from '../src/domain/category.ts';
import { profileAvatarLabels } from '../src/features/settings/profileAvatars.ts';
import { iconStyleText } from '../src/components/categoryIconSets.ts';
import { recurrenceLabels } from '../src/domain/recurrence.ts';
import { statusLabels } from '../src/domain/subscription.ts';
import { newDraft, validateDraft } from '../src/domain/expense.ts';
import { parseBackup } from '../src/domain/backup.ts';

const t = (text: string) => translate('en', text);

test('lingue: testo italiano, inglese, parametri e fallback senza alterare i dati', () => {
  assert.equal(translate('it', 'Modifica {p0}', { p0: 'Caffè {nome}' }), 'Modifica Caffè {nome}');
  assert.equal(translate('en', 'Modifica {p0}', { p0: 'Spesa' }), 'Edit Spesa');
  assert.equal(t(' Oggi '), ' Today ');
  assert.equal(t('Una frase sconosciuta'), 'Una frase sconosciuta');
  assert.equal(t('constructor'), 'constructor');
  assert.equal(t('__proto__'), '__proto__');
  assert.equal(translate('it', 'Analisi'), 'Analisi');
  assert.equal(translate('en', 'Analisi'), 'Analysis');
  assert.equal(t('Mostra altre spese'), 'Show more expenses');
  assert.equal(t('In prova gratuita'), 'On free trial');
  assert.equal(translate('en', 'Annullato dal {p0}', { p0: '9 Dec 2026' }), 'Cancelled since 9 Dec 2026');
  assert.equal(translate('it', 'Prova gratuita'), 'Prova gratuita');
  assert.equal(t('Ripristina predefiniti'), 'Restore defaults');
  assert.equal(translate('it', 'Ripristina predefiniti'), 'Ripristina predefiniti');
  assert.equal(translate('en', 'Mostrate {p0} di {p1} spese', { p0: 50, p1: 240 }), 'Showing 50 of 240 expenses');
});

test('errori dominio: validazione e CSV tradotti nel punto di presentazione', () => {
  const validation = validateDraft(newDraft(), []);
  assert.equal(validation.ok, false);
  if (!validation.ok) {
    assert.equal(t(validation.errors.amount!), 'Enter an amount.');
    assert.equal(t(validation.errors.description!), 'Enter a description.');
  }
  assert.equal(t(categoryNameError('', [])!), 'Enter a category name.');
  assert.throws(() => parseBackup({ format: 'other' }), (error: unknown) => {
    assert.equal(error instanceof Error && t(error.message), 'Unrecognised backup format.');
    return true;
  });
  assert.throws(() => parseBackup({ format: 'nummo-backup', version: 99 }), (error: unknown) => {
    assert.match(error instanceof Error ? t(error.message) : '', /newer version of Nummo/);
    return true;
  });
  // Import outcomes stay short: one sentence, no appended technical detail.
  assert.equal(t('Importazione bloccata: 2 elementi diversi dai dati salvati. Nessuna modifica.'), 'Import blocked: 2 items differ from your saved data. Nothing changed.');
  assert.equal(t('Importazione interrotta: riprova con lo stesso file, nulla verrà duplicato.'), 'Import interrupted: try again with the same file, nothing will be duplicated.');
  assert.equal(t('Importazione completata.'), 'Import completed.');
  assert.equal(t('Da aggiungere: 89 spese · 15 categorie'), 'To add: 89 spese · 15 categorie');
});

test('date e importi: lingua di visualizzazione, valuta e data civile invariate', () => {
  assert.equal(formatCurrency(1234567, 'it').replace(/\s/g, ' '), '12.345,67 €');
  assert.equal(formatCurrency(1234567, 'en'), '€12,345.67');
  assert.equal(formatCivilDate('2026-11-08', 'it'), '8 nov 2026');
  assert.equal(formatCivilDate('2026-11-08', 'en'), '8 Nov 2026');
  assert.equal(formatCivilDate('2026-01-01', 'en', { month: 'long', year: 'numeric', timeZone: 'America/Los_Angeles' }), 'January 2026');
});

test('date di un viaggio: giorno senza zero, mese e anno in comune scritti una volta', () => {
  assert.equal(formatCivilRange('2026-12-24', '2026-12-30', 'it', false), '24–30 dicembre');
  assert.equal(formatCivilRange('2026-11-28', '2026-12-02', 'it', true), '28 novembre – 2 dicembre 2026');
  assert.equal(formatCivilRange('2026-12-27', '2027-01-02', 'it', true), '27 dicembre 2026 – 2 gennaio 2027');
  assert.equal(formatCivilRange('2026-12-27', '2026-12-27', 'en', false), '27 December');
  assert.equal(formatCivilRange('2026-12-27', '2027-01-02', 'it', false, 'short'), '27 dic – 2 gen');
});

test('grafici: tradurre solo aggregati sintetici, mai categorie dell’utente', () => {
  assert.equal(seriesLabel({ key: uncategorizedKey, label: 'Senza categoria' }, t), 'Uncategorised');
  assert.equal(seriesLabel({ key: otherCategoriesKey, label: 'Altre categorie' }, t), 'Other categories');
  assert.equal(seriesLabel({ key: 'user-category', label: 'Senza categoria' }, t), 'Senza categoria');
  assert.equal(seriesLabel({ key: 'user-category', label: 'Spesa' }, t), 'Spesa');
  assert.equal(seriesLabel({ key: 'user-category', label: 'Altre categorie' }, t), 'Altre categorie');
  for (const [it, en] of [['Ciambella', 'Donut'], ['Blocchi', 'Blocks'], ['Barre', 'Bars'],
    ['Tocca una sezione per vedere i dettagli della categoria.', 'Tap a segment to see the category details.']] as const) {
    assert.equal(translate('it', it), it);
    assert.equal(translate('en', it), en);
  }
  assert.equal(t('Categorie incluse in Altre'), 'Categories included in Other');
});

test('catalogo: parametri corrispondenti, opzioni e testi statici UI coperti', () => {
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const [source, target] of Object.entries(english)) {
    assert.ok(target.trim(), source);
    assert.deepEqual(placeholders(source), placeholders(target), source);
  }
  for (const label of [...Object.values(periodLabels), ...Object.values(sortLabels), ...Object.values(recurrenceLabels), ...Object.values(statusLabels),
    ...Object.values(categoryIconLabels), ...Object.values(profileAvatarLabels), ...Object.values(iconStyleText).map((text) => text.label), ...defaultCategories.map((category) => category.label)]) {
    assert.ok(Object.hasOwn(english, label), `Traduzione mancante: ${label}`);
  }
  const files = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(directory, entry.name)) : entry.name.endsWith('.tsx') ? [join(directory, entry.name)] : []);
  for (const file of ['App.tsx', ...files('src')]) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't') {
        const key = node.arguments[0];
        if (key && ts.isStringLiteral(key)) assert.ok(Object.hasOwn(english, key.text.trim()), `${file}: ${key.text}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
});

test('abbonamenti: stati e azioni tradotti, nomi delle serie mai tradotti', () => {
  for (const [it, en] of [['Attivo', 'Active'], ['Annullato', 'Cancelled'], ['Abbonamenti', 'Subscriptions'], ['Settimana', 'Week'], ['Anno', 'Year'],
    ['Riattiva', 'Resume'], ['Riattivato il', 'Reactivated on'], ['Annulla abbonamento', 'Cancel subscription']] as const) {
    assert.equal(translate('it', it), it);
    assert.equal(translate('en', it), en);
  }
  assert.equal(translate('en', 'Annullato dal {p0}', { p0: '10 Feb 2026' }), 'Cancelled since 10 Feb 2026');
});

test('ripristino: conflitto spiegato con titolo e conteggio essenziali', () => {
  assert.equal(translate('it', 'Impossibile unire il backup'), 'Impossibile unire il backup');
  assert.equal(translate('en', 'Impossibile unire il backup'), 'Cannot merge backup');
  assert.equal(translate('it', '{p0} elementi sono diversi dai dati salvati.', { p0: 2 }), '2 elementi sono diversi dai dati salvati.');
  assert.equal(translate('en', '{p0} elementi sono diversi dai dati salvati.', { p0: 2 }), '2 items differ from your saved data.');
  // One conflict: singular, never "1 elementi".
  assert.equal(translate('it', '1 elemento è diverso dai dati salvati.'), '1 elemento è diverso dai dati salvati.');
  assert.equal(translate('en', '1 elemento è diverso dai dati salvati.'), '1 item differs from your saved data.');
  assert.equal(translate('en', 'altri {p0}', { p0: 4 }), '4 more');
  assert.equal(translate('en', '{p0} esercenti', { p0: 11 }), '11 merchants');
  assert.equal(translate('en', 'Elementi da eliminare: {p0}. Da scrivere: {p1}.', { p0: 1, p1: 0 }), 'Items to delete: 1. To write: 0.');
  // Before a deletion the backup is offered, never downloaded on its own (22 November).
  assert.equal(translate('en', 'Vuoi prima scaricare un backup dei dati attuali?'), 'Do you want to download a backup of the current data first?');
});

test('impostazioni: interruttore del budget mensile tradotto in entrambe le lingue', () => {
  for (const [it, en] of [['Funzionalità', 'Features'], ['In Analisi e nei viaggi, il grafico delle spese giorno per giorno.', 'In Analysis and in trips, a chart of spending day by day.'], ['Mostra andamento del tempo', 'Show spending over time'], ['Scansioni & AI', 'Scans & AI'], ['Mostra liste archiviate', 'Show archived lists'], ['Mostra fondi archiviati', 'Show archived funds'], ['Nella pagina Liste, le liste già registrate come spesa.', 'On the Lists page, the lists already recorded as an expense.'], ['Categorie preferite', 'Preferred categories'], ['Nuove liste', 'New lists']] as const) {
    assert.equal(translate('it', it), it);
    assert.equal(translate('en', it), en);
  }
});

test('nuova spesa: etichette della sezione ricorrente tradotte, vecchia etichetta dei rinnovi rimossa', () => {
  for (const [it, en] of [['Pagamento ricorrente', 'Recurring payment'], ['Rinnovi a prezzo promozionale', 'Renewals at promotional price'], ['Prezzo promozionale', 'Promotional price'], ['Prova gratuita', 'Free trial']] as const) {
    assert.equal(translate('it', it), it);
    assert.equal(translate('en', it), en);
  }
  assert.ok(!Object.hasOwn(english, 'Dopo quanti rinnovi'));
});

test('notifiche e protezione: testi della pagina, degli avvisi e dello stato tradotti in entrambe le lingue', () => {
  for (const [it, en] of [['Notifiche', 'Notifications'], ['Promemoria backup', 'Backup reminder'],
    ['Riepilogo spese', 'Spending summary'], ['Ogni settimana', 'Every week'],
    ['Ogni 14 giorni', 'Every 14 days'], ['Archivio locale protetto', 'Local archive protected'], ['Protezione aggiuntiva non attiva', 'Extra protection not active'],
    ['Protezione non disponibile', 'Protection not available']] as const) {
    assert.equal(translate('it', it), it);
    assert.equal(translate('en', it), en);
  }
  assert.equal(translate('en', '{p0} in {p1} spese', { p0: '€12.50', p1: 3 }), '€12.50 in 3 expenses');
  // Il backup su Google Drive è stato rimosso (14 novembre): nessun testo residuo nel catalogo. Dal 21 novembre Drive è
  // nominato solo come consiglio su dove tenere il file scaricato, senza alcuna integrazione; dal 24 novembre (su richiesta) solo nel
  // dialogo del cambio di modalità: la nota sotto "Backup completo" è stata tolta.
  assert.deepEqual(Object.keys(english).filter((key) => key.includes('Google Drive')).sort(), [
    'Consiglio: prima scarica un backup (JSON) e salvalo su Google Drive o in un altro posto sicuro.',
  ]);
});

test('formattatori Intl riusati per lingua e opzioni, risultato invariato', () => {
  assert.equal(numberFormat('it-IT', { style: 'currency', currency: 'EUR' }), numberFormat('it-IT', { style: 'currency', currency: 'EUR' }));
  assert.notEqual(numberFormat('it-IT', { style: 'currency', currency: 'EUR' }), numberFormat('en-GB', { style: 'currency', currency: 'EUR' }));
  assert.equal(dateTimeFormat('it-IT', { month: 'long', timeZone: 'UTC' }), dateTimeFormat('it-IT', { month: 'long', timeZone: 'UTC' }));
  assert.notEqual(dateTimeFormat('it-IT', { month: 'long', timeZone: 'UTC' }), dateTimeFormat('it-IT', { month: 'short', timeZone: 'UTC' }));
  assert.equal(formatCurrency(123456, 'it'), new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(1234.56));
  assert.equal(formatCivilDate('2026-11-21', 'it'), new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date('2026-11-21T00:00:00Z')));
  assert.equal(formatCivilDate('2026-11-21', 'en', { month: 'long' }), 'November');
});

test('privacy: scontrini nei backup e tempi di revoca push in entrambe le lingue', () => {
  const page = readFileSync('src/features/legal/LegalDocument.tsx', 'utf8');
  const blocks = [...page.matchAll(/text: "([^"]+)"/g)].map((match) => match[1]!);
  const receipts = blocks.find((text) => text.includes('includono gli scontrini collegati alle spese'));
  const push = blocks.find((text) => text.includes('Se la richiesta non arriva'));
  assert.ok(receipts && push);
  assert.match(english[receipts]!, /recovery copies include receipts linked to expenses/);
  assert.match(english[push]!, /after 120 days without contact/);
});
