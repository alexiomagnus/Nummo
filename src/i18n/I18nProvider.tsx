import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { currencyDecimals, defaultCurrency, type Currency } from '../domain/currency';
import { amountText } from '../domain/receipt';
import { currencyName, currencyUnit, formatCivilDate, formatCurrency, locales, sameSign, translate, type Language, type Values } from './translate';

// `code`: amounts with the code of the currency instead of its sign.
function messages(language: Language, currency: Currency = defaultCurrency, code = false) {
  return { language, locale: locales[language],
    t: (source: string, values?: Values) => translate(language, source, values),
    // The archive's currency (ArchiveCurrency): its code, name, sign beside a field and decimals. Euro outside an archive.
    currency, currencyName: currencyName(currency, language), currencyUnit: code ? currency : currencyUnit(currency, language), currencyDecimals: currencyDecimals(currency),
    formatAmount: (amount: number) => formatCurrency(amount, language, currency, code),
    // An amount as its field holds it.
    typedAmount: (amount: number) => amountText(amount, language === 'it' ? ',' : '.', currencyDecimals(currency)),
    formatDate: (date: string, options?: Intl.DateTimeFormatOptions) => formatCivilDate(date, language, options),
  };
}
// Exported for Portal only: everything else reads it with useI18n.
export const I18nContext = createContext(messages('it'));

export function I18nProvider({ language, children }: { language: Language; children: ReactNode }) {
  const value = useMemo(() => messages(language), [language]);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

// Every amount under it is written in the currency of the open archive or, inside that, of a trip: with its code where the two have the same
// sign, as `moneyOf` does (tripText.ts).
export function ArchiveCurrency({ currency, children }: { currency: Currency; children: ReactNode }) {
  const { language, currency: outer } = useI18n();
  const code = sameSign(currency, outer, language);
  const value = useMemo(() => messages(language, currency, code), [language, currency, code]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
