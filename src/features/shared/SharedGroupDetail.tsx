import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Portal, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { ListRow, listRowStyles } from '../../components/ListRow';
import { ScreenLayer } from '../../components/ScreenLayer';
import { ScreenActionsContext } from '../../components/screenActions';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import { ownShare, settlements, sharedBalances, sortSharedEntries, type SharedDebt, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing } from '../../theme/tokens';
import { InfoGroup, PrimaryAction, detailActions, outlinedActionContent } from '../history/DetailScreen';
import { debtText, personName } from './sharedText';

const pageSize = 50;

// Screen of one group: who owes whom, with the settlement of each debt, then its expenses and settlements, most recent first.
export function SharedGroupDetail({ group, entries, categories, canWrite, onAdd, onSettle, onOpen, onEdit, onClose }: {
  group: SyncedSharedGroup; entries: readonly SyncedSharedEntry[]; categories: readonly Category[]; canWrite: boolean;
  onAdd: () => void; onSettle: (debt: SharedDebt) => void; onOpen: (entry: SyncedSharedEntry) => void; onEdit: () => void; onClose: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const [visible, setVisible] = useState(pageSize);
  const own = useMemo(() => sortSharedEntries(entries.filter((e) => e.group_id === group.id)), [entries, group.id]);
  const debts = useMemo(() => settlements(sharedBalances(group, own)), [group, own]);
  const icons = useMemo(() => new Map(categories.map((c) => [c.id, c.icon])), [categories]);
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
    {debts.length === 0 ? <InfoGroup rows={[<View key="even" style={styles.debt}><SvgIcon shape={iconShapes.checkCircle} size={24} color={colors.primary} />
      <Text variant="bodyLarge" style={styles.grow}>{t("Siete in pari")}</Text></View>]} />
      : <InfoGroup rows={debts.map((debt) => <View key={`${debt.from}:${debt.to}`} style={styles.debt}>
        <Text variant="bodyLarge" style={styles.grow}>{debtText(group, debt, t, formatAmount)}</Text>
        <Button mode="contained-tonal" disabled={!canWrite} onPress={() => onSettle(debt)} accessibilityLabel={t("Salda: {p0}", { p0: debtText(group, debt, t, formatAmount) })}>{t("Salda")}</Button>
      </View>)} />}
    {own.length === 0 ? <Text variant="bodyLarge" role="status" style={[muted, styles.center]}>{t("Nessuna spesa in questo gruppo.")}</Text>
      : <View role="list" accessibilityLabel={t("Spese del gruppo")}>
        {own.slice(0, visible).map((entry) => {
          const payer = personName(group, entry.payer_id, t);
          const settled = entry.kind === 'settlement';
          const title = settled ? t("Rimborso") : entry.description;
          const mine = ownShare(group, entry);
          const subtitle = [formatDate(entry.date), settled ? `${payer} → ${personName(group, entry.shares[0]!.person_id, t)}`
            : entry.payer_id === group.self_id ? t("Hai pagato tu") : t("Ha pagato {p0}", { p0: payer })].join(' • ');
          const quota = settled ? null : mine === 0 ? t("Non partecipi") : t("Tua quota: {p0}", { p0: formatAmount(mine) });
          return <ListRow key={entry.id} outlined dense opens iconless={settled} icon={settled ? null : icons.get(entry.category_id ?? '') ?? null} title={title} subtitle={subtitle}
            subtitleBelow={quota && <Text variant="bodySmall" style={muted}>{quota}</Text>} onPress={() => onOpen(entry)}
            pressLabel={t("Apri i dettagli di {p0}, {p1}", { p0: title, p1: `${formatAmount(entry.amount_minor)}, ${subtitle}` })}
            trailing={<Text variant="titleMedium" style={listRowStyles.amount}>{formatAmount(entry.amount_minor)}</Text>} />;
        })}
      </View>}
    {own.length > visible && <Button mode="outlined" onPress={() => setVisible(visible + pageSize)}>{t("Mostra altre spese")}</Button>}
  </ScreenLayer></Portal>;
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
  center: { textAlign: 'center' },
  debt: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  grow: { flex: 1, minWidth: 0 },
  actions: { gap: spacing.sm },
  row: { flexDirection: 'row' },
  half: { flexGrow: 1, borderRadius: radius.pill },
});
