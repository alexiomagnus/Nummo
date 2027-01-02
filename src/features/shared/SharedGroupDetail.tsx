import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { Button } from '../../components/Button';
import { ListRow, listRowStyles } from '../../components/ListRow';
import { ScreenLayer } from '../../components/ScreenLayer';
import { ScreenActionsContext } from '../../components/screenActions';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import { civilToday } from '../../domain/policy';
import { ownShare, settlements, sharedBalances, sortSharedEntries, type SharedDebt, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { personTints, receivedTints } from '../../theme/palette';
import { radius, spacing } from '../../theme/tokens';
import { PrimaryAction, detailActions, outlinedActionContent, primaryActionLabel } from '../history/DetailScreen';
import { useDayName } from '../history/useDayName';
import { DebtCard } from './DebtCard';
import { PersonCircle } from './PersonTile';
import { PicturesContext } from './pictures';
import { SyncedBadge } from './SyncedBadge';
import { personName, repaymentText } from './sharedText';

const pageSize = 50;

// Screen of one group: who pays whom, with the settlement of each debt, then all its expenses and repayments, newest first. The month card
// with search and filters was here for a day (removed 26 December, on request).
// `access`: only a synced group has it, with the members or the way out. `onEdit`: name and deletion, left out for who cannot change them.
// No "Aggiungi" (2 January 2027, on request): an expense is split from Nuova spesa.
export function SharedGroupDetail({ access, group, entries, categories, canWrite, error, onSettle, onOpen, onEdit, onClose }: {
  access?: { label: string; open: () => void }; group: SyncedSharedGroup; entries: readonly SyncedSharedEntry[]; categories: readonly Category[]; canWrite: boolean; error: string | null;
  onSettle: (id: string, debt: SharedDebt) => Promise<boolean>; onOpen: (entry: SyncedSharedEntry) => void; onEdit?: () => void; onClose: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors, dark } = useTheme();
  const pictures = useContext(PicturesContext);
  const [visible, setVisible] = useState(pageSize);
  const own = useMemo(() => sortSharedEntries(entries.filter((e) => e.group_id === group.id)), [entries, group.id]);
  const debts = useMemo(() => settlements(sharedBalances(group, own)), [group, own]);
  const icons = useMemo(() => new Map(categories.map((c) => [c.id, c.icon])), [categories]);
  // "Segna pagato" records the whole debt at once (26 December, on request): the repayment can still be opened and changed from the list.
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
  const today = civilToday();
  // A synced group just created: nothing to split until somebody accepts the invitation.
  const alone = group.people.length === 0;
  // The rows shown, a block per day (26 December, on request: the date on every row was repeated).
  const days = useMemo(() => {
    const blocks: { date: string; entries: SyncedSharedEntry[] }[] = [];
    for (const entry of own.slice(0, visible)) {
      const last = blocks.at(-1);
      if (last?.date === entry.date) last.entries.push(entry); else blocks.push({ date: entry.date, entries: [entry] });
    }
    return blocks;
  }, [own, visible]);
  const dayName = useDayName(today);
  const muted = { color: colors.onSurfaceVariant };
  // The main action is on the right, as "Fatto" in "Dividi" (2 January 2027, on request).
  const footer = <ScreenActionsContext.Provider value><View style={styles.actions}>
    <View style={detailActions.line}>
      {access && <View style={[styles.row, detailActions.part]}><Button mode="outlined" style={styles.half} contentStyle={outlinedActionContent} labelStyle={primaryActionLabel} onPress={access.open}
        icon={({ size, color }) => <SvgIcon shape={iconShapes.users} size={size} color={color} />}>{access.label}</Button></View>}
      {onEdit && <PrimaryAction label={t("Modifica")} accessibilityLabel={t("Modifica {p0}", { p0: group.name })} icon={iconShapes.pencil} onPress={onEdit} style={detailActions.part} />}
    </View>
    {!canWrite && <Text variant="bodySmall" style={[muted, styles.center]}>{t("Le modifiche richiedono la connessione e dati sincronizzati.")}</Text>}
  </View></ScreenActionsContext.Provider>;
  return <Portal><ScreenLayer key={group.id} label={t("Dettagli di {p0}", { p0: group.name })} backLabel={t("Torna alle uscite")} onBack={onClose} onEscape={onClose} footer={footer}>
    <View style={styles.head}>
      {pictures && <View style={styles.faces}>{[group.self_id, ...group.people.map((p) => p.id)].map((id, index) => {
        const tint = personTints[Math.max(0, index - 1) % personTints.length]!;
        return <PersonCircle key={id} small person={id} name={personName(group, id, t)} background={index === 0 ? colors.primary : tint.background} label={index === 0 ? colors.onPrimary : tint.label} />;
      })}</View>}
      <Text variant="headlineSmall" accessibilityRole="header" aria-level={1} style={styles.center}>{group.name}</Text>
      {access && <SyncedBadge />}
      <Text variant="bodyMedium" style={[muted, styles.center]}>{[t("Tu"), ...group.people.map((p) => p.name)].join(', ')}</Text>
    </View>
    {alone ? <Text variant="bodyLarge" role="status" style={[muted, styles.center]}>{t("Per ora ci sei solo tu. Invita qualcuno per iniziare a dividere le spese.")}</Text>
      : debts.length === 0 ? <View role="status" style={[styles.even, { backgroundColor: colors.secondaryContainer }]}>
      <SvgIcon shape={iconShapes.checkCircle} size={20} color={colors.onSecondaryContainer} />
      <Text variant="labelLarge" style={{ color: colors.onSecondaryContainer }}>{t("Siete in pari")}</Text>
    </View>
      : <View role="list" style={styles.debts}>{debts.map((debt) => <DebtCard key={`${debt.from}:${debt.to}`} group={group} debt={debt} disabled={!canWrite || settling !== null} onSettle={() => void settle(debt)} />)}</View>}
    {error && <Text variant="bodyMedium" accessibilityRole="alert" style={{ color: colors.error }}>{t(error)}</Text>}
    {!alone && own.length === 0 && <Text variant="bodyLarge" role="status" style={[muted, styles.center]}>{t("Nessuna spesa in questo gruppo.")}</Text>}
    {days.map(({ date, entries: rows }) => <View key={date} style={styles.day}>
        <Text variant="titleSmall" accessibilityRole="header" aria-level={2} style={[styles.dayName, muted]}>{dayName(date)}</Text>
        <View role="list" accessibilityLabel={t("Spese del gruppo, {p0}", { p0: dayName(date) })}>{rows.map((entry) => {
          const paidBy = personName(group, entry.payer_id, t);
          const repayment = entry.kind === 'settlement' ? repaymentText(group, entry, t) : null;
          const title = repayment ? repayment.person : entry.description;
          const mine = ownShare(group, entry);
          // Only who paid: the day is above, the owner's part and the rest are one tap away, and in the name read aloud.
          const paid = repayment ? repayment.label : entry.payer_id === group.self_id ? t("Hai pagato tu") : t("Ha pagato {p0}", { p0: paidBy });
          const quota = repayment ? null : mine === 0 ? t("Non partecipi") : t("Tua quota: {p0}", { p0: formatAmount(mine) });
          const tint = repayment?.way === 'received' ? receivedTints[dark ? 'dark' : 'light'] : repayment?.way === 'given'
            ? { background: colors.secondaryContainer, label: colors.onSecondaryContainer } : { background: colors.surfaceVariant, label: colors.onSurfaceVariant };
          return <ListRow key={entry.id} outlined dense opens shape={repayment ? iconShapes.wallet : undefined} icon={repayment ? null : icons.get(entry.category_id ?? '') ?? null} title={title}
            subtitle={repayment ? undefined : paid}
            subtitleBelow={repayment && <View style={[styles.repayment, { backgroundColor: tint.background }]}><Text variant="labelMedium" numberOfLines={1} style={{ color: tint.label }}>{paid}</Text></View>}
            onPress={() => onOpen(entry)}
            pressLabel={t("Apri i dettagli di {p0}, {p1}", { p0: title, p1: [formatAmount(entry.amount_minor), formatDate(entry.date), paid, quota].filter(Boolean).join(', ') })}
            trailing={<Text variant="titleMedium" style={listRowStyles.amount}>{formatAmount(entry.amount_minor)}</Text>} />;
        })}</View>
      </View>)}
    {own.length > visible && <Button mode="outlined" onPress={() => setVisible(visible + pageSize)}>{t("Mostra altre spese")}</Button>}
  </ScreenLayer></Portal>;
}

const styles = StyleSheet.create({
  // The direction of a repayment, a small pill under the person's name (2 January 2027, on request).
  repayment: { alignSelf: 'flex-start', maxWidth: '100%', marginVertical: 2, paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill },
  head: { gap: spacing.xs },
  // Synced groups: everybody's picture above the names.
  faces: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  center: { textAlign: 'center' },
  // Settled: a small pill under the names, apart from the wide card of the month (26 December, on request).
  even: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: spacing.sm, minHeight: 40, paddingVertical: spacing.xs, paddingLeft: spacing.md, paddingRight: spacing.lg, borderRadius: radius.pill },
  debts: { gap: spacing.sm },
  day: { gap: spacing.sm },
  dayName: { paddingHorizontal: spacing.md },
  actions: { gap: spacing.sm },
  row: { flexDirection: 'row' },
  half: { flexGrow: 1, borderRadius: radius.pill },
});
