import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Portal, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { ListRow, listRowStyles } from '../../components/ListRow';
import { MenuSelect } from '../../components/MenuSelect';
import { ScreenLayer } from '../../components/ScreenLayer';
import { ScreenActionsContext } from '../../components/screenActions';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { SearchField } from '../../components/TextField';
import type { Category } from '../../domain/category';
import { monthOf, type Month } from '../../domain/funds';
import { sortLabels, sortOptions, type SortOption } from '../../domain/history';
import { clipToLength, searchPolicy, todayInRome } from '../../domain/policy';
import { ownShare, settlements, sharedBalances, sortSharedEntries, type SharedDebt, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { searchShared, sharedKinds, sharedMonths, type SharedKind } from '../../domain/sharedSearch';
import { useI18n } from '../../i18n/I18nProvider';
import { receivedTints } from '../../theme/palette';
import { radius, spacing } from '../../theme/tokens';
import { InfoGroup, PrimaryAction, detailActions, outlinedActionContent, primaryActionLabel } from '../history/DetailScreen';
import { EmptyHistoryResults, FiltersPanel } from '../history/FiltersButton';
import { MonthSearchCard } from '../history/MonthSearchCard';
import { useDayName } from '../history/useDayName';
import { debtText, personName, repaymentText } from './sharedText';

const pageSize = 50;
const ALL = 'all';
const kindLabels: Record<SharedKind, string> = { all: 'Tutto', expense: 'Spese', settlement: 'Rimborsi' };
const kindIcons: Record<SharedKind, string> = { all: iconShapes.list, expense: iconShapes.euro, settlement: iconShapes.swap };
const sortIcons: Record<SortOption, string> = { 'date-desc': iconShapes.sortNewest, 'date-asc': iconShapes.sortOldest, 'amount-desc': iconShapes.sortAmountHigh, 'amount-asc': iconShapes.sortAmountLow };

// Screen of one group: who owes whom, with the settlement of each debt, then its expenses and settlements by month,
// with the search and the filters of Uscite → Spese (26 December, on request). The debts always count every month.
export function SharedGroupDetail({ group, entries, categories, canWrite, error, onAdd, onSettle, onOpen, onEdit, onClose }: {
  group: SyncedSharedGroup; entries: readonly SyncedSharedEntry[]; categories: readonly Category[]; canWrite: boolean; error: string | null;
  onAdd: () => void; onSettle: (id: string, debt: SharedDebt) => Promise<boolean>; onOpen: (entry: SyncedSharedEntry) => void; onEdit: () => void; onClose: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors, dark } = useTheme();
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
  const today = todayInRome();
  const [month, setMonth] = useState<Month>(() => monthOf(today));
  const [query, setQuery] = useState('');
  const searched = useDeferredValue(query);
  const [kind, setKind] = useState<SharedKind>('all');
  const [payerChoice, setPayer] = useState(ALL);
  const [categoryChoice, setCategory] = useState(ALL);
  const [sort, setSort] = useState<SortOption>('date-desc');
  // A person or a category removed meanwhile no longer filters.
  const payer = payerChoice === group.self_id || group.people.some((p) => p.id === payerChoice) ? payerChoice : ALL;
  const category = categories.find((c) => c.id === categoryChoice);
  const limits = useMemo(() => sharedMonths(own, today), [own, today]);
  const { rows: found, monthTotal, total } = useMemo(() => searchShared(own, { month, search: searched, kind, payerId: payer === ALL ? null : payer, categoryId: category?.id ?? null, sort },
    (entry) => entry.kind === 'settlement' ? t("Rimborso") : entry.description), [own, month, searched, kind, payer, category, sort, t]);
  const searching = searched.trim() !== '';
  const byDate = sort === 'date-desc' || sort === 'date-asc';
  const active = [kind !== 'all', payer !== ALL, category !== undefined, sort !== 'date-desc'].filter(Boolean).length;
  const choose = <T,>(set: (value: T) => void) => (value: T) => { set(value); setVisible(pageSize); };
  const choiceIcon = (shape: string) => <SvgIcon shape={shape} size={20} color={colors.onSurfaceVariant} />;
  const filters = <FiltersPanel joined active={active} onReset={() => { setKind('all'); setPayer(ALL); setCategory(ALL); setSort('date-desc'); setVisible(pageSize); }}
    card={(button, open) => <MonthSearchCard open={open} month={month} onMonth={choose(setMonth)} first={limits.first} last={limits.last < month ? month : limits.last} today={today} total={monthTotal}>
      <SearchField plain label={t("Cerca per nome")} shortLabel={t("Cerca")} value={query} style={styles.grow}
        onChange={(value) => { setQuery(clipToLength(value, searchPolicy.maxQueryLength)); setVisible(pageSize); }} />{button}
    </MonthSearchCard>}>
    <MenuSelect panel label={t("Mostra")} icon={iconShapes.list} value={kind} onChange={choose(setKind)} row={{ title: t("Mostra"), icon: iconShapes.list, useOptionIcon: true, changed: kind !== 'all' }}
      options={sharedKinds.map((value) => ({ value, label: t(kindLabels[value]), icon: choiceIcon(kindIcons[value]) }))} />
    <MenuSelect panel label={t("Chi ha pagato")} icon={iconShapes.user} value={payer} onChange={choose(setPayer)} row={{ title: t("Chi ha pagato"), icon: iconShapes.user, useOptionIcon: true, changed: payer !== ALL }}
      options={[{ value: ALL, label: t("Tutti"), icon: choiceIcon(iconShapes.users) },
        ...[group.self_id, ...group.people.map((p) => p.id)].map((value) => ({ value, label: personName(group, value, t), icon: choiceIcon(iconShapes.user) }))]} />
    <MenuSelect panel whole label={t("Categoria")} icon={iconShapes.tag} value={category?.id ?? ALL} onChange={choose(setCategory)} row={{ title: t("Categoria"), icon: iconShapes.tag, useOptionIcon: true, changed: category !== undefined }}
      options={[{ value: ALL, label: t("Tutte"), icon: choiceIcon(iconShapes.tag) },
        ...categories.map((c) => ({ value: c.id, label: c.label, icon: c.icon ? <CategoryGlyph icon={c.icon} size={20} /> : undefined }))]} />
    <MenuSelect panel label={t("Ordina")} icon={iconShapes.sort} value={sort} onChange={choose(setSort)} row={{ title: t("Ordina"), icon: iconShapes.sort, useOptionIcon: true, changed: sort !== 'date-desc' }}
      options={sortOptions.map((value) => ({ value, label: t(sortLabels[value]), icon: choiceIcon(sortIcons[value]) }))} />
  </FiltersPanel>;
  const count = found.length === 1 ? t("1 risultato") : t("{p0} risultati", { p0: found.length });
  // The rows shown, a block per day (26 December, on request: the date on every row was repeated).
  // By amount the days would be scattered: one block, with the date back on each row.
  const days = useMemo(() => {
    const blocks: { date: string | null; entries: SyncedSharedEntry[] }[] = [];
    for (const entry of found.slice(0, visible)) {
      const last = blocks.at(-1), date = byDate ? entry.date : null;
      if (last?.date === date) last.entries.push(entry); else blocks.push({ date, entries: [entry] });
    }
    return blocks;
  }, [found, visible, byDate]);
  const dayName = useDayName(today);
  const muted = { color: colors.onSurfaceVariant };
  const footer = <ScreenActionsContext.Provider value><View style={styles.actions}>
    <View style={detailActions.line}>
      <PrimaryAction label={t("Aggiungi")} accessibilityLabel={t("Aggiungi spesa")} icon={iconShapes.plus} onPress={onAdd} style={detailActions.part} />
      <View style={[styles.row, detailActions.part]}><Button mode="outlined" style={styles.half} contentStyle={outlinedActionContent} labelStyle={primaryActionLabel} onPress={onEdit} accessibilityLabel={t("Modifica {p0}", { p0: group.name })}
        icon={({ size, color }) => <SvgIcon shape={iconShapes.pencil} size={size} color={color} />}>{t("Modifica")}</Button></View>
    </View>
    {!canWrite && <Text variant="bodySmall" style={[muted, styles.center]}>{t("Le modifiche richiedono la connessione e dati sincronizzati.")}</Text>}
  </View></ScreenActionsContext.Provider>;
  return <Portal><ScreenLayer key={group.id} label={t("Dettagli di {p0}", { p0: group.name })} backLabel={t("Torna alle uscite")} onBack={onClose} onEscape={onClose} footer={footer}>
    <View style={styles.head}>
      <Text variant="headlineSmall" accessibilityRole="header" aria-level={1} style={styles.center}>{group.name}</Text>
      <Text variant="bodyMedium" style={[muted, styles.center]}>{[t("Tu"), ...group.people.map((p) => p.name)].join(', ')}</Text>
    </View>
    {debts.length === 0 ? <View role="status" style={[styles.even, { backgroundColor: colors.secondaryContainer }]}>
      <SvgIcon shape={iconShapes.checkCircle} size={20} color={colors.onSecondaryContainer} />
      <Text variant="labelLarge" style={{ color: colors.onSecondaryContainer }}>{t("Siete in pari")}</Text>
    </View>
      : <InfoGroup rows={debts.map((debt) => <View key={`${debt.from}:${debt.to}`} style={styles.debt}>
        <Text variant="bodyLarge" style={styles.grow}>{debtText(group, debt, t, formatAmount)}</Text>
        <Button mode="contained-tonal" disabled={!canWrite || settling !== null} onPress={() => void settle(debt)} accessibilityLabel={t("Salda: {p0}", { p0: debtText(group, debt, t, formatAmount) })}>{t("Salda")}</Button>
      </View>)} />}
    {error && <Text variant="bodyMedium" accessibilityRole="alert" style={{ color: colors.error }}>{t(error)}</Text>}
    {own.length === 0 ? <Text variant="bodyLarge" role="status" style={[muted, styles.center]}>{t("Nessuna spesa in questo gruppo.")}</Text>
      : <>
        {filters}
        {searching && found.length > 0 && <Text variant="bodyMedium" role="group" accessibilityLabel={t("Totale: {p0}, {p1}", { p0: formatAmount(total), p1: count })} style={muted}>
          {count}{' • '}<Text variant="bodyMedium" style={[styles.strong, { color: colors.onSurface }]}>{formatAmount(total)}</Text></Text>}
        {found.length === 0 && (searching || active > 0 ? <EmptyHistoryResults search message={t("Nessun risultato.")} hint={t("Prova con altre parole o cambia i filtri.")} />
          : <EmptyHistoryResults message={t("Nessuna spesa in questo mese.")} hint={t("Scegli un altro mese o registra una nuova spesa.")} />)}
      </>}
    {days.map(({ date, entries: rows }) => <View key={date ?? 'amount'} style={styles.day}>
        {date && <Text variant="titleSmall" accessibilityRole="header" aria-level={2} style={[styles.dayName, muted]}>{dayName(date)}</Text>}
        <View role="list" accessibilityLabel={t("Spese del gruppo, {p0}", { p0: date ? dayName(date) : t(sortLabels[sort]) })}>{rows.map((entry) => {
          const paidBy = personName(group, entry.payer_id, t);
          const repayment = entry.kind === 'settlement' ? repaymentText(group, entry, t) : null;
          const title = repayment ? repayment.person : entry.description;
          const mine = ownShare(group, entry);
          // Only who paid: the day is above, the owner's part and the rest are one tap away, and in the name read aloud.
          const paid = repayment ? repayment.label : entry.payer_id === group.self_id ? t("Hai pagato tu") : t("Ha pagato {p0}", { p0: paidBy });
          const quota = repayment ? null : mine === 0 ? t("Non partecipi") : t("Tua quota: {p0}", { p0: formatAmount(mine) });
          const tint = repayment?.way === 'received' ? receivedTints[dark ? 'dark' : 'light'] : repayment?.way === 'given'
            ? { background: colors.secondaryContainer, label: colors.onSecondaryContainer } : { background: colors.surfaceVariant, label: colors.onSurfaceVariant };
          const shortDate = date ? null : formatDate(entry.date, { day: 'numeric', month: 'short', ...(entry.date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });
          return <ListRow key={entry.id} outlined dense opens iconless={repayment !== null} icon={repayment ? null : icons.get(entry.category_id ?? '') ?? null} title={title}
            subtitle={repayment ? shortDate ?? undefined : [shortDate, paid].filter(Boolean).join(' • ')}
            subtitleExtra={repayment && <View style={[styles.repayment, { backgroundColor: tint.background }]}><Text variant="labelMedium" numberOfLines={1} style={{ color: tint.label }}>{paid}</Text></View>}
            onPress={() => onOpen(entry)}
            pressLabel={t("Apri i dettagli di {p0}, {p1}", { p0: title, p1: [formatAmount(entry.amount_minor), formatDate(entry.date), paid, quota].filter(Boolean).join(', ') })}
            trailing={<Text variant="titleMedium" style={listRowStyles.amount}>{formatAmount(entry.amount_minor)}</Text>} />;
        })}</View>
      </View>)}
    {found.length > visible && <Button mode="outlined" onPress={() => setVisible(visible + pageSize)}>{t("Mostra altre spese")}</Button>}
  </ScreenLayer></Portal>;
}

const styles = StyleSheet.create({
  // The direction of a repayment, a small pill under the person's name.
  repayment: { flexShrink: 1, minWidth: 0, marginVertical: 2, paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill },
  head: { gap: spacing.xs },
  center: { textAlign: 'center' },
  // Settled: a small pill under the names, apart from the wide card of the month (26 December, on request).
  even: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: spacing.sm, minHeight: 40, paddingVertical: spacing.xs, paddingLeft: spacing.md, paddingRight: spacing.lg, borderRadius: radius.pill },
  debt: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  strong: { fontWeight: '600' },
  grow: { flex: 1, minWidth: 0 },
  day: { gap: spacing.sm },
  dayName: { paddingHorizontal: spacing.md },
  actions: { gap: spacing.sm },
  row: { flexDirection: 'row' },
  half: { flexGrow: 1, borderRadius: radius.pill },
});
