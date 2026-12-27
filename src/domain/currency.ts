// Main currency of an archive (pure). One archive has ONE currency: every amount in it (expenses, funds, lists, templates, shared
// expenses) is in that currency, so totals never mix two. Chosen before the first amount is saved; an archive without the choice is in
// euros, like every archive made before 27 December 2026.
//
// Amounts are integer HUNDREDTHS of the unit for every currency, also those without decimals (¥500 is 50000): the arithmetic, the
// fields and the stored limits are the same everywhere, and only the way an amount is written changes. Currencies with three decimals
// (Kuwaiti dinar and the like) are written with two: enough for a trip, not for an archive, which is not offered them (`mainCurrencies`).
export const defaultCurrency = 'EUR';

export const currencies = [
  'EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD', 'NZD', 'SEK', 'NOK', 'DKK', 'ISK', 'PLN', 'CZK', 'HUF', 'RON', 'RSD', 'ALL', 'MKD',
  'BAM', 'MDL', 'UAH', 'TRY', 'GEL', 'AMD', 'AZN', 'KZT', 'ILS', 'AED', 'SAR', 'QAR', 'EGP', 'MAD', 'DZD', 'NGN', 'GHS', 'KES', 'TZS', 'UGX',
  'ZAR', 'XOF', 'XAF', 'ETB', 'MUR', 'INR', 'PKR', 'BDT', 'LKR', 'NPR', 'CNY', 'HKD', 'TWD', 'KRW', 'SGD', 'MYR', 'THB', 'IDR', 'PHP', 'VND',
  'MXN', 'BRL', 'ARS', 'CLP', 'COP', 'PEN', 'UYU', 'PYG', 'BOB', 'DOP', 'GTQ', 'CRC',
  // The rest of the world, for the trips (27 December).
  'AFN', 'AOA', 'AWG', 'BBD', 'BHD', 'BIF', 'BMD', 'BND', 'BSD', 'BTN', 'BWP', 'BYN', 'BZD', 'CDF', 'CUP', 'CVE', 'XCG', 'DJF',
  'XCD', 'ERN', 'FJD', 'FKP', 'GIP', 'GMD', 'GNF', 'GYD', 'HNL', 'HTG', 'IQD', 'IRR', 'JMD', 'JOD', 'KGS', 'KHR', 'KMF', 'KPW',
  'KWD', 'KYD', 'LAK', 'LBP', 'LRD', 'LYD', 'MGA', 'MMK', 'MNT', 'MOP', 'MRU', 'MVR', 'MWK', 'MZN', 'XPF', 'NIO', 'OMR', 'PGK',
  'RUB', 'RWF', 'SBD', 'SCR', 'SDG', 'SHP', 'SLE', 'SOS', 'SRD', 'SSP', 'STN', 'SYP', 'TJS', 'TMT', 'TND', 'TOP', 'TTD', 'UZS',
  'VES', 'VUV', 'WST', 'YER', 'ZMW', 'ZWG',
] as const;
export type Currency = (typeof currencies)[number];

const known: ReadonlySet<unknown> = new Set(currencies);
export const isCurrency = (value: unknown): value is Currency => known.has(value);

// Without a minor unit in use (ISO 4217): written and typed without decimals. Kept here, not asked to the browser: browsers differ.
const whole: ReadonlySet<Currency> = new Set(['JPY', 'KRW', 'VND', 'CLP', 'PYG', 'ISK', 'UGX', 'XOF', 'XAF', 'BIF', 'DJF', 'GNF', 'KMF', 'RWF', 'VUV', 'XPF',
  // Not in ISO 4217, but nobody uses their parts any more.
  'IQD', 'IRR', 'LAK', 'LBP', 'MGA', 'MMK']);
