import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog } from '../../components/AppDialog';
import { EmptyNote } from '../../components/EmptyNote';
import { ListScrollView } from '../../components/ListScrollView';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { SearchField } from '../../components/TextField';
import { WindowedList } from '../../components/WindowedList';
import type { Fund, FundEntry, FundEntryKind } from '../../domain/funds';
import { searchKey } from '../../domain/history';
import { clipToLength, searchPolicy } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import { positiveColor } from '../../theme/theme';
import { groupGap, radius, spacing } from '../../theme/tokens';
import { FundEntryDetail, type SharedCashDetail } from './FundEntryDetail';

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

// Keep it stable (useMemo): the drawn rows render again only when it changes.
export type FundEntryActions = Readonly<{
  // Merchant of each expense, by its ID, for the search.
  merchants: ReadonlyMap<string, string>;
  // The detail screens of Uscite, with their editors.
  onOpenExpense: (id: string) => void; onOpenSeries: (id: string) => void;
  onEditMovement: (id: string) => void;
  sharedOf: (id: string) => SharedCashDetail | undefined;
}>;

// Everything that moved a fund's money up to today, every month, newest first (1 January 2027, on request): with the signs its rows add up
// to the balance. With a search, and each row opens its detail, from which it is changed or deleted (1 January 2027, on request): the one of
// Uscite for expenses and subscriptions, FundEntryDetail for the rest.
export function FundTransactions({ fund, funds, entries, actions, canWrite, onEditFund, onClose }: {
  fund: Fund; funds: readonly Fund[]; entries: readonly FundEntry[]; actions: FundEntryActions; canWrite: boolean; onEditFund?: () => void; onClose: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const searched = useDeferredValue(query);
  // By key, so the detail follows the edits; gone (deleted, or moved to other funds), it closes.
  const [openKey, setOpenKey] = useState<string | null>(null);
  const opened = openKey === null ? undefined : entries.find((entry) => entry.key === openKey);
  useEffect(() => { if (openKey !== null && !opened) setOpenKey(null); }, [openKey, opened]);
  const names = useMemo(() => new Map(funds.map((item) => [item.id, item.name])), [funds]);
  // The advance of a shared expense has the name of the expense it belongs to.
  const expenses = useMemo(() => new Map(entries.flatMap((entry) => entry.expenseId ? [[entry.expenseId, entry.label] as const] : [])), [entries]);
  const describe = useCallback((entry: FundEntry) => {
    const kind = entry.recurring ? { label: "Abbonamento", icon: iconShapes.sync } : kinds[entry.kind];
    const label = t(kind.label);
    const transfer = entry.kind === 'transfer-in' || entry.kind === 'transfer-out';
    const other = transfer ? names.get(entry.otherFundId ?? '') ?? t("Fondo eliminato") : '';
    const title = entry.kind === 'transfer-out' ? t("A {p0}", { p0: other }) : entry.kind === 'transfer-in' ? t("Da {p0}", { p0: other })
      : entry.kind === 'expense' ? entry.label : entry.sharedId ? expenses.get(entry.sharedId) ?? label : label;
    return { icon: kind.icon, label, title, note: transfer || entry.kind === 'income' ? entry.label : '',
      amount: `${entry.amount_minor > 0 ? '+' : '−'}${formatAmount(Math.abs(entry.amount_minor))}` };
  }, [names, expenses, formatAmount, t]);
  const words = useMemo(() => searchKey(searched).split(' ').filter(Boolean), [searched]);
  const searching = words.length > 0;
  // What a search looks through: normalised once, at the first search.
  const texts = useMemo(() => searching ? entries.map((entry) => {
    const { title, label, note } = describe(entry);
    return searchKey([title, label, note, actions.merchants.get(entry.expenseId ?? '') ?? ''].join(' '));
  }) : [], [searching, entries, describe, actions.merchants]);
  const shown = useMemo(() => searching ? entries.filter((_, index) => words.every((word) => texts[index]!.includes(word))) : entries, [searching, entries, texts, words]);
  const open = useCallback((entry: FundEntry) => {
    if (!entry.expenseId) setOpenKey(entry.key);
    else if (entry.recurring) actions.onOpenSeries(entry.expenseId);
    else actions.onOpenExpense(entry.expenseId);
  }, [actions]);
  const renderEntry = useCallback((entry: FundEntry) => {
    const { icon, label, title, note, amount } = describe(entry);
    const date = formatDate(entry.date);
    const incoming = entry.amount_minor > 0;
    return <View key={entry.key} role="listitem">
      <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" aria-haspopup="dialog" onPress={() => open(entry)} style={styles.row}
        accessibilityLabel={t("Apri i dettagli di {p0}, {p1}", { p0: title, p1: [title === label ? '' : label, date, amount].filter(Boolean).join(', ') })}>
        <View style={[styles.tile, { backgroundColor: incoming ? colors.primaryContainer : colors.secondaryContainer }]}>
          <SvgIcon shape={icon} size={22} color={incoming ? colors.onPrimaryContainer : colors.onSecondaryContainer} />
        </View>
        <View style={styles.text}>
          <Text variant="titleSmall" numberOfLines={2}>{title}</Text>
          <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{title === label ? date : `${label} • ${date}`}</Text>
          {!!note && <Text variant="bodySmall" numberOfLines={2} style={{ color: colors.onSurfaceVariant }}>{note}</Text>}
        </View>
        <Text variant="titleMedium" style={[styles.amount, incoming && { color: positiveColor(colors) }]}>{amount}</Text>
      </StateLayerPressable>
    </View>;
  }, [describe, open, colors, formatDate, t]);
  const count = searching ? (shown.length === 1 ? t("1 transazione trovata") : t("{p0} transazioni trovate", { p0: shown.length }))
    : entries.length === 1 ? t("1 transazione") : t("{p0} transazioni", { p0: entries.length });
  return <><Portal><AppDialog visible onDismiss={onClose}>
    <AppDialog.Title>{t("Tutte le transazioni")}</AppDialog.Title>
    <AppDialog.Content style={styles.head}>
      <SearchField label={t("Cerca per nome, esercente o nota")} shortLabel={[t("Cerca")]} value={query} onChange={(value) => setQuery(clipToLength(value, searchPolicy.maxQueryLength))} />
      <Text variant="bodyMedium" aria-live="polite" style={{ color: colors.onSurfaceVariant }}>{`${fund.name} • ${count}`}</Text>
    </AppDialog.Content>
    <AppDialog.ScrollArea style={styles.area}><ListScrollView>
      {shown.length === 0 ? <EmptyNote icon={iconShapes.search} title={searching ? t("Nessuna transazione corrisponde alla ricerca.") : t("Nessuna transazione")} />
        : <View {...{ dataSet: { glassGroup: 'true' } }}>
          <WindowedList items={shown} keyOf={entryKey} estimate={entryEstimate} gap={groupGap} label={t("Tutte le transazioni")} renderItem={renderEntry} />
        </View>}
    </ListScrollView></AppDialog.ScrollArea>
  </AppDialog></Portal>
    {opened && <FundEntryDetail entry={opened} {...describe(opened)} fund={fund} other={funds.find((item) => item.id === opened.otherFundId)} shared={opened.sharedId ? actions.sharedOf(opened.sharedId) : undefined}
      canWrite={canWrite} onEditMovement={actions.onEditMovement} onEditFund={onEditFund} onClose={() => setOpenKey(null)} />}
  </>;
}

const entryKey = (entry: FundEntry) => entry.key;
// Row of 68 + the card's border + the gap.
const entryEstimate = 68 + 2 + groupGap;

const styles = StyleSheet.create({
  head: { gap: spacing.md },
  area: { minHeight: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 68, paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  tile: { width: 40, height: 40, borderRadius: radius.tile, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  amount: { flexShrink: 0, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
