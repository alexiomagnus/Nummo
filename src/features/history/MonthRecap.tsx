import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { monthOf } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { mixColors } from '../../theme/palette';
import { glassOf } from '../../theme/theme';
import { dashedOutline, radius, spacing } from '../../theme/tokens';
import { monthsBetween, type SpendingMonth } from './expenseMonths';

// Days in which an empty month is "just started"; after them it has simply no expenses yet.
const startDays = 7;

// The current month without expenses, in Spese and Analisi (1 January, on request): an empty page on the first of the month looked as
// if the expenses were gone. One dashed box (chosen among six drawings), with the surface of AddCard, says that the month is new and
// what the last month with expenses added up to: a tap anywhere on it opens that month.
export function MonthRecap({ last, today, onOpen }: { last: SpendingMonth; today: string; onOpen: () => void }) {
  const { t, locale, formatDate, formatAmount } = useI18n();
  const { colors } = useTheme();
  const capital = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
  const current = formatDate(today, { month: 'long' });
  const withYear = formatDate(`${last.month}-01`, { month: 'long', year: 'numeric' });
  // The year only where the month alone could be misread.
  const name = monthsBetween(monthOf(today), last.month) === -1 ? formatDate(`${last.month}-01`, { month: 'long' }) : withYear;
  const title = Number(today.slice(8)) <= startDays ? t("{p0} è appena iniziato.", { p0: capital(current) })
    // Italian: "ad aprile", "ad agosto".
    : current.startsWith('a') ? t("Ancora nessuna spesa ad {p0}.", { p0: current }) : t("Ancora nessuna spesa a {p0}.", { p0: current });
  const total = formatAmount(last.total);
  const ink = { color: colors.primary };
  return (
    <StateLayerPressable layerColor={colors.primary} accessibilityRole="button" onPress={onOpen}
      accessibilityLabel={`${title} ${t("Apri {p0}: {p1}", { p0: withYear, p1: total })}`}
      style={[styles.box, { backgroundColor: mixColors(glassOf(colors).glassSolid, colors.background, 0.5), borderColor: colors.outline }]}>
      <Text variant="titleLarge" style={[styles.title, { color: colors.onSurface }]}>{title}</Text>
      <View style={styles.month}>
        <Text variant="bodyLarge" style={ink}>{capital(name)}</Text>
        <Text variant="titleMedium" style={[styles.amount, ink]}>{total}</Text>
        <SvgIcon shape={iconShapes.chevronRight} size={20} color={colors.primary} />
      </View>
    </StateLayerPressable>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: spacing.sm, padding: spacing.xl, ...dashedOutline, borderRadius: radius.group },
  title: { textAlign: 'center' },
  month: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: spacing.sm, maxWidth: '100%' },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
});
