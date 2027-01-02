import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { BackHeader } from '../../components/BackHeader';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyNote } from '../../components/EmptyNote';
import { ListRow, listRowStyles } from '../../components/ListRow';
import { MoreMenu, type MoreAction } from '../../components/MoreMenu';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import type { ExpenseRecord } from '../../domain/contract';
import type { Fund } from '../../domain/funds';
import { breakdownOver, otherCategoriesKey, uncategorizedKey, type Occurrence } from '../../domain/history';
import { isUnderway, localAmount, tripDays, tripPhase, tripTotals, type SyncedTrip } from '../../domain/trip';
import { ArchiveCurrency, useI18n } from '../../i18n/I18nProvider';
import { currencyName } from '../../i18n/translate';
import { glassSurface } from '../../theme/theme';
import { layout, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { CategoryLegend } from '../dashboard/CategoryLegend';
import { DonutChart, chartColorsOf } from '../dashboard/charts';
import { DonutColumn } from '../dashboard/DonutFrame';
import { TransactionDetails, type TransactionActions } from '../dashboard/TransactionDetails';
import { seriesLabel } from '../dashboard/seriesLabel';
import { TimeChart } from '../dashboard/TimeChart';
import { categoryPresentation } from '../dashboard/categoryPresentation';
import { expenseCardId } from '../history/ExpenseDetail';
import { useDayName } from '../history/useDayName';
import { tripPlace, tripStatus, useMoney, useTripDates, type Money } from './tripText';

const pageSize = 50;
const byDay = (a: ExpenseRecord, b: ExpenseRecord) => b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);

