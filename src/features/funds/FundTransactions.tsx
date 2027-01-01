import { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog } from '../../components/AppDialog';
import { ListScrollView } from '../../components/ListScrollView';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { WindowedList } from '../../components/WindowedList';
import type { Fund, FundEntry, FundEntryKind } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { positiveColor } from '../../theme/theme';
import { groupGap, radius, spacing } from '../../theme/tokens';

const kinds: Record<FundEntryKind, { label: string; icon: string }> = {
  expense: { label: "Spesa", icon: iconShapes.receipt },
  'transfer-out': { label: "Trasferimento inviato", icon: iconShapes.swap },
  'transfer-in': { label: "Trasferimento ricevuto", icon: iconShapes.swap },
  'shared-out': { label: "Anticipo o rimborso dato", icon: iconShapes.users },
  'shared-in': { label: "Rimborso ricevuto", icon: iconShapes.users },
  income: { label: "Entrata", icon: iconShapes.plus },
  recharge: { label: "Ricarica mensile", icon: iconShapes.sync },
  initial: { label: "Saldo iniziale", icon: iconShapes.wallet },
};

// Everything that moved a fund's money up to today, every month, newest first (1 January 2027, on request): with the signs its rows add up
// to the balance. Only to read: expenses are edited from Uscite, movements deleted from "Tutte le operazioni".
export function FundTransactions({ fund, funds, entries, onClose }: { fund: Fund; funds: readonly Fund[]; entries: readonly FundEntry[]; onClose: () => void }) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const names = useMemo(() => new Map(funds.map((item) => [item.id, item.name])), [funds]);
  // The advance of a shared expense has the name of the expense it belongs to.
  const expenses = useMemo(() => new Map(entries.flatMap((entry) => entry.expenseId ? [[entry.expenseId, entry.label] as const] : [])), [entries]);
  const renderEntry = useCallback((entry: FundEntry) => {
    const kind = entry.recurring ? { label: "Abbonamento", icon: iconShapes.sync } : kinds[entry.kind];
    const label = t(kind.label);
    const transfer = entry.kind === 'transfer-in' || entry.kind === 'transfer-out';
    const other = transfer ? names.get(entry.otherFundId ?? '') ?? t("Fondo eliminato") : '';
    const title = entry.kind === 'transfer-out' ? t("A {p0}", { p0: other }) : entry.kind === 'transfer-in' ? t("Da {p0}", { p0: other })
      : entry.kind === 'expense' ? entry.label : entry.sharedId ? expenses.get(entry.sharedId) ?? label : label;
    const note = transfer || entry.kind === 'income' ? entry.label : '';
    const date = formatDate(entry.date);
    const incoming = entry.amount_minor > 0;
    return <View key={entry.key} role="listitem">
      <View style={styles.row}>
        <View style={[styles.tile, { backgroundColor: incoming ? colors.primaryContainer : colors.secondaryContainer }]}>
          <SvgIcon shape={kind.icon} size={22} color={incoming ? colors.onPrimaryContainer : colors.onSecondaryContainer} />
        </View>
        <View style={styles.text}>
          <Text variant="titleSmall" numberOfLines={2}>{title}</Text>
          <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{title === label ? date : `${label} • ${date}`}</Text>
          {!!note && <Text variant="bodySmall" numberOfLines={2} style={{ color: colors.onSurfaceVariant }}>{note}</Text>}
        </View>
        <Text variant="titleMedium" style={[styles.amount, incoming && { color: positiveColor(colors) }]}>{incoming ? '+' : '−'}{formatAmount(Math.abs(entry.amount_minor))}</Text>
      </View>
    </View>;
  }, [names, expenses, colors, formatAmount, formatDate, t]);
  return <Portal><AppDialog visible onDismiss={onClose}>
    <AppDialog.Title>{t("Tutte le transazioni")}</AppDialog.Title>
    <AppDialog.Content>
      <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{`${fund.name} • ${entries.length === 1 ? t("1 transazione") : t("{p0} transazioni", { p0: entries.length })}`}</Text>
    </AppDialog.Content>
    <AppDialog.ScrollArea style={styles.area}><ListScrollView>
      <View {...{ dataSet: { glassGroup: 'true' } }}>
        <WindowedList items={entries} keyOf={entryKey} estimate={entryEstimate} gap={groupGap} label={t("Tutte le transazioni")} renderItem={renderEntry} />
      </View>
    </ListScrollView></AppDialog.ScrollArea>
  </AppDialog></Portal>;
}

const entryKey = (entry: FundEntry) => entry.key;
// Row of 68 + the card's border + the gap.
const entryEstimate = 68 + 2 + groupGap;

const styles = StyleSheet.create({
  area: { minHeight: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 68, paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  tile: { width: 40, height: 40, borderRadius: radius.tile, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  amount: { flexShrink: 0, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
