import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import type { SharedDebt, SharedGroupData } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import { personName } from './sharedText';

// What one shared expense leaves to give back, a row per debt (26 December, on request: the sentences one under the other were hard to read).
export function DebtTable({ group, debts }: { group: SharedGroupData; debts: readonly SharedDebt[] }) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };
  return <View role="table" accessibilityLabel={t("Chi deve quanto")} accessibilityLiveRegion="polite" style={[styles.table, glassSurface(colors)]}>
    <View role="row" style={styles.row}>
      <Text role="columnheader" variant="labelMedium" style={[styles.name, muted]}>{t("Chi deve")}</Text>
      <Text role="columnheader" variant="labelMedium" style={[styles.name, muted]}>{t("A chi")}</Text>
      <Text role="columnheader" variant="labelMedium" style={[styles.amount, muted]}>{t("Importo")}</Text>
    </View>
    {debts.map((debt) => <View key={`${debt.from}:${debt.to}`} role="row" style={[styles.row, styles.line, { borderTopColor: colors.outlineVariant }]}>
      <Text role="cell" variant="bodyLarge" numberOfLines={1} style={styles.name}>{personName(group, debt.from, t)}</Text>
      <Text role="cell" variant="bodyLarge" numberOfLines={1} style={styles.name}>{personName(group, debt.to, t)}</Text>
      <Text role="cell" variant="titleMedium" style={styles.amount}>{formatAmount(debt.amount_minor)}</Text>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  // As wide as the fields above, and a little apart from the people (26 December, on request).
  table: { width: '100%', marginTop: spacing.md, borderRadius: radius.input, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 36, paddingHorizontal: spacing.lg },
  line: { minHeight: 48, borderTopWidth: 1 },
  name: { flex: 1, minWidth: 0 },
  amount: { width: 104, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
