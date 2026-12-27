import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Portal } from '../../components/Portal';
import { AppDialog } from '../../components/AppDialog';
import { ConfirmButton } from '../../components/Button';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { DateField } from '../../components/DateField';
import { Disclosure } from '../../components/Disclosure';
import { civilToday } from '../../domain/policy';
import { occurrenceDateAt, recurrenceLabels, type CalendarChange, type Recurrence } from '../../domain/recurrence';
import { maxFirstPaymentDate } from '../../domain/trial';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing } from '../../theme/tokens';
import { NextRenewalRow, formatLongDate } from './PriceSchedule';
import { RecurrencePicker } from './RecurrencePicker';

type Props = {
  value: Recurrence;
  // Frequency in force for the next renewal, the next renewal itself (null = none left) and the day after today.
  current: Recurrence;
  next: { index: number; date: string } | null;
  firstDate: string;
  tomorrow: string;
  // A switch already saved that has not taken effect yet.
  pending: CalendarChange | null;
  error?: string;
  disabled?: boolean;
  onChange: (patch: { frequency?: Recurrence; firstDate?: string }) => void;
};

// Frequency of an existing series (issue #9). Only future renewals change: payments already made keep their dates. With
// no payment made yet (a trial still running) the frequency simply replaces the saved one; afterwards the calendar
// restarts on the chosen date, which is proposed as the renewal that was already planned.
export function FrequencyField({ value, current, next, firstDate, tomorrow, pending, error, disabled, onChange, hideTitle }: Props & { hideTitle?: boolean }) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };
  const dated = next !== null && next.index > 0 && value !== current;
  // Already chosen when the screen opens: the date is simply there, only a change made here moves.
  const fromStart = useRef(dated);
  useEffect(() => { if (!dated) fromStart.current = false; }, [dated]);
  if (!next) return null;
  return <View style={{ gap: spacing.sm }}>
    {!hideTitle && <Text variant="titleSmall">{t("Frequenza")}</Text>}
    <RecurrencePicker value={value} disabled={disabled} onChange={(frequency) => onChange({ frequency })} />
    {pending && <Text variant="bodySmall" style={muted}>
      {t("Cambio già programmato: dal {p0}, {p1}.", { p0: formatLongDate(pending.start, locale), p1: t(recurrenceLabels[pending.recurrence]).toLocaleLowerCase(locale) })}</Text>}
    {/* No explanatory lines under the choice (user's request, 25 November): payments already made never change. */}
    {/* Opens and closes in height, so the renewals below slide instead of jumping (23 December, on request). The gap above it is
        inside, taken back from the column's own, and closes with it. */}
    <Disclosure grow gentle open={dated} appear={!fromStart.current} style={styles.date}><View style={styles.dateInner}><DateField name={t("Primo rinnovo con la nuova frequenza")} label={t("Primo rinnovo")} value={firstDate}
      minDate={tomorrow} maxDate={maxFirstPaymentDate} error={Boolean(error)} disabled={disabled}
      onChange={(date) => onChange({ firstDate: date || civilToday() })} /></View></Disclosure>
    {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
  </View>;
}

// The frequency is edited on a screen of its own (user's request, 26 November: the series editor was crowded), opened by the row of
// the next renewal, which ends with an arrow (a row of its own "Frequenza" was tried the same day and removed). The screen holds the
// choice, the pending switch and the date of the first renewal. Nothing is saved there: the draft stays in the editor and "Salva" applies it.
export function FrequencyEntry({ renewal, ...props }: Props & { renewal: { date: string; amount: number } }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!props.next) return <NextRenewalRow date={renewal.date} amount={renewal.amount} />;
  return <View style={{ gap: spacing.xs }}>
    <NextRenewalRow date={renewal.date} amount={renewal.amount} disabled={props.disabled} onPress={() => setOpen(true)} />
    {/* An error found when saving would otherwise stay hidden behind the closed screen. */}
    {!open && props.error && <HelperText type="error" accessibilityRole="alert">{t(props.error)}</HelperText>}
    {open && <Portal><AppDialog visible onDismiss={() => setOpen(false)}>
      <AppDialog.Title>{t("Frequenza")}</AppDialog.Title>
      <AppDialog.Content><View style={styles.content}>
        <FrequencyField {...props} hideTitle />
        <UpcomingDates {...props} renewal={renewal} />
      </View></AppDialog.Content>
      <AppDialog.Actions><ConfirmButton onPress={() => setOpen(false)}>{t("Fatto")}</ConfirmButton></AppDialog.Actions>
    </AppDialog></Portal>}
  </View>;
}

