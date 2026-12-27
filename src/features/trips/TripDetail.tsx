import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { EmptyNote } from '../../components/EmptyNote';
import { ListRow, listRowStyles } from '../../components/ListRow';
import { MoreMenu, type MoreAction } from '../../components/MoreMenu';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import type { ExpenseRecord } from '../../domain/contract';
import { breakdownOver, otherCategoriesKey, type Occurrence } from '../../domain/history';
import { isUnderway, localAmount, tripPhase, tripTotals, type SyncedTrip } from '../../domain/trip';
import { ArchiveCurrency, useI18n } from '../../i18n/I18nProvider';
import { currencyName } from '../../i18n/translate';
import { glassSurface } from '../../theme/theme';
import { layout, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { CategoryLegend } from '../dashboard/CategoryLegend';
import { DonutChart, chartColorsOf } from '../dashboard/charts';
import { DonutFrame } from '../dashboard/DonutFrame';
import { categoryPresentation } from '../dashboard/categoryPresentation';
import { expenseCardId } from '../history/ExpenseDetail';
import { useDayName } from '../history/useDayName';
import { tripPlace, tripStatus, useMoney, useTripDates, type Money } from './tripText';

const pageSize = 50;
const byDay = (a: ExpenseRecord, b: ExpenseRecord) => b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);