// One trip, in the page of the menu (the navigation stays, so "Nuova spesa" is always there): its expenses in its currency, each with
// what it is worth in the archive's, and in a second tab where the money went.
export function TripDetail({ trip, expenses, occurrences, categories, funds, today, showTrend, canWrite, error, actions: transactions, onBack, onOpen, onEdit, onArchive }: {
  trip: SyncedTrip; expenses: readonly ExpenseRecord[]; occurrences: readonly Occurrence[]; categories: readonly Category[]; funds: readonly Fund[]; today: string; canWrite: boolean;
  // "Mostra andamento del tempo", the same switch as Analisi.
  showTrend: boolean; error: string | null;
  actions: TransactionActions; onBack: () => void; onOpen: (expenseId: string) => void; onEdit: () => void;
  // `conclude`: the trip also ends today.
  onArchive: (archived: boolean, conclude: boolean) => Promise<unknown>;
}) {
  const { t, language, currency: home } = useI18n();
  const { colors } = useTheme();
  const [view, setView] = useState<'expenses' | 'chart'>('expenses');
  const [busy, setBusy] = useState(false);
  const money = useMoney(trip.currency, home);
  const dates = useTripDates(today), shortDates = useTripDates(today, true);
  const totals = useMemo(() => tripTotals(expenses, trip, home), [expenses, trip, home]);
  const muted = { color: colors.onSurfaceVariant };
  const underway = isUnderway(trip, today);
  const ended = tripPhase(trip, today).kind === 'ended';
  const archive = async (archived: boolean, conclude = false) => { if (busy) return; setBusy(true); try { await onArchive(archived, conclude); } finally { setBusy(false); } };
  const disabled = !canWrite || busy;
  const actions: MoreAction[] = [{ icon: iconShapes.pencil, label: t("Modifica viaggio"), disabled, onPress: onEdit },
    trip.archived ? { icon: iconShapes.rotateCcw, label: t("Ripristina viaggio"), disabled, onPress: () => void archive(false) }
      : underway ? { icon: iconShapes.flag, label: t("Concludi viaggio"), disabled, onPress: () => void archive(true, true) }
        : { icon: iconShapes.archive, label: t("Archivia"), disabled, onPress: () => void archive(true) }];
  return <View style={styles.root}>
    <BackHeader title={trip.name} onBack={onBack} action={<MoreMenu title={trip.name} actions={actions} />} />
    {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    <SegmentedButtons label={t("Vista del viaggio")} value={view} onChange={setView}
      options={[{ value: 'expenses', label: t("Spese"), icon: iconShapes.list }, { value: 'chart', label: t("Analisi"), icon: iconShapes.chart }]} />
    {/* The total in a card (27 December, chosen among six drawings); in Analisi it is in the hole of the donut. */}
    {view === 'expenses' ? <View style={[styles.summary, glassSurface(colors)]}>
      <View aria-hidden style={[styles.tile, { backgroundColor: colors.primaryContainer }]}><SvgIcon shape={iconShapes.compass} size={24} color={colors.onPrimaryContainer} /></View>
      {/* A long amount goes under the texts instead of squeezing them. */}
      <View style={styles.summaryBody}>
        <View style={styles.words}>
          <Text variant="titleMedium" style={styles.strong}>{t("Totale")}</Text>
          <Text variant="bodySmall" style={muted}>{[tripPlace(trip, language), shortDates(trip), tripStatus(trip, today, t)].filter(Boolean).join(' · ')}</Text>
          {totals.atHome > 0 && <Text variant="bodySmall" style={muted}>{t("Di cui {p0} pagati in {p1}", { p0: money.home(totals.atHome), p1: currencyName(home, language) })}</Text>}
        </View>
        <View style={styles.totals}>
          <Text variant="headlineSmall" style={[styles.total, { color: colors.primary }]}>{money.local(expenses.length ? totals.local : 0)}</Text>
          {!money.same && expenses.length > 0 && <Text variant="bodyMedium" style={[muted, styles.number]}>{`→ ${money.home(totals.home)}`}</Text>}
        </View>
      </View>
    </View> : <Text variant="bodyMedium" style={[muted, styles.center]}>{[tripPlace(trip, language), dates(trip), tripStatus(trip, today, t)].filter(Boolean).join(' · ')}</Text>}
    {ended && <View style={[styles.banner, glassSurface(colors)]}>
      <Text variant="bodyMedium" style={styles.bannerText}>{t("Viaggio finito.")}</Text>
      <Button mode="contained-tonal" disabled={disabled} loading={busy} onPress={() => void archive(true)}>{t("Archivialo")}</Button>
    </View>}
    {expenses.length === 0 ? <EmptyNote icon={iconShapes.compass} title={t("Nessuna spesa")} text={trip.archived ? undefined : t("Le spese che registri in Nuova spesa con questo viaggio compaiono qui.")} />
      : view === 'expenses' ? <TripExpenses trip={trip} expenses={expenses} categories={categories} today={today} money={money} home={home} onOpen={onOpen} />
        : <ArchiveCurrency currency={trip.currency}><TripChart actions={transactions} trip={trip} expenses={expenses} occurrences={occurrences} categories={categories} funds={funds} money={money} home={home} today={today} showTrend={showTrend} /></ArchiveCurrency>}
  </View>;
}

type Part = { trip: SyncedTrip; expenses: readonly ExpenseRecord[]; categories: readonly Category[]; money: Money; home: SyncedTrip['currency'] };

function TripExpenses({ trip, expenses, categories, today, money, home, onOpen }: Part & { today: string; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [visible, setVisible] = useState(pageSize);
  const dayName = useDayName(today);
  const icons = useMemo(() => new Map(categories.map((c) => [c.id, c.icon])), [categories]);
  const labels = useMemo(() => new Map(categories.map((c) => [c.id, c.label])), [categories]);
  const days = useMemo(() => {
    const blocks: { date: string; items: ExpenseRecord[] }[] = [];
    for (const item of [...expenses].sort(byDay).slice(0, visible)) {
      const last = blocks.at(-1);
      if (last?.date === item.expense_date) last.items.push(item); else blocks.push({ date: item.expense_date, items: [item] });
    }
    return blocks;
  }, [expenses, visible]);
  const muted = { color: colors.onSurfaceVariant };
  return <View style={styles.days}>
    {days.map(({ date, items }) => <View key={date} style={styles.day}>
      <Text variant="titleSmall" accessibilityRole="header" aria-level={2} style={[styles.dayName, muted]}>{dayName(date)}</Text>
      <View role="list" accessibilityLabel={t("Spese del viaggio, {p0}", { p0: dayName(date) })}>{items.map((item) => {
        const local = money.local(localAmount(item, trip, home)), atHome = money.home(item.amount_minor);
        return <ListRow key={item.id} nativeID={expenseCardId(item.id)} outlined dense opens icon={icons.get(item.category_id ?? '') ?? null} title={item.description} subtitle={labels.get(item.category_id ?? '') ?? t("Senza categoria")}
          onPress={() => onOpen(item.id)} pressLabel={t("Apri i dettagli di {p0}, {p1}", { p0: item.description, p1: money.same ? atHome : `${local}, ${atHome}` })}
          trailing={<View style={styles.amounts}>
            <Text variant="titleMedium" style={listRowStyles.amount}>{local}</Text>
            {!money.same && <Text variant="bodySmall" style={[muted, styles.number]}>{atHome}</Text>}
          </View>} />;
      })}</View>
    </View>)}
    {expenses.length > visible && <Button mode="outlined" onPress={() => setVisible(visible + pageSize)}>{t("Mostra altre spese")}</Button>}
  </View>;
}

// `occurrences`: every expense of the archive, so a category has the colour it has in Analisi.
function TripChart({ trip, expenses, occurrences, categories, funds, money, home, today, showTrend, actions }: Part & { actions: TransactionActions; occurrences: readonly Occurrence[]; funds: readonly Fund[]; today: string; showTrend: boolean }) {
  const { t } = useI18n();
  const theme = useTheme();
  const wide = useSizeClass() === 'expanded';
  const [active, setActive] = useState<number | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const colors = useMemo(() => chartColorsOf(theme), [theme]);
  const { data, others, worth, trend, local, atHome } = useMemo(() => {
    const ids = new Map(expenses.map((item) => [item.id, item]));
    const own = occurrences.filter((item) => ids.has(item.expenseId));
    const days = own.map((item) => item.date).sort();
    const bucket = [{ key: 'trip', label: trip.name, from: days[0] ?? trip.start_date, to: days.at(-1) ?? trip.start_date }];
    const local = own.map((item) => ({ ...item, amount_minor: localAmount(ids.get(item.expenseId)!, trip, home) }));
    const shown = categoryPresentation(breakdownOver(local, categories, bucket, occurrences));
    const inHome = breakdownOver(own, categories, bucket, occurrences);
    const amounts = new Map<string | null, number>(inHome.series.map((series) => [series.key, series.total]));
    amounts.set(otherCategoriesKey, shown.others.reduce((sum, series) => sum + (amounts.get(series.key) ?? 0), 0));
    amounts.set(null, inHome.total);
    return { ...shown, worth: amounts, trend: tripDays(local, trip, today), local, atHome: new Map(own.map((item) => [item.key, item.amount_minor])) };
  }, [expenses, occurrences, categories, trip, home, today]);
  const equivalent = money.same ? undefined : (key: string | null) => `→ ${money.home(worth.get(key) ?? 0)}`;
  // "Mostra transazioni", as in Analisi: those of a category, or of every one inside "Altre categorie".
  const detail = useMemo(() => {
    const series = opened === null ? undefined : data.series.find((item) => item.key === opened) ?? others.find((item) => item.key === opened);
    if (!series) return null;
    const known = new Set(categories.map((category) => category.id));
    const keys = new Set(series.key === otherCategoriesKey ? others.map((item) => item.key) : [series.key]);
    return { title: seriesLabel(series, t), items: local.filter((item) => keys.has(item.category_id && known.has(item.category_id) ? item.category_id : uncategorizedKey)) };
  }, [opened, data, others, local, categories, t]);
  const worthOf = useCallback((items: readonly Occurrence[]) => `→ ${money.home(items.reduce((sum, item) => sum + (atHome.get(item.key) ?? 0), 0))}`, [money, atHome]);
  const chart = <DonutColumn onOpen={active === null || !data.series[active] ? null : () => setOpened(data.series[active]!.key)}>
    <DonutChart data={data} colors={colors} active={active} onActive={setActive} totalLabel={t("Totale")} equivalent={equivalent} />
  </DonutColumn>;
  return <>
    <CategoryLegend series={data.series} others={others} categories={categories} total={data.total} colors={colors} active={active} onActive={setActive} onOpen={setOpened} chart={chart} wide={wide} equivalent={equivalent} />
    {showTrend && <Card glass><TimeChart days={trend} /></Card>}
    {detail && <TransactionDetails {...detail} actions={actions} categories={categories} funds={funds} equivalent={money.same ? undefined : worthOf} onClose={() => setOpened(null)} />}
  </>;
}

const styles = StyleSheet.create({
  root: { gap: layout.sectionGap },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.group },
  tile: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  summaryBody: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, rowGap: spacing.xs },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 120, minWidth: 0, gap: 2 },
  strong: { fontWeight: '600' },
  totals: { alignItems: 'flex-end', marginLeft: 'auto' },
  center: { textAlign: 'center' },
  total: { fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'right' },
  number: { fontVariant: ['tabular-nums'] },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radius.pill, paddingLeft: spacing.xl, paddingRight: spacing.sm, paddingVertical: spacing.sm },
  bannerText: { flex: 1, minWidth: 0 },
  days: { gap: spacing.xl },
  day: { gap: spacing.sm },
  dayName: { paddingHorizontal: spacing.md },
  amounts: { alignItems: 'flex-end' },
});
