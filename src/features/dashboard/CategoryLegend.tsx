import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useReducedMotion } from '../../theme/useSizeClass';
import { useHaptics } from '../../components/Haptics';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import type { Category } from '../../domain/category';
import { SnowPile } from '../../components/SnowPile';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { selectionFill } from '../../theme/motion';
import { useI18n } from '../../i18n/I18nProvider';
import { otherCategoriesKey, type Series } from '../../domain/history';
import { groupGap, radius, spacing } from '../../theme/tokens';
import { categoryPercent } from './categoryPresentation';
import { seriesColor, type ChartColors } from './charts';
import { seriesLabel } from './seriesLabel';

type Props = { series: readonly Series[]; others: readonly Series[]; categories: readonly Category[]; total: number; colors: ChartColors;
  active: number | null; onActive: (index: number | null) => void; onOpen: (key: string) => void; chart: ReactNode; wide: boolean;
  // The same amount in another currency, before the share (a trip).
  equivalent?: (key: string) => string };

// From the top of a row to the next one beside the chart: the chart's height follows it (Dashboard).
export const categoryLegendRowHeight = 56;

const detailId = 'dashboard-other-categories';

// Two columns only when each keeps room for name, amount and share side by side.
const twoColumnsFrom = 720;
// Column-major split: the first column holds the largest categories, the order reads down then across.
function columnsOf<T>(items: readonly T[], count: number): T[][] {
  const size = Math.ceil(items.length / count);
  return Array.from({ length: count }, (_, i) => items.slice(i * size, (i + 1) * size)).filter((column) => column.length > 0);
}

export function CategoryLegend({ series, others, categories, total, colors, active, onActive, onOpen, chart, wide, equivalent }: Props) {
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [width, setWidth] = useState(0);
  const showDetails = expanded && others.length > 0;
  const icons = useMemo(() => new Map(categories.map((category) => [category.id, category.icon] as const)), [categories]);

  useEffect(() => {
    if (!wide || !showDetails) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(detailId)?.scrollIntoView?.({ block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [wide, showDetails, reducedMotion]);

  return <View style={styles.legend} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
    <View style={[styles.overview, wide && styles.overviewWide]}>
      {chart}
      <View style={wide && styles.seriesWide}><View {...{ dataSet: { glassGroup: 'true' } }}><View role="list" accessibilityLabel={t('Legenda: categorie, importi e percentuali')}>
        {series.map((item, index) => {
          const disclosure = item.key === otherCategoriesKey && others.length > 0;
          return <LegendRow key={item.key} item={item} icon={icons.get(item.key) ?? null} colors={colors} total={total}
            index={index} selected={active === index} onActive={onActive} onToggle={disclosure ? setExpanded : undefined}
            expanded={disclosure ? showDetails : undefined} dense={wide} equivalent={equivalent} />;
        })}
      </View></View>
        {/* The first card of Analisi: the chart above has none (26 December, on request). */}
        <SnowPile radius={radius.group} />
      </View>
    </View>
    {showDetails && <View nativeID={detailId} role="list" accessibilityLabel={t('Categorie incluse in Altre')} style={styles.table}>
      {columnsOf(others, wide && width >= twoColumnsFrom ? 2 : 1).map((column, i) => <View key={i} {...{ dataSet: { glassGroup: 'true' } }} style={styles.column}>
        {column.map((item) => <LegendRow key={item.key} item={item} icon={icons.get(item.key) ?? null}
          colors={colors} total={total} onOpen={onOpen} dense={wide} equivalent={equivalent} />)}
      </View>)}
    </View>}
  </View>;
}

// A card per category (26 December, on request, chosen among six drawings; from the same day at every width): its colour, the key to
// the chart, as a stripe on the left, the whole name, the amount over its share. `dense`: beside the chart, where ten rows align with it.
type RowProps = { item: Series; icon: Category['icon'] | null; colors: ChartColors; total: number;
  dense: boolean; index?: number; selected?: boolean; expanded?: boolean; onActive?: (index: number | null) => void;
  onToggle?: (expanded: boolean) => void; onOpen?: (key: string) => void; equivalent?: Props['equivalent'] };

const LegendRow = memo(function LegendRow({ item, icon, colors, total, dense, index, selected, expanded, onActive, onToggle, onOpen, equivalent }: RowProps) {
  const { t, formatAmount } = useI18n();
  const theme = useTheme();
  const haptic = useHaptics();
  const name = seriesLabel(item, t);
  const percent = categoryPercent(item.total, total), share = equivalent ? `${equivalent(item.key)} · ${percent}` : percent;
  return <View nativeID={selected !== undefined ? `dashboard-category-${item.key}` : undefined} role="listitem">
    <StateLayerPressable role="button" layerColor={theme.colors.onSurface} radius={0}
      onPress={() => {
        haptic();
        if (index === undefined) onOpen?.(item.key);
        else {
          // "Altre categorie" opens and is selected, then closes and is deselected (24 December, on request: it stayed selected).
          onToggle?.(!expanded);
          onActive?.((onToggle ? expanded : selected) ? null : index);
        }
      }} aria-pressed={expanded === undefined ? selected : undefined}
      aria-expanded={expanded} aria-controls={expanded ? detailId : undefined}
      accessibilityLabel={`${name}: ${formatAmount(item.total)}, ${share}`}
      style={[styles.row, dense && styles.dense, selected && { backgroundColor: theme.colors.primaryContainer }, selectionFill]}>
      <View style={[styles.stripe, { backgroundColor: seriesColor(item, colors) }]} />
      <View style={styles.icon}>{icon && <CategoryGlyph icon={icon} size={24} color={theme.colors.onSurfaceVariant} />}</View>
      <Text variant="bodyMedium" style={styles.name}>{name}</Text>
      {expanded !== undefined && <SvgIcon shape={expanded ? iconShapes.chevronUp : iconShapes.chevronDown} size={22} color={theme.colors.onSurface} />}
      <View>
        <Text variant="bodyMedium" style={[styles.number, styles.amount]}>{formatAmount(item.total)}</Text>
        <Text variant="bodySmall" style={[styles.number, { color: selected ? theme.colors.onPrimaryContainer : theme.colors.onSurfaceVariant }]}>{share}</Text>
      </View>
    </StateLayerPressable>
  </View>;
});

const styles = StyleSheet.create({
  legend: { gap: spacing.lg, minWidth: 0 },
  overview: { gap: spacing.lg },
  overviewWide: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl },
  // Beside the chart: from a readable name (narrow windows) to a long one with swatch, icon, amount and share (wide ones);
  // the rest of the row goes to the chart. A little wider since 23 December (on request; it was 1 : 1.6, 320 to 480): longer names fit.
  seriesWide: { flex: 1.2, minWidth: 340, maxWidth: 540 },
  // The card draws the corners and clips the stripe (GlobalStyle, `data-glass-group`).
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingLeft: spacing.xs + spacing.lg, paddingRight: spacing.md, paddingVertical: spacing.sm },
  // With the border and the gap, one row every `categoryLegendRowHeight`; a name on two lines fits.
  dense: { minHeight: categoryLegendRowHeight - groupGap - 2, paddingVertical: spacing.xs },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 6 },
  table: { flexDirection: 'row', alignItems: 'flex-start', columnGap: spacing.xxl },
  column: { flex: 1, minWidth: 0, gap: groupGap },
  name: { flex: 1, minWidth: 0 },
  amount: { fontWeight: '600' },
  icon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  number: { fontVariant: ['tabular-nums'], textAlign: 'right' },
});