// One trip, in the page of the menu (the navigation stays, so "Nuova spesa" is always there): its expenses in its currency, each with
// what it is worth in the archive's, and in a second tab where the money went.
export function TripDetail({ trip, expenses, occurrences, categories, today, canWrite, error, onBack, onOpen, onEdit, onArchive }: {
  trip: SyncedTrip; expenses: readonly ExpenseRecord[]; occurrences: readonly Occurrence[]; categories: readonly Category[]; today: string; canWrite: boolean; error: string | null;
  onBack: () => void; onOpen: (expenseId: string) => void; onEdit: () => void;
  // `conclude`: the trip also ends today.
  onArchive: (archived: boolean, conclude: boolean) => Promise<unknown>;
}) {
  const { t, language, currency: home } = useI18n();
  const { colors } = useTheme();
  const [view, setView] = useState<'expenses' | 'chart'>('expenses');
  const [busy, setBusy] = useState(false);
  const money = useMoney(trip.currency, home);
  const dates = useTripDates(today);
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
    <View style={styles.header}>
      <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} accessibilityRole="button" accessibilityLabel={t("Indietro")} onPress={onBack} style={styles.back}>
        <SvgIcon shape={iconShapes.arrowLeft} size={24} color={colors.onSurface} />
      </StateLayerPressable>
      <Text variant="headlineMedium" accessibilityRole="header" aria-level={1} style={styles.title}>{trip.name}</Text>
      <MoreMenu title={trip.name} actions={actions} />
    </View>
    {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    <View style={styles.head}>
      <Text variant="bodyMedium" style={[muted, styles.center]}>{[tripPlace(trip, language), dates(trip), tripStatus(trip, today, t)].filter(Boolean).join(' · ')}</Text>
      <Text variant="displaySmall" style={styles.total}>{money.local(totals.local)}</Text>
      {!money.same && <Text variant="titleMedium" style={[muted, styles.number]}>{`→ ${money.home(totals.home)}`}</Text>}
      {totals.atHome > 0 && <Text variant="bodySmall" style={[muted, styles.center]}>{t("Di cui {p0} pagati in {p1}", { p0: money.home(totals.atHome), p1: currencyName(home, language) })}</Text>}
    </View>
    {ended && <View style={[styles.banner, glassSurface(colors)]}>
      <Text variant="bodyMedium" style={styles.bannerText}>{t("Viaggio finito.")}</Text>
      <Button mode="contained-tonal" disabled={disabled} loading={busy} onPress={() => void archive(true)}>{t("Archivialo")}</Button>
    </View>}
    <SegmentedButtons label={t("Vista del viaggio")} value={view} onChange={setView}
      options={[{ value: 'expenses', label: t("Spese"), icon: iconShapes.list }, { value: 'chart', label: t("Analisi"), icon: iconShapes.chart }]} />
    {expenses.length === 0 ? <EmptyNote icon={iconShapes.compass} title={t("Nessuna spesa")} text={trip.archived ? undefined : t("Le spese che registri in Nuova spesa con questo viaggio compaiono qui.")} />
      : view === 'expenses' ? <TripExpenses trip={trip} expenses={expenses} categories={categories} today={today} money={money} home={home} onOpen={onOpen} />
        : <ArchiveCurrency currency={trip.currency}><TripChart trip={trip} expenses={expenses} occurrences={occurrences} categories={categories} money={money} home={home} /></ArchiveCurrency>}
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

const noOpen = () => {};
// `occurrences`: every expense of the archive, so a category has the colour it has in Analisi.
function TripChart({ trip, expenses, occurrences, categories, money, home }: Part & { occurrences: readonly Occurrence[] }) {
  const { t } = useI18n();
  const theme = useTheme();
  const wide = useSizeClass() === 'expanded';
  const [active, setActive] = useState<number | null>(null);
  const colors = useMemo(() => chartColorsOf(theme), [theme]);
  const { data, others, worth } = useMemo(() => {
    const ids = new Map(expenses.map((item) => [item.id, item]));
    const own = occurrences.filter((item) => ids.has(item.expenseId));
    const days = own.map((item) => item.date).sort();
    const bucket = [{ key: 'trip', label: trip.name, from: days[0] ?? trip.start_date, to: days.at(-1) ?? trip.start_date }];
    const shown = categoryPresentation(breakdownOver(own.map((item) => ({ ...item, amount_minor: localAmount(ids.get(item.expenseId)!, trip, home) })), categories, bucket, occurrences));
    const inHome = breakdownOver(own, categories, bucket, occurrences);
    const amounts = new Map<string | null, number>(inHome.series.map((series) => [series.key, series.total]));
    amounts.set(otherCategoriesKey, shown.others.reduce((sum, series) => sum + (amounts.get(series.key) ?? 0), 0));
    amounts.set(null, inHome.total);
    return { ...shown, worth: amounts };
  }, [expenses, occurrences, categories, trip, home]);
  const equivalent = money.same ? undefined : (key: string | null) => `→ ${money.home(worth.get(key) ?? 0)}`;
  const chart = <View style={[styles.chart, wide && styles.chartWide]}>
    <DonutFrame><DonutChart data={data} colors={colors} active={active} onActive={setActive} totalLabel={t("Totale")} equivalent={equivalent} /></DonutFrame>
  </View>;
  return <CategoryLegend series={data.series} others={others} categories={categories} total={data.total} colors={colors} active={active} onActive={setActive} onOpen={noOpen} chart={chart} wide={wide} equivalent={equivalent} />;
}

const styles = StyleSheet.create({
  root: { gap: layout.sectionGap },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 48 },
  back: { width: layout.minTouch, height: layout.minTouch, marginLeft: -spacing.md, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, minWidth: 0, fontWeight: '700' },
  head: { alignItems: 'center', gap: spacing.xs },
  center: { textAlign: 'center' },
  total: { fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'center' },
  number: { fontVariant: ['tabular-nums'] },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radius.group, paddingLeft: spacing.lg, paddingRight: spacing.sm, paddingVertical: spacing.sm },
  bannerText: { flex: 1, minWidth: 0 },
  days: { gap: spacing.xl },
  day: { gap: spacing.sm },
  dayName: { paddingHorizontal: spacing.md },
  amounts: { alignItems: 'flex-end' },
  chart: { alignItems: 'center' },
  chartWide: { flex: 1.6, minWidth: 0, maxWidth: 1040 },
});
