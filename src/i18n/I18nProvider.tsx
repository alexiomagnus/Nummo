import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { currencyDecimals, defaultCurrency, type Currency } from '../domain/currency';
import { amountText } from '../domain/receipt';
import { currencyName, currencyUnit, formatCivilDate, formatCurrency, locales, translate, type Language, type Values } from './translate';

function messages(language: Language, currency: Currency = defaultCurrency) {
  return { language, locale: locales[language],
    t: (source: string, values?: Values) => translate(language, source, values),
    // The archive's currency (ArchiveCurrency): its code, name, sign beside a field and decimals. Euro outside an archive.
    currency, currencyName: currencyName(currency, language), currencyUnit: currencyUnit(currency, language), currencyDecimals: currencyDecimals(currency),
    formatAmount: (amount: number) => formatCurrency(amount, language, currency),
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

// Every amount under it is written in the currency of the open archive.
export function ArchiveCurrency({ currency, children }: { currency: Currency; children: ReactNode }) {
  const { language } = useI18n();
  const value = useMemo(() => messages(language, currency), [language, currency]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
