import { useMemo } from 'react';
import { countryName, isNameOf } from '../../domain/country';
import type { Currency } from '../../domain/currency';
import { rateText, rateUnit } from '../../domain/exchange';
import { daysBetween, tripPhase, type TripData } from '../../domain/trip';
import { useI18n } from '../../i18n/I18nProvider';
import { currencyUnit, formatCivilRange, formatCurrency, formatRate, sameSign, type Language, type Values } from '../../i18n/translate';

type Translate = (source: string, values?: Values) => string;

// Amounts of two currencies side by side: their signs, or their codes when the sign is the same (Australian and US dollars).
export function moneyOf(currency: Currency, home: Currency, language: Language) {
  const alike = sameSign(currency, home, language);
  const sign = (code: Currency) => alike ? code : currencyUnit(code, language);
  return {
    same: currency === home, sign: sign(currency), homeSign: sign(home),
    local: (amount: number) => formatCurrency(amount, language, currency, alike),
    home: (amount: number) => formatCurrency(amount, language, home, alike),
    // "100 ¥", the units a rate is written for.
    units: (unit: number) => formatRate(unit, language, currency, alike),
    // "1 £ = 1,1955 €", "100 ¥ = 0,5829 €"; in English "£1 = €1.1955", as the amounts around it.
    rate: (rate: string) => {
      const unit = rateUnit(rate);
      return `${formatRate(unit, language, currency, alike)} = ${formatRate(Number(rateText(rate, unit, '.')), language, home, alike)}`;
    },
  };
}
export type Money = ReturnType<typeof moneyOf>;
export function useMoney(currency: Currency, home: Currency): Money {
  const { language } = useI18n();
  return useMemo(() => moneyOf(currency, home, language), [currency, home, language]);
}

export function tripStatus(trip: TripData, today: string, t: Translate): string {
  const phase = tripPhase(trip, today);
  switch (phase.kind) {
    case 'archived': return t("Archiviato");
    case 'open': return t("In corso");
    case 'ended': return t("Finito");
    case 'future': return phase.days === 1 ? t("Domani") : t("Tra {p0} giorni", { p0: phase.days });
    case 'ongoing': return phase.days === 0 ? t("Ultimo giorno") : phase.days === 1 ? t("1 giorno rimasto") : t("{p0} giorni rimasti", { p0: phase.days });
  }
}
// The country, where the name of the trip does not say it already.
export const tripPlace = (trip: TripData, language: Language): string | null => trip.country && !isNameOf(trip.country, trip.name) ? countryName(trip.country, language) : null;
// The year only when it is not the current one. `short` (the list): "27 dic – 2 gen", where a trip that touches this year and lasts
// less than one is clear without it.
export function useTripDates(today: string, short = false): (trip: TripData) => string {
  const { t, language, formatDate } = useI18n();
  return (trip) => {
    const end = trip.end_date ?? trip.start_date, month = short ? 'short' : 'long';
    const other = (date: string) => date.slice(0, 4) !== today.slice(0, 4);
    const year = short && daysBetween(trip.start_date, end) < 330 ? other(trip.start_date) && other(end) : other(trip.start_date) || other(end);
    if (trip.end_date) return formatCivilRange(trip.start_date, trip.end_date, language, year, month);
    const from = formatDate(trip.start_date, { day: 'numeric', month, ...(year ? { year: 'numeric' } : {}) });
    // Italian: "dall’8", "dall’11".
    return ['08', '11'].includes(trip.start_date.slice(8)) ? t("Dall’{p0}", { p0: from }) : t("Dal {p0}", { p0: from });
  };
}
