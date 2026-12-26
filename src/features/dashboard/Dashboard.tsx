import { useI18n } from '../../i18n/I18nProvider';
import { memo, useCallback, useMemo, useState } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import { IconButton, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { chartTypes, type ChartType, type DashboardPreferences } from '../settings/preferences';
import { useHaptics } from '../../components/Haptics';
import { Card } from '../../components/Card';
import { MenuSelect } from '../../components/MenuSelect';
import { SnowPile } from '../../components/SnowPile';
import { EmptyNote } from '../../components/EmptyNote';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { TipNote } from '../../components/TipNote';
import { groupGap, layout, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import type { Category } from '../../domain/category';
import { breakdown, effectiveFundFilter, filterByFund, allFunds, noFund, bucketsFor, isSteppablePeriod, periodChoices, periodLabels, type Breakdown, type Occurrence, type Period, type Series } from '../../domain/history';
import type { Fund } from '../../domain/funds';
import { FundFilter } from '../funds/FundFilter';
import { FiltersPanel } from '../history/FiltersButton';
import { defaultPreferences } from '../settings/preferences';
import { StepBar } from '../history/MonthBar';
import { todayInRome } from '../../domain/policy';
import { BarChart } from './BarChart';
import { dashboardInsights } from './insights';
import { TransactionDetails } from './TransactionDetails';
import { TimeChart } from './TimeChart';
import { seriesLabel } from './seriesLabel';
import { otherCategoriesKey, uncategorizedKey } from '../../domain/history';
import { BlockChart } from './BlockChart';
import { DonutChart, type ChartColors } from './charts';
import { donutMaxSize } from './donutLayout';
import { categoryChartEntryLimit, categoryPresentation, categoryPercent as percent, compactChartMaxSize, compactChartWidth } from './categoryPresentation';
import { chartPalette } from '../../theme/chartPalette';
import { CategoryLegend, categoryLegendRowHeight } from './CategoryLegend';

const chartLabels: Record<ChartType, string> = { donut: 'Ciambella', blocks: 'Blocchi', bars: 'Barre' };
const chartIcons: Record<ChartType, string> = { donut: iconShapes.donut, bars: iconShapes.bars, blocks: iconShapes.blocks };
// An icon for each choice of Periodo (user's request, 24 November).
const periodIcons: Record<Period, string> = { week: iconShapes.calendarWeek, month: iconShapes.calendarToday, 'calendar-year': iconShapes.calendarYear, 'previous-month': iconShapes.calendarPrevious, quarter: iconShapes.calendarQuarter, year: iconShapes.calendarYear };

// Existing validated 12-colour palette (shared with the funds); slots come from `categoryColorSlots` (distinct up to 12 used categories); labels disambiguate repeats beyond that.
const palette = chartPalette;

type Props = { occurrences: readonly Occurrence[]; categories: readonly Category[]; funds: readonly Fund[];
  preferences: DashboardPreferences; onChangePreferences: (change: Partial<DashboardPreferences>) => void;
};

export const Dashboard = memo(DashboardView);

function DashboardView({ occurrences: all, categories, funds, preferences, onChangePreferences }: Props) {
  const { t, formatAmount, formatDate } = useI18n();
  const theme = useTheme();
  const haptic = useHaptics();
  const size = useSizeClass();
  const compact = size === 'compact';
  // Desktop windows (≥ 1024 dp, 29 November, on request): period bar beside the total, and the legend beside the chart, so the
  // categories are on the first screen instead of below a half-visible donut.
  const wide = size === 'expanded';
  // One row (chart, period, "Filtri") only where it also holds a readable month; below it the period has a row of its own.
  const [headWidth, setHeadWidth] = useState<number | null>(null);
  const oneRow = headWidth === null ? wide : headWidth >= oneRowFrom;
  const { dashboardChart: chart, dashboardPeriod: period } = preferences;
  // The "Fondo" filter (when the setting is on and there are funds): every figure of the page follows the chosen fund.
  const [fundChoice, setFundChoice] = useState(allFunds);
  // Steps back from the current week, month or year (0 = the current one; never forward), reset when the period changes.
  const [offset, setOffset] = useState(0);
  const fundFilterShown = funds.length > 0;
  const fundFilter = fundFilterShown ? effectiveFundFilter(fundChoice, funds.map((fund) => fund.id)) : allFunds;
  const selectedFund = funds.find((fund) => fund.id === fundFilter);
  const occurrences = useMemo(() => filterByFund(all, fundFilter), [all, fundFilter]);
  const [detail, setDetail] = useState<{ title: string; items: readonly Occurrence[] } | null>(null);
  const steppable = isSteppablePeriod(period);
  // Filters away from their defaults (the fund and the period; the chart is a way of showing the data, not a filter): the number on "Filtri" and the reach of "Azzera filtri".
  const activeFilters = (fundFilter !== allFunds ? 1 : 0) + (period !== defaultPreferences.dashboardPeriod ? 1 : 0);
  const source = useMemo(() => breakdown(occurrences, categories, period, todayInRome(), steppable ? offset : 0), [occurrences, categories, period, offset, steppable]);
  const { data, others } = useMemo(() => categoryPresentation(source), [source]);
  const insights = useMemo(() => dashboardInsights(source, occurrences, categories, todayInRome()), [source, occurrences, categories]);
  const blockCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (chart !== 'blocks' || !wide) return counts;
    for (const item of insights.current) {
      const key = insights.keyOf(item);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    if (others.length) {
      counts.set(otherCategoriesKey, others.reduce((sum, item) => sum + (counts.get(item.key) ?? 0), 0));
    }
    return counts;
  }, [chart, wide, insights, others]);
  // Stable while the data does not change: the chart and legend below are memoised and must not re-render with the page.
  const openCategory = useCallback((key: string) => {
    const series = data.series.find(item => item.key === key) ?? source.series.find(item => item.key === key);
    const keys = key === otherCategoriesKey ? new Set(others.map(item => item.key)) : new Set([key]);
    setDetail({ title: series ? seriesLabel(series, t) : t('Senza categoria'),
      items: insights.current.filter(item => keys.has(insights.keyOf(item))) });
  }, [data, source, others, insights, t]);
  const colors: ChartColors = useMemo(() => ({
    series: theme.dark ? palette.dark : palette.light,
    neutral: theme.colors.outline,
    surface: theme.colors.background,
    text: theme.colors.onSurface,
    muted: theme.colors.onSurfaceVariant,
    grid: theme.colors.outlineVariant,
    baseline: theme.colors.outline,
  }), [theme]);
  const muted = { color: theme.colors.onSurfaceVariant };

  // A new period or fund starts without a selected category: the chart section is keyed on both (below).
  const changePeriod = (value: Period | '') => { if (value) { setOffset(0); onChangePreferences({ dashboardPeriod: value }); } };
  const changeChart = (value: ChartType) => {
    if (value === chart) return;
    haptic();
    onChangePreferences({ dashboardChart: value });
  };
  const changeFund = (value: string) => { setFundChoice(value); };

  const fundSelect = fundFilterShown && <FundFilter funds={funds} value={fundFilter} onChange={changeFund} large={false} grouped />;
  // A screen of their own at every size (MenuSelect `panel`, ChoiceScreen), each choice with its icon.
  const choiceIcon = (shape: string) => <SvgIcon shape={shape} size={20} color={theme.colors.onSurfaceVariant} />;
  const periodSelect = <MenuSelect panel label={t("Periodo")} icon={iconShapes.calendar} value={period} row={{ title: t("Periodo"), icon: iconShapes.calendar, changed: period !== defaultPreferences.dashboardPeriod }}
    onChange={(value) => changePeriod(value)} options={periodChoices.map((value) => ({ value, label: t(periodLabels[value]), icon: choiceIcon(periodIcons[value]) }))} />;

  // Before 4 December the period could be one without steps ("Ultimi 3 mesi"): saved ones keep their name and dates.
  const periodBar = steppable ? <PeriodStepper period={period} offset={offset} onOffset={setOffset} occurrences={occurrences} />
    : <View style={styles.fixedPeriod}>
      <Text variant="titleLarge">{t(periodLabels[period])}</Text>
      <Text variant="labelLarge" style={muted}>{formatDate(insights.from)} – {formatDate(insights.to)}</Text>
    </View>;
  // The chart type is a view of the data, not a filter: three icons, always there.
  const chartSwitch = <View style={styles.chartSwitch} accessibilityRole="radiogroup" accessibilityLabel={t("Grafico")}>
    {chartTypes.map((value) => <IconButton key={value} mode={value === chart ? 'contained-tonal' : 'outlined'} size={22} accessibilityRole="radio"
      tabIndex={value === chart ? 0 : -1} aria-checked={value === chart} accessibilityLabel={t(chartLabels[value])} onPress={() => changeChart(value)}
      icon={({ size, color }) => <SvgIcon shape={chartIcons[value]} size={size} color={color} />} />)}
  </View>;
  // What the total refers to: the chosen fund, otherwise everything.
  const totalLabel = fundFilter === noFund ? t("Senza fondo") : selectedFund?.name ?? t("Totale");
  return (
    <View style={styles.layout}>
      {/* No card and no written total (26 December, on request, chosen among six drawings): only the period and the controls, so the
          chart rises; the total is in the hole of the donut, or above the bars and the blocks. */}
      <View onLayout={(event) => setHeadWidth(event.nativeEvent.layout.width)}>
        <FiltersPanel active={activeFilters}
          onReset={() => { setFundChoice(allFunds); setOffset(0); onChangePreferences({ dashboardPeriod: defaultPreferences.dashboardPeriod }); }}
          card={(button) => <View style={styles.head}>
            {!oneRow && periodBar}
            <View style={styles.controls}>
              <View style={styles.side}>{chartSwitch}</View>
              {oneRow && <View style={styles.period}>{periodBar}</View>}
              <View style={[styles.side, styles.sideEnd]}>{button}</View>
            </View>
          </View>}>
          {fundSelect}{periodSelect}
        </FiltersPanel>
      </View>

      {source.count === 0 ? <EmptyNote icon={iconShapes.chart} title={t('Nessuna spesa in questo periodo.')} text={t("Scegli un altro periodo o registra una nuova spesa.")} /> :
        <Card>
          {chart !== 'donut' && <View style={styles.total}>
            <Text variant="bodyMedium" numberOfLines={1} style={muted}>{totalLabel}</Text>
            <Text variant="headlineLarge" style={styles.totalAmount}>{formatAmount(source.total)}</Text>
          </View>}
          {chart === 'bars' ? <BarChart rows={insights.rows} total={source.total} categories={categories} colors={colors} onOpen={openCategory} /> :
            <CategoryChart key={`${period}|${offset}|${fundFilter}`} chart={chart} data={data} others={others} blockCounts={blockCounts} categories={categories} colors={colors}
              compact={compact} wide={wide} onOpen={openCategory} totalLabel={totalLabel} />}
        </Card>}
      {preferences.dashboardTrend && <View>
        <Card glass><TimeChart key={`${period}|${offset}`} days={insights.days} /></Card>
        {/* The first card when the period is empty; otherwise the snow is on the first category (CategoryLegend, BarChart). */}
        {source.count === 0 && <SnowPile radius={radius.group} />}
      </View>}
      <TipNote id="funds.income-split" icon={iconShapes.wallet}
        text={t("La regola 65/20/15 suggerisce di suddividere le entrate in tre parti: 65% per le necessità, 20% per i desideri e 15% per i risparmi.")} />
      {detail && <TransactionDetails {...detail} categories={categories} funds={funds} onClose={() => setDetail(null)} />}

    </View>
  );
}

type CategoryChartProps = { chart: 'donut' | 'blocks'; data: Breakdown; others: readonly Series[]; categories: readonly Category[];
  blockCounts: ReadonlyMap<string, number>; colors: ChartColors; compact: boolean; wide: boolean; onOpen: (key: string) => void; totalLabel: string };

// Donut or blocks with their legend. The selected category lives here, not in the page: a tap re-renders only the chart and
// the legend, not the filters, the summary and the daily trend (a whole-page render per tap made quick switching lag).
const CategoryChart = memo(function CategoryChart({ chart, data, others, categories, blockCounts, colors, compact, wide, onOpen, totalLabel }: CategoryChartProps) {
  const { t } = useI18n();
  const theme = useTheme();
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const activeIndex = data.series.findIndex((series) => series.key === activeKey);
  const active = activeIndex < 0 ? null : activeIndex;
  const setActive = useCallback((index: number | null) => setActiveKey(index === null ? null : data.series[index]?.key ?? null), [data]);
  const muted = { color: theme.colors.onSurfaceVariant };
  const donutHint = t('Tocca una sezione per vedere i dettagli della categoria.');
  const alignWithLegend = wide && data.series.some((series) => series.key === uncategorizedKey);
  const chartContent = chart === 'blocks' ? (
    <View style={wide && [styles.chartColWide, styles.blocksColWide]}>
      <BlockChart counts={blockCounts} compact={compact} stretchDetails={wide}
        legendAlignment={alignWithLegend ? {
          height: data.series.length * categoryLegendRowHeight - groupGap,
          detailHeight: 3 * categoryLegendRowHeight - groupGap,
        } : undefined}
        maxHeight={wide ? wideChartHeight : undefined} data={data} colors={colors} active={active} onActive={setActive} percent={percent} onOpen={onOpen} />
    </View>
  ) : (
    <View style={[styles.chartCol, wide && styles.chartColWide, wide && styles.donutColWide]}>
      <View style={{ width: compact ? compactChartWidth : '100%', maxWidth: compact ? compactChartMaxSize : wide ? wideDonutMaxSize : 400, alignSelf: 'center', marginVertical: wide ? 'auto' : 0 }}>
        <DonutChart data={data} colors={colors} active={active} onActive={setActive} totalLabel={totalLabel} />
      </View>
      {/* The hint and "Mostra transazioni" take the same box, so the space before the legend is the same in both states. */}
      <View style={[styles.donutAction, wide && styles.donutActionWide]}>
        {active !== null ? <Button mode="text" onPress={() => onOpen(data.series[active]!.key)}>{t('Mostra transazioni')}</Button>
          : <Text variant="bodyMedium" style={[muted, styles.donutHintBelow]}>{donutHint}</Text>}
      </View>
    </View>
  );
  return <CategoryLegend key={chart} series={data.series} others={others} categories={categories} total={data.total}
    colors={colors} active={active} onActive={setActive} onOpen={onOpen} chart={chartContent} wide={wide} />;
});

// Narrowest row for the chart icons, the phone-sized bar with a long month (380, StepBar) and "Filtri".
const oneRowFrom = 740;
// Height of the blocks beside the legend on a desktop window.
const wideChartHeight = 410;
// Height left out of the donut's size for the hint or "Mostra transazioni" under it.
const wideDonutAction = spacing.sm + spacing.xs + layout.minTouch;
// On desktop the donut takes 85% of the height of a full legend, less its caption (23 December, on request: at full height it was too
// large), whatever the number of categories (24 December, on request: with few of them it shrank).
const wideDonutMaxSize =
  `calc(0.85 * max(clamp(280px, calc(100dvh - 480px), 520px), ${Math.min(donutMaxSize, categoryChartEntryLimit * categoryLegendRowHeight - wideDonutAction)}px))` as DimensionValue;

const styles = StyleSheet.create({
  layout: { gap: layout.sectionGap },
  // Most of the row goes to the chart (19 December, on request): the legend keeps only the width its rows need (CategoryLegend).
  chartColWide: { flex: 1.6, minWidth: 0, maxWidth: 1040 },
  blocksColWide: { alignSelf: 'stretch' },
  // As tall as the legend: the donut in the middle of the free space, its caption on the line of the last row (23 December, on request).
  donutColWide: { alignSelf: 'stretch' },
  // Clear space from the donut (plus the column gap), so the hint reads as a caption rather than part of the chart.
  donutHintBelow: { textAlign: 'center' },
  donutAction: { minHeight: layout.minTouch, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg },
  donutActionWide: { marginBottom: (categoryLegendRowHeight - groupGap - layout.minTouch) / 2 },
  chartCol: { minWidth: 0, gap: spacing.sm },
  head: { gap: spacing.sm },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  // Equal sides, so the period stays in the middle of the page.
  side: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  sideEnd: { alignItems: 'flex-end' },
  period: { flex: 2.2, minWidth: 380 },
  fixedPeriod: { alignItems: 'center' },
  total: { alignItems: 'center' },
  totalAmount: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  chartSwitch: { flexDirection: 'row', flexShrink: 0 },
});

// "< periodo >" bar of Analisi for the week, the month and the year (4 December, on request): back through the periods that hold data,
// never past the current one.
function PeriodStepper({ period, offset, onOffset, occurrences }: { period: Period; offset: number; onOffset: (offset: number) => void; occurrences: readonly Occurrence[] }) {
  const { t, formatDate } = useI18n();
  const today = todayInRome();
  const buckets = bucketsFor(period, today, offset);
  const from = buckets[0]!.from;
  const to = buckets[buckets.length - 1]!.to;
  const earliest = useMemo(() => occurrences.reduce((min, item) => (item.date < min ? item.date : min), today), [occurrences, today]);
  // The week fits the title without the year ("23 – 29 nov", "30 nov – 6 dic"); the year goes in the line under it.
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  const title = period === 'week' ? `${sameMonth ? String(Number(from.slice(8))) : formatDate(from, { day: 'numeric', month: 'short' })} – ${formatDate(to, { day: 'numeric', month: 'short' })}`
    : period === 'month' ? formatDate(from, { month: 'long', year: 'numeric' }) : from.slice(0, 4);
  const current = offset === 0;
  const kind = period === 'week' ? (current ? 'Settimana in corso' : 'Settimana conclusa') : period === 'month' ? (current ? 'Mese in corso' : 'Mese concluso')
    : (current ? 'Anno in corso' : 'Anno concluso');
  const year = from.slice(0, 4) === to.slice(0, 4) ? from.slice(0, 4) : `${from.slice(0, 4)}–${to.slice(0, 4)}`;
  const status = period === 'week' ? `${t(kind)} • ${year}` : t(kind);
  return <StepBar title={title} shortTitle={period === 'month' ? formatDate(from, { month: 'short', year: 'numeric' }) : undefined} status={status} canPrevious={bucketsFor(period, today, offset - 1)[bucketsFor(period, today, offset - 1).length - 1]!.to >= earliest}
    canNext={!current} onPrevious={() => onOffset(offset - 1)} onNext={() => onOffset(offset + 1)}
    previousLabel={t("Periodo precedente")} nextLabel={t("Periodo successivo")} onToday={current ? undefined : () => onOffset(0)} />;
}