// First date of the calendar as the choice would leave it: the saved next renewal when nothing changes (or no payment has been made
// yet: the frequency then replaces the saved one and the first payment stays), the chosen date otherwise.
const calendarStart = (p: Props, renewal: { date: string }) => p.next && p.value !== p.current && p.next.index > 0 ? p.firstDate : renewal.date;

const upcomingCount = 4;
const stepLabels: Record<Recurrence, string> = { weekly: 'dopo una settimana', monthly: 'dopo un mese', yearly: 'dopo un anno' };

// The next renewals the choice would give, as a line with a dot for each (26 December, on request, chosen among ten drawings: it took
// the place of the frequency in words under its icon and of the plain rows), so the effect of a change shows before saving. Prices
// that change later are not projected: every row shows the amount of the next renewal.
function UpcomingDates(props: Props & { renewal: { date: string; amount: number } }) {
  const { t, locale, formatAmount } = useI18n();
  const { colors } = useTheme();
  if (!props.next) return null;
  const start = calendarStart(props, props.renewal);
  const dates = Array.from({ length: upcomingCount }, (_, n) => occurrenceDateAt(start, props.value, n));
  const days = Math.round((Date.parse(start) - Date.parse(civilToday())) / 86_400_000);
  const wait = days <= 0 ? t("Prossimo") : days === 1 ? t("Prossimo, domani") : t("Prossimo, tra {p0} giorni", { p0: days });
  return <View style={styles.upcoming}><View role="list" accessibilityLabel={t("Prossimi rinnovi")} style={styles.timeline}>
    {dates.map((date, index) => <View key={index} role="listitem" style={styles.stop}>
      <View aria-hidden style={styles.rail}>
        <View style={[styles.dot, { borderColor: colors.primary }, index === 0 && { backgroundColor: colors.primary }]} />
        {index < dates.length - 1 && <View style={[styles.line, { backgroundColor: colors.primary }]} />}
      </View>
      <View style={[styles.stopText, index < dates.length - 1 && styles.stopGap]}>
        <Text variant={index === 0 ? 'titleLarge' : 'bodyLarge'} style={index === 0 && styles.strong}>{formatLongDate(date, locale)}</Text>
        <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{index === 0 ? wait : t(stepLabels[props.value])}</Text>
      </View>
      <Text variant="bodyLarge" style={styles.amount}>{formatAmount(props.renewal.amount)}</Text>
    </View>)}
  </View>
    <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Sono mostrati solo i prossimi quattro rinnovi.")}</Text>
  </View>;
}

const dotSize = 24;
const styles = StyleSheet.create({
  content: { gap: spacing.xl },
  date: { marginTop: -spacing.sm },
  dateInner: { paddingTop: spacing.sm },
  upcoming: { gap: spacing.lg },
  timeline: { paddingHorizontal: spacing.xs },
  stop: { flexDirection: 'row', gap: spacing.md },
  // As tall as the row, so the line reaches the next dot whatever the text size.
  rail: { width: dotSize, alignItems: 'center' },
  dot: { width: dotSize, height: dotSize, borderRadius: radius.pill, borderWidth: 2 },
  line: { flex: 1, width: 2, opacity: 0.5 },
  stopText: { flex: 1, minWidth: 0 },
  stopGap: { paddingBottom: spacing.xl },
  strong: { fontWeight: '600' },
  amount: { fontVariant: ['tabular-nums'], fontWeight: '600' },
});
