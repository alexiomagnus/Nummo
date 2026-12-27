// Countries offered as the destination of a trip (pure): choosing one proposes its currency. A trip keeps its code and, as its name when the
// user gives none, the name of the country in the language of that moment, like the default categories.
import { currencyOfRegion, type Currency } from './currency.ts';

// The currency most used on the spot, where it is not the one of the list in currency.ts (territories, and countries that use another's).
const others: Partial<Record<Currency, string>> = {
  EUR: 'GP MQ GF RE YT BL MF PM', USD: 'GU PA TL MH FM PW VG VI TC BQ AS MP ZW', GBP: 'IM JE GG', AUD: 'KI NR TV', NZD: 'CK NU', MAD: 'EH', ILS: 'PS', ZAR: 'NA LS SZ',
};
const othersOf = new Map(Object.entries(others).flatMap(([currency, codes]) => codes.split(' ').map((code) => [code, currency as Currency] as const)));
const listed = 'AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK SM VA MC AD ME XK US EC SV PR GB CH LI JP CA AU NZ SE NO DK GL FO IS PL CZ HU RO RS AL MK BA MD UA TR GE AM AZ KZ IL AE SA QA EG MA DZ NG GH KE TZ UG ZA SN CI ML BF BJ TG NE GW CM GA CG TD CF GQ ET MU IN PK BD LK NP CN HK TW KR SG MY TH ID PH VN MX BR AR CL CO PE UY PY BO DO GT CR ' +
  'AF AG AI AO AW BB BH BI BM BN BS BT BW BY BZ CD CU CV CW DJ DM ER FJ FK GD GI GM GN GY HN HT IQ IR JM JO KG KH KM KN KP KW KY LA LB LC LR LY MG MM MN MO MR MS MV MW MZ NC NI OM PF PG RU RW SB SC SD SH SL SO SR SS ST SX SY TJ TM TN TO TT UZ VC VE VU WF WS YE ZM';
export const countries: readonly string[] = [...listed.split(' '), ...othersOf.keys()];
export const currencyOfCountry = (code: string): Currency => othersOf.get(code) ?? currencyOfRegion(code)!;

// Other names people look for, in both languages.
const alsoCalled: Readonly<Record<string, string>> = {
  GB: 'Inghilterra England Scozia Scotland Galles Wales Irlanda del Nord Northern Ireland Gran Bretagna Great Britain UK', US: 'America USA Hawaii Alaska', NL: 'Olanda Holland', AE: 'Dubai Abu Dhabi UAE',
  CZ: 'Repubblica Ceca Czech Republic', MM: 'Birmania Burma', ES: 'Canarie Canary Islands Baleari Balearic Islands', PT: 'Madeira Azzorre Azores', KR: 'Corea del Sud', CI: 'Ivory Coast', TZ: 'Zanzibar', ID: 'Bali', TR: 'Turkey', CV: 'Cape Verde',
};
export type CountryChoice = Readonly<{ code: string; name: string; currency: Currency; keywords: string }>;
type Language = 'it' | 'en';
const namesOf = (language: Language) => {
  const full = new Intl.DisplayNames([language], { type: 'region' }), short = new Intl.DisplayNames([language], { type: 'region', style: 'short' });
  // "Hong Kong", not "RAS di Hong Kong"; the short form of the others is an acronym ("UK").
  return (code: string) => (['HK', 'MO', 'PS'].includes(code) ? short : full).of(code) ?? code;
};
// The name of a country in a language; `isNameOf`: a text that is only that, in either language.
export const countryName = (code: string, language: Language): string => namesOf(language)(code);
export const isNameOf = (code: string, text: string): boolean => text === countryName(code, 'it') || text === countryName(code, 'en');
export function countryChoices(language: Language): CountryChoice[] {
  const name = namesOf(language), other = namesOf(language === 'it' ? 'en' : 'it');
  return countries.map((code) => ({ code, name: name(code), currency: currencyOfCountry(code), keywords: `${other(code)} ${alsoCalled[code] ?? ''}`.trim() }))
    .sort((a, b) => a.name.localeCompare(b.name, language));
}
