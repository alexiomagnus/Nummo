import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Portal, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { ListRow, listRowStyles } from '../../components/ListRow';
import { ScreenLayer } from '../../components/ScreenLayer';
import { ScreenActionsContext } from '../../components/screenActions';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import { todayInRome } from '../../domain/policy';
import { ownShare, settlements, sharedBalances, sortSharedEntries, type SharedDebt, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing } from '../../theme/tokens';
import { InfoGroup, PrimaryAction, detailActions, outlinedActionContent } from '../history/DetailScreen';
import { debtText, personName } from './sharedText';

const pageSize = 50;

// Screen of one group: who owes whom, with the settlement of each debt, then its expenses and settlements, most recent first.
export function SharedGroupDetail({ group, entries, categories, canWrite, error, onAdd, onSettle, onOpen, onEdit, onClose }: {
  group: SyncedSharedGroup; entries: readonly SyncedSharedEntry[]; categories: readonly Category[]; canWrite: boolean; error: string | null;
  onAdd: () => void; onSettle: (id: string, debt: SharedDebt) => Promise<boolean>; onOpen: (entry: SyncedSharedEntry) => void; onEdit: () => void; onClose: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const [visible, setVisible] = useState(pageSize);
  const own = useMemo(() => sortSharedEntries(entries.filter((e) => e.group_id === group.id)), [entries, group.id]);
  const debts = useMemo(() => settlements(sharedBalances(group, own)), [group, own]);
  const icons = useMemo(() => new Map(categories.map((c) => [c.id, c.icon])), [categories]);
  // "Salda" records the whole debt at once (26 December, on request): the repayment can still be opened and changed from the list.
  // The ID stays the same when a failed attempt is repeated, and the buttons wait for the saved repayment to reach the list,
  // so a second press never records it twice.
  const attempt = useRef({ key: '', id: '' });
  const [settling, setSettling] = useState<string | null>(null);
  const arrived = settling !== null && own.some((entry) => entry.id === settling);
  useEffect(() => { if (arrived) setSettling(null); }, [arrived]);
  const settle = async (debt: SharedDebt) => {
    if (settling) return;
    const key = `${debt.from}:${debt.to}:${debt.amount_minor}`;
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    const { id } = attempt.current;
    setSettling(id);
    if (await onSettle(id, debt)) attempt.current = { key: '', id: '' }; else setSettling(null);
  };
  const year = todayInRome().slice(0, 4);
  const muted = { color: colors.onSurfaceVariant };
  const footer = <ScreenActionsContext.Provider value><View style={styles.actions}>
    <View style={detailActions.line}>
      <PrimaryAction label={t("Aggiungi")} accessibilityLabel={t("Aggiungi spesa")} icon={iconShapes.plus} onPress={onAdd} style={detailActions.part} />
      <View style={[styles.row, detailActions.part]}><Button mode="outlined" style={styles.half} contentStyle={outlinedActionContent} onPress={onEdit} accessibilityLabel={t("Modifica {p0}", { p0: group.name })}
        icon={({ size, color }) => <SvgIcon shape={iconShapes.pencil} size={size} color={color} />}>{t("Modifica")}</Button></View>
    </View>
    {!canWrite && <Text variant="bodySmall" style={[muted, styles.center]}>{t("Le modifiche richiedono la connessione e dati sincronizzati.")}</Text>}
  </View></ScreenActionsContext.Provider>;
  return <Portal><ScreenLayer key={group.id} label={t("Dettagli di {p0}", { p0: group.name })} backLabel={t("Torna alle uscite")} onBack={onClose} onEscape={onClose} footer={footer}>
    <View style={styles.head}>
      <Text variant="headlineSmall" accessibilityRole="header" aria-level={1} style={styles.center}>{group.name}</Text>
      <Text variant="bodyMedium" style={[muted, styles.center]}>{[t("Tu"), ...group.people.map((p) => p.name)].join(', ')}</Text>
    </View>
    {debts.length === 0 ? <View role="status" style={[styles.even, own.length > 0 ? { backgroundColor: colors.primaryContainer } : { borderWidth: 1, borderColor: colors.outlineVariant }]}>
      <SvgIcon shape={iconShapes.checkCircle} size={24} color={own.length > 0 ? colors.onPrimaryContainer : colors.primary} />
      <Text variant={own.length > 0 ? 'titleMedium' : 'bodyLarge'} style={[styles.center, own.length > 0 && [styles.evenText, { color: colors.onPrimaryContainer }]]}>{t("Siete in pari")}</Text>
    </View>
      : <InfoGroup rows={debts.map((debt) => <View key={`${debt.from}:${debt.to}`} style={styles.debt}>
        <Text variant="bodyLarge" style={styles.grow}>{debtText(group, debt, t, formatAmount)}</Text>
        <Button mode="contained-tonal" disabled={!canWrite || settling !== null} onPress={() => void settle(debt)} accessibilityLabel={t("Salda: {p0}", { p0: debtText(group, debt, t, formatAmount) })}>{t("Salda")}</Button>
      </View>)} />}
    {error && <Text variant="bodyMedium" accessibilityRole="alert" style={{ color: colors.error }}>{t(error)}</Text>}
    {own.length === 0 ? <Text variant="bodyLarge" role="status" style={[muted, styles.center]}>{t("Nessuna spesa in questo gruppo.")}</Text>
      : <View role="list" accessibilityLabel={t("Spese del gruppo")}>
        {own.slice(0, visible).map((entry) => {
          const payer = personName(group, entry.payer_id, t);
          const settled = entry.kind === 'settlement';
          const title = settled ? t("Rimborso") : entry.description;
          const mine = ownShare(group, entry);
          // Only the day and who paid: the owner's part and the rest are one tap away, and in the name read aloud.
          const day = formatDate(entry.date, { day: 'numeric', month: 'short', ...(entry.date.slice(0, 4) === year ? {} : { year: 'numeric' }) });
          const paid = settled ? `${payer} → ${personName(group, entry.shares[0]!.person_id, t)}` : entry.payer_id === group.self_id ? t("Hai pagato tu") : t("Ha pagato {p0}", { p0: payer });
          const quota = settled ? null : mine === 0 ? t("Non partecipi") : t("Tua quota: {p0}", { p0: formatAmount(mine) });
          return <ListRow key={entry.id} outlined dense opens iconless={settled} icon={settled ? null : icons.get(entry.category_id ?? '') ?? null} title={title} subtitle={`${day} • ${paid}`}
            onPress={() => onOpen(entry)}
            pressLabel={t("Apri i dettagli di {p0}, {p1}", { p0: title, p1: [formatAmount(entry.amount_minor), formatDate(entry.date), paid, quota].filter(Boolean).join(', ') })}
            trailing={<Text variant="titleMedium" style={listRowStyles.amount}>{formatAmount(entry.amount_minor)}</Text>} />;
        })}
      </View>}
    {own.length > visible && <Button mode="outlined" onPress={() => setVisible(visible + pageSize)}>{t("Mostra altre spese")}</Button>}
  </ScreenLayer></Portal>;
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
  center: { textAlign: 'center' },
  // Settled is the answer the screen is opened for: in colour, as tall as a debt (26 December, on request).
  even: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 64, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: radius.group },
  evenText: { fontWeight: '700' },
  debt: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  grow: { flex: 1, minWidth: 0 },
  actions: { gap: spacing.sm },
  row: { flexDirection: 'row' },
  half: { flexGrow: 1, borderRadius: radius.pill },
});
