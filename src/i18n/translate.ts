import { currencyDecimals, defaultCurrency, type Currency } from '../domain/currency.ts';
import { english } from './en.ts';

export type Language = 'it' | 'en';
export const locales = { it: 'it-IT', en: 'en-GB' } as const;
export type Values = Readonly<Record<string, string | number>>;
const interpolate = (source: string, values: Values) => source.replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match));
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const entries = Object.entries(english).sort(([a], [b]) => b.length - a.length);
const templates = entries.filter(([source]) => /\{\w+\}/.test(source)).map(([source, target]) => ({
  source, target, names: [...source.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!),
  pattern: new RegExp('^' + source.split(/\{\w+\}/).map(escape).join('([\\s\\S]*?)') + '$'),
}));

// Pure translation. Domain/services keep their existing validation messages; the
// UI translates them here, including parameterised errors, without global state.
export function translate(language: Language, message: string, values: Values = {}): string {
  if (language === 'it' || !message.trim()) return interpolate(message, values);
  const source = message.trim();
  let target = Object.hasOwn(english, source) ? english[source] : undefined;
  if (target === undefined) {
    for (const entry of templates) {
      const match = entry.pattern.exec(source);
      if (!match) continue;
      const captured = Object.fromEntries(entry.names.map((name, index) => [name, match[index + 1]!]));
      target = interpolate(entry.target, captured);
      break;
    }
  }
  if (target === undefined) {
    // Import/replacement failures may append the underlying domain error.
    const prefix = entries.find(([key]) => !key.includes('{') && key.endsWith('.') && source.startsWith(key + ' '));
    if (prefix) target = prefix[1] + ' ' + translate(language, source.slice(prefix[0].length + 1));
  }
  return message.slice(0, message.indexOf(source)) + interpolate(target ?? source, values) + message.slice(message.indexOf(source) + source.length);
}

// Intl formatters are costly to build (locale data lookup) and cheap to reuse: one per locale and options, built on first
// use. Creating one per amount or date made every list and chart render pay for it (21 November: about 6 ms per tap of
// the Analisi legend with CPU 4×). Options must be plain data (they are the cache key).
const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();
export function numberFormat(locale: string, options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const key = locale + JSON.stringify(options);
  let format = numberFormats.get(key);
  if (!format) { format = new Intl.NumberFormat(locale, options); numberFormats.set(key, format); }
  return format;
}
export function dateTimeFormat(locale: string, options: Intl.DateTimeFormatOptions = {}): Intl.DateTimeFormat {
  const key = locale + JSON.stringify(options);
  let format = dateFormats.get(key);
  if (!format) { format = new Intl.DateTimeFormat(locale, options); dateFormats.set(key, format); }
  return format;
}

// One currency per archive: its short sign ("$", not "CA$"), the same beside the fields. The decimals come from the app's own table (currency.ts): browsers do not agree on every currency.
const currencyOptions = (currency: Currency, code = false): Intl.NumberFormatOptions => ({ style: 'currency', currency, currencyDisplay: code ? 'code' : 'narrowSymbol', minimumFractionDigits: currencyDecimals(currency), maximumFractionDigits: currencyDecimals(currency) });
// `code`: "12,50 AUD", where two currencies with the same sign stand side by side.
export function formatCurrency(amountMinor: number, language: Language, currency: Currency = defaultCurrency, code = false): string {
  return numberFormat(locales[language], currencyOptions(currency, code)).format(amountMinor / 100);
}
// The sign shown beside an amount field ("€", "$", "CHF").
export function currencyUnit(currency: Currency, language: Language): string {
  return numberFormat(locales[language], currencyOptions(currency)).formatToParts(0).find((part) => part.type === 'currency')?.value ?? currency;
}
const currencyNames = new Map<Language, Intl.DisplayNames>();
export function currencyName(currency: Currency, language: Language): string {
  let names = currencyNames.get(language);
  if (!names) { names = new Intl.DisplayNames(locales[language], { type: 'currency' }); currencyNames.set(language, names); }
  return names.of(currency) ?? currency;
}

export function formatCivilDate(date: string, language: Language, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
  return dateTimeFormat(locales[language], { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}
// "24–30 dicembre", with the year only when `year` is asked.
export function formatCivilRange(from: string, to: string, language: Language, year: boolean, month: 'long' | 'short' = 'long'): string {
  const show = (date: string, options: Intl.DateTimeFormatOptions) => formatCivilDate(date, language, { ...options, timeZone: 'UTC' });
  const full: Intl.DateTimeFormatOptions = { day: 'numeric', month, ...(year ? { year: 'numeric' } : {}) };
  if (from === to) return show(from, full);
  // Written by hand: `formatRange` gives "02 gennaio" in Italian. What the two dates share is said once.
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  if (sameYear && from.slice(5, 7) === to.slice(5, 7)) return `${Number(from.slice(8))}–${show(to, full)}`;
  return `${show(from, { ...full, ...(sameYear ? { year: undefined } : {}) })} – ${show(to, full)}`;
}
