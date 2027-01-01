import { useI18n } from '../../i18n/I18nProvider';
import { dateTimeFormat } from '../../i18n/translate';
import { StyleSheet, View } from 'react-native';
import { HelperText, IconButton, Text, useTheme } from 'react-native-paper';
import { ChoiceChips } from '../../components/ChoiceChips';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { parseAmountMinor } from '../../domain/expense';
import { type PriceChange, type PriceScope } from '../../domain/pricing';
import { scheduleDateAt, type CalendarChange, type Recurrence } from '../../domain/recurrence';
import { layout, radius, spacing } from '../../theme/tokens';

const dateFormat = (locale: string) => dateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const formatLongDate = (date: string, locale: string) => dateFormat(locale).format(new Date(`${date}T00:00:00Z`));

// Date of renewal number `index` (1 = first renewal), for texts that say when a price starts.
export const renewalDate = (start: string, recurrence: Recurrence, index: number, locale: string, calendar: readonly CalendarChange[] = []) => formatLongDate(scheduleDateAt(start, recurrence, calendar, index), locale);

type ChangeProps = {
  // Next renewal, or null when the series has none to change.
  next: { index: number; date: string } | null;
  // Price currently scheduled for the next renewal, and what the user typed.
  shownAmount: number;
  typed: string;
  scope: PriceScope;
  changes: readonly PriceChange[];
  start: string;
  recurrence: Recurrence;
  // Frequency switches of the series: the dates of scheduled prices follow the calendar in force.
  calendar?: readonly CalendarChange[];
  disabled?: boolean;
  onScope: (scope: PriceScope) => void;
  onRemove: (change: PriceChange) => void;
};

// Edit dialog of a series: the amount field is the price of the next renewal. Past payments never change.
export function PriceChangeField({ next, shownAmount, typed, scope, changes, start, recurrence, calendar = [], disabled, onScope, onRemove }: ChangeProps) {
  const { t, locale, formatAmount } = useI18n();
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };
  if (!next) return null;
  const amount = parseAmountMinor(typed);
  const changed = amount !== null && amount !== shownAmount;
  const scheduled = changes.filter((change) => change.index >= next.index);
  // The next renewal and its price are in NextRenewalRow, at the top of the "Rinnovi" group: here only what there is to choose or
  // review (user's request, 24 November: the bottom of "Modifica serie" was not tidy), nothing when there is nothing.
  if (!(changed && next.index > 0) && scheduled.length === 0) return null;
  return (
    <View style={styles.group}>
      {changed && next.index > 0 && (
        <View style={styles.group} role="group" aria-label={t("Da quando vale il nuovo importo")}>
          <Text variant="labelLarge" style={muted}>{t("Il nuovo importo vale")}</Text>
          <ChoiceChips label={t("Da quando vale il nuovo importo")} value={scope} disabled={disabled}
            onChange={(value) => { if (value) onScope(value); }}
            options={[{ value: 'future', label: t("Per tutti i rinnovi futuri") }, { value: 'once', label: t("Solo per il prossimo rinnovo") }]} />
        </View>
      )}
      {scheduled.length > 0 && (
        <View role="list" aria-label={t("Variazioni programmate")}>
          <Text variant="labelLarge" style={muted}>{t("Variazioni programmate")}</Text>
          {scheduled.map((change) => (
            <View key={`${change.index}:${change.once}`} role="listitem" style={styles.scheduled}>
              <Text variant="bodyMedium" style={styles.scheduledText}>
                {change.once ? t("Solo il") : t("Dal")} {renewalDate(start, recurrence, change.index, locale, calendar)}: {formatAmount(change.amount_minor)}
              </Text>
              <IconButton accessibilityLabel={t("Rimuovi la variazione del {p0}", { p0: renewalDate(start, recurrence, change.index, locale, calendar) })} disabled={disabled}
                icon={({ size, color }) => <SvgIcon shape={iconShapes.close} size={size} color={color} />} onPress={() => onRemove(change)} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// The next renewal of a series at a glance, at the top of the "Rinnovi" group of "Modifica serie": calendar tile, "Prossimo rinnovo"
// and its date, the price on the right (user's request, 24 November, in place of a small line "Prossimo rinnovo (date): price").
// `onPress`: the row opens the frequency screen (user's request, 26 November), so it ends with an arrow that says it can be pressed.
export function NextRenewalRow({ date, amount, onPress, disabled }: { date: string; amount: number; onPress?: () => void; disabled?: boolean }) {
  const { t, locale, formatAmount } = useI18n();
  const { colors } = useTheme();
  const label = `${t("Prossimo rinnovo")}: ${formatLongDate(date, locale)}, ${formatAmount(amount)}`;
  const content = <>
    <View aria-hidden style={[styles.nextTile, { backgroundColor: colors.secondaryContainer }]}>
      <SvgIcon shape={iconShapes.calendar} size={22} color={colors.onSecondaryContainer} />
    </View>
    <View aria-hidden style={styles.nextText}>
      <Text variant="labelMedium" style={{ color: colors.onSurfaceVariant }}>{t("Prossimo rinnovo")}</Text>
      <Text variant="bodyLarge" numberOfLines={1}>{formatLongDate(date, locale)}</Text>
    </View>
    <Text aria-hidden variant="titleMedium" style={styles.nextAmount}>{formatAmount(amount)}</Text>
    {onPress && <SvgIcon shape={iconShapes.chevronRight} size={24} color={colors.onSurfaceVariant} />}
  </>;
  if (!onPress) return <View style={styles.next} role="group" aria-label={label}>{content}</View>;
  return <StateLayerPressable layerColor={colors.onSurface} radius={radius.control} disabled={disabled} onPress={onPress} style={styles.next}
    accessibilityRole="button" aria-haspopup="dialog" accessibilityLabel={`${label}. ${t("Frequenza")}`}>{content}</StateLayerPressable>;
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  next: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  nextTile: { width: 40, height: 40, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  nextText: { flex: 1, minWidth: 0 },
  nextAmount: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  scheduled: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  scheduledText: { flex: 1 },
});
