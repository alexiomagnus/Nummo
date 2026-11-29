import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing } from '../../theme/tokens';

// What the chosen month of Spese adds up to (4 December, on request): the look of the «Rinnovi del mese» card of Abbonamenti, but
// a plain summary, not pressable (no chevron), with the amount and a note that subscriptions are left out. `count` only tells an empty month, which shows nothing.
export function MonthTotalCard({ total, count }: { total: number; count: number }) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  if (count === 0) return null;
  const tone = { color: colors.onPrimaryContainer };
  return (
    <View role="group" aria-label={`${t("Speso nel mese")}: ${formatAmount(total)}. ${t("Abbonamenti esclusi: sono in Analisi")}`} style={[styles.card, { backgroundColor: colors.primaryContainer }]}>
      <View style={[styles.tile, { backgroundColor: colors.primary }]}>
        <SvgIcon shape={iconShapes.wallet} size={26} color={colors.onPrimary} />
      </View>
      <View style={styles.text}>
        <Text variant="titleMedium" style={[tone, styles.strong]}>{t("Speso nel mese")}</Text>
        <Text variant="headlineSmall" style={[tone, styles.amount, styles.strong]}>{formatAmount(total)}</Text>
        {/* Analisi adds the subscriptions too, so its total is usually higher (4 December, on request). */}
        <Text variant="bodySmall" style={tone}>{t("Abbonamenti esclusi: sono in Analisi")}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The same footprint as the renewals card.
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 80, paddingVertical: spacing.xs, paddingHorizontal: spacing.md, borderRadius: radius.group },
  tile: { width: 44, height: 44, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  amount: { fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '600' },
});
