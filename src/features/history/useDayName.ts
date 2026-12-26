import { useCallback } from 'react';
import { useI18n } from '../../i18n/I18nProvider';

// Heading of a day in the lists of expenses (Uscite → Spese, a shared group): "Oggi", "Ieri", then the date, with the year only
// when it is not the current one.
export function useDayName(today: string): (date: string) => string {
  const { t, formatDate } = useI18n();
  return useCallback((date) => {
    if (date === today) return t("Oggi");
    if (date === new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10)) return t("Ieri");
    return formatDate(date, { day: 'numeric', month: 'long', ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });
  }, [today, t, formatDate]);
}
