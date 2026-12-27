import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { TextField } from '../../components/TextField';
import type { Currency } from '../../domain/currency';
import { rateFromText, rateText, rateUnit } from '../../domain/exchange';
import { useI18n } from '../../i18n/I18nProvider';
import { currencyName, numberFormat } from '../../i18n/translate';
import { latestRate } from '../../services/exchangeRate';
import { radius, spacing } from '../../theme/tokens';
import { message } from '../expenses/useRemoteExpenses';
import type { Money } from './tripText';

export const rateInvalid = 'Scrivi un cambio valido.';

// A rate while it is written. A weak currency is written for 100 or 10.000 units (`rateUnit`), and that number stays put while typing.
// `manual`: written by hand, not received from the service.
export function useRateDraft(initial: string, home: Currency, byHand = false) {
  const { locale } = useI18n();
  const decimal = locale === 'it-IT' ? ',' as const : '.' as const;
  const [unit, setUnit] = useState(() => initial ? rateUnit(initial) : 1);
  const [text, setText] = useState(() => initial ? rateText(initial, rateUnit(initial), decimal) : '');
  const [manual, setManual] = useState(byHand);
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Only the latest request counts: the currency may have changed meanwhile.
  const latest = useRef(0);
  useEffect(() => () => { latest.current++; }, []);
  return {
    unit, text, manual, busy, date, error, setError,
    rate: rateFromText(text, unit),
    write: (value: string) => { latest.current++; setBusy(false); setManual(true); setText(value.replace(/[^\d.,]/g, '').slice(0, 16)); setDate(null); setError(null); },
    // `fresh`: another currency, the rate on screen is no longer its own.
    load: async (currency: Currency, fresh = false) => {
      const request = ++latest.current;
      if (fresh) { setText(''); setUnit(1); }
      setBusy(true); setDate(null); setError(null);
      try {
        const found = await latestRate(currency, home);
        if (request !== latest.current) return;
        const next = rateUnit(found.rate);
        setUnit(next); setText(rateText(found.rate, next, decimal)); setDate(found.date); setManual(false);
      } catch (reason) { if (request === latest.current) setError(message(reason)); }
      finally { if (request === latest.current) setBusy(false); }
    },
  };
}
export type RateDraft = ReturnType<typeof useRateDraft>;

// "1 £ in euro", by hand or with "Aggiorna" (services/exchangeRate.ts).
export function RateField({ draft, currency, home, money, disabled, note }: { draft: RateDraft; currency: Currency; home: Currency; money: Money; disabled: boolean; note: string }) {
  const { t, language, locale, formatDate } = useI18n();
  const { colors } = useTheme();
  // "in" reads the same in both languages.
  const label = `${numberFormat(locale).format(draft.unit)} ${money.sign} in ${currencyName(home, language)}`;
  return <View style={styles.root}>
    <View style={styles.row}>
      <TextField keepLabel style={styles.field} label={label} accessibilityLabel={t("Cambio: {p0}", { p0: label })} value={draft.text} unit={money.homeSign} inputMode="decimal" autoComplete="off" disabled={disabled}
        error={Boolean(draft.error) && !draft.rate} onChangeText={draft.write} />
      <Button mode="contained-tonal" style={styles.update} loading={draft.busy} disabled={disabled || draft.busy} onPress={() => void draft.load(currency)} accessibilityLabel={t("Aggiorna il cambio")}
        icon={({ size, color }) => <SvgIcon shape={iconShapes.sync} size={size} color={color} />}>{t("Aggiorna")}</Button>
    </View>
    {draft.error ? <HelperText type="error" accessibilityRole="alert" padding="none">{t(draft.error)}</HelperText>
      : draft.date && <Text variant="bodySmall" role="status">{t("Cambio di riferimento del {p0}.", { p0: formatDate(draft.date, { day: 'numeric', month: 'long' }) })}</Text>}
    <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{note}</Text>
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  field: { flex: 1, minWidth: 0 },
  update: { borderRadius: radius.pill },
});