const thousandths: ReadonlySet<Currency> = new Set(['BHD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);
export const mainCurrencies: readonly Currency[] = currencies.filter((currency) => !thousandths.has(currency));
// "12.750" of a receipt in one of them, as it can be written here: "12.75". Any other text is left as it is.
export function twoDecimals(text: string, currency: Currency): string {
  const match = thousandths.has(currency) ? /^(\d{1,9})([.,])(\d{3})$/.exec(text) : null;
  if (!match) return text;
  const hundredths = Math.round(Number(match[1] + match[3]!) / 10);
  return `${Math.floor(hundredths / 100)}${match[2]}${String(hundredths % 100).padStart(2, '0')}`;
}
export const currencyDecimals = (currency: Currency): 0 | 2 => (whole.has(currency) ? 0 : 2);

// The smallest part an amount is divided into, in hundredths: 1, or the whole unit.
export const currencyStep = (currency: Currency): 1 | 100 => (whole.has(currency) ? 100 : 1);

// The code or sign written beside an amount in a file, a link or an answer of the AI. A sign shared by several currencies ("$") is
// taken for the archive's; another currency is left there, so that the amount is refused instead of misread.
const signs: Partial<Record<Currency, string>> = { EUR: '€|euro', USD: '\\$', GBP: '£', JPY: '¥', CHF: 'Fr\\.?', INR: '₹', KRW: '₩', BRL: 'R\\$', CAD: '\\$', AUD: '\\$', PLN: 'zł', TRY: '₺', UAH: '₴', ILS: '₪' };
export function currencySign(currency: Currency, where: 'end' | 'around' | 'anywhere'): RegExp {
  const sign = `(?:${signs[currency] ? `${signs[currency]}|` : ''}${currency})`;
  return where === 'end' ? new RegExp(`\\s?${sign}$`, 'iu') : where === 'around' ? new RegExp(`^${sign}\\s*|\\s*${sign}$`, 'iu') : new RegExp(sign, 'giu');
}

// The archive document and the local row that hold the choice.
export function parseCurrencySetting(value: unknown): Currency {
  const currency = (value as { currency?: unknown } | null)?.currency;
  if (!isCurrency(currency)) throw new Error('Valuta dell’archivio non riconosciuta: aggiorna Nummo.');
  return currency;
}
export const currencyChanged = 'La valuta dell’archivio è cambiata: ricarica la pagina prima di salvare.';
export const currencyLocked = 'La valuta si può cambiare solo finché l’archivio non contiene importi.';

// Whether the archive holds anything written in its currency. A fund, a template, a shared expense or a trip (its rate) counts whatever its amount;
// names alone (categories, merchants, groups, lists without prices) do not.
type Amounts = {
  expenses: readonly unknown[]; funds?: readonly unknown[]; movements?: readonly unknown[]; templates?: readonly unknown[]; receipts?: readonly unknown[];
  budget?: readonly unknown[]; trips?: readonly unknown[]; shared?: { entries: readonly unknown[] };
  lists?: readonly { total_minor: number | null; items: readonly { price_minor?: number | null }[] }[];
};
export function hasAmounts(archive: Amounts): boolean {
  return [archive.expenses, archive.funds, archive.movements, archive.templates, archive.receipts, archive.budget, archive.trips, archive.shared?.entries].some((items) => (items?.length ?? 0) > 0)
    || (archive.lists ?? []).some((list) => list.total_minor !== null || list.items.some((item) => (item.price_minor ?? null) !== null));
}

// Currency proposed at the first start, from the region of the browser's languages ("it-CH" → CHF). Only a proposal.
const regions: Partial<Record<Currency, string>> = {
  EUR: 'AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK SM VA MC AD ME XK', USD: 'US EC SV PR', GBP: 'GB', CHF: 'CH LI', JPY: 'JP', CAD: 'CA', AUD: 'AU',
  NZD: 'NZ', SEK: 'SE', NOK: 'NO', DKK: 'DK GL FO', ISK: 'IS', PLN: 'PL', CZK: 'CZ', HUF: 'HU', RON: 'RO', RSD: 'RS', ALL: 'AL', MKD: 'MK', BAM: 'BA', MDL: 'MD',
  UAH: 'UA', TRY: 'TR', GEL: 'GE', AMD: 'AM', AZN: 'AZ', KZT: 'KZ', ILS: 'IL', AED: 'AE', SAR: 'SA', QAR: 'QA', EGP: 'EG', MAD: 'MA', DZD: 'DZ', NGN: 'NG', GHS: 'GH',
  KES: 'KE', TZS: 'TZ', UGX: 'UG', ZAR: 'ZA', XOF: 'SN CI ML BF BJ TG NE GW', XAF: 'CM GA CG TD CF GQ', ETB: 'ET', MUR: 'MU', INR: 'IN', PKR: 'PK', BDT: 'BD', LKR: 'LK',
  NPR: 'NP', CNY: 'CN', HKD: 'HK', TWD: 'TW', KRW: 'KR', SGD: 'SG', MYR: 'MY', THB: 'TH', IDR: 'ID', PHP: 'PH', VND: 'VN', MXN: 'MX', BRL: 'BR', ARS: 'AR', CLP: 'CL',
  COP: 'CO', PEN: 'PE', UYU: 'UY', PYG: 'PY', BOB: 'BO', DOP: 'DO', GTQ: 'GT', CRC: 'CR',
  AFN: 'AF', AOA: 'AO', AWG: 'AW', BBD: 'BB', BHD: 'BH', BIF: 'BI', BMD: 'BM', BND: 'BN', BSD: 'BS', BTN: 'BT', BWP: 'BW', BYN: 'BY',
  BZD: 'BZ', CDF: 'CD', CUP: 'CU', CVE: 'CV', XCG: 'CW SX', DJF: 'DJ', XCD: 'AG AI DM GD KN LC MS VC', ERN: 'ER', FJD: 'FJ', FKP: 'FK', GIP: 'GI', GMD: 'GM',
  GNF: 'GN', GYD: 'GY', HNL: 'HN', HTG: 'HT', IQD: 'IQ', IRR: 'IR', JMD: 'JM', JOD: 'JO', KGS: 'KG', KHR: 'KH', KMF: 'KM', KPW: 'KP',
  KWD: 'KW', KYD: 'KY', LAK: 'LA', LBP: 'LB', LRD: 'LR', LYD: 'LY', MGA: 'MG', MMK: 'MM', MNT: 'MN', MOP: 'MO', MRU: 'MR', MVR: 'MV',
  MWK: 'MW', MZN: 'MZ', XPF: 'NC PF WF', NIO: 'NI', OMR: 'OM', PGK: 'PG', RUB: 'RU', RWF: 'RW', SBD: 'SB', SCR: 'SC', SDG: 'SD', SHP: 'SH',
  SLE: 'SL', SOS: 'SO', SRD: 'SR', SSP: 'SS', STN: 'ST', SYP: 'SY', TJS: 'TJ', TMT: 'TM', TND: 'TN', TOP: 'TO', TTD: 'TT', UZS: 'UZ',
  VES: 'VE', VUV: 'VU', WST: 'WS', YER: 'YE', ZMW: 'ZM',
};
export const currencyOfRegion = (region: string): Currency | null => currencies.find((currency) => regions[currency]?.split(' ').includes(region)) ?? null;
export function suggestedCurrency(languages: readonly string[]): Currency {
  for (const language of languages) {
    const region = /[-_]([A-Za-z]{2})(?:[-_]|$)/.exec(language)?.[1]?.toUpperCase();
    const found = region && currencyOfRegion(region);
    if (found && mainCurrencies.includes(found)) return found;
  }
  return defaultCurrency;
}
