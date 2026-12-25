import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useReducedMotion } from '../../theme/useSizeClass';
import { useHaptics } from '../../components/Haptics';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import type { Category } from '../../domain/category';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { selectionFill } from '../../theme/motion';
import { useI18n } from '../../i18n/I18nProvider';
import { otherCategoriesKey, type Series } from '../../domain/history';
import { radius, spacing } from '../../theme/tokens';
import { categoryPercent } from './categoryPresentation';
import { seriesColor, type ChartColors } from './charts';
import { seriesLabel } from './seriesLabel';

type Props = { series: readonly Series[]; others: readonly Series[]; categories: readonly Category[]; total: number; colors: ChartColors;
  active: number | null; onActive: (index: number | null) => void; onOpen: (key: string) => void; chart: ReactNode; wide: boolean };

export const categoryLegendRowHeight = 56;

const detailId = 'dashboard-other-categories';

// Two columns only when each keeps room for name, amount and share side by side.
const twoColumnsFrom = 720;
// Column-major split: the first column holds the largest categories, the order reads down then across.
function columnsOf<T>(items: readonly T[], count: number): T[][] {
  const size = Math.ceil(items.length / count);
  return Array.from({ length: count }, (_, i) => items.slice(i * size, (i + 1) * size)).filter((column) => column.length > 0);
}

export function CategoryLegend({ series, others, categories, total, colors, active, onActive, onOpen, chart, wide }: Props) {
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
      <View role="list" accessibilityLabel={t('Legenda: categorie, importi e percentuali')}
        style={wide && styles.seriesWide}>
        {series.map((item, index) => {
          const disclosure = item.key === otherCategoriesKey && others.length > 0;
          return <LegendRow key={item.key} item={item} icon={icons.get(item.key) ?? null} colors={colors} total={total}
            index={index} selected={active === index} onActive={onActive} onToggle={disclosure ? setExpanded : undefined}
            expanded={disclosure ? showDetails : undefined} />;
        })}
      </View>
    </View>
    {showDetails && <View nativeID={detailId} role="list" accessibilityLabel={t('Categorie incluse in Altre')} style={styles.table}>
      {columnsOf(others, wide && width >= twoColumnsFrom ? 2 : 1).map((column, i) => <View key={i} style={styles.column}>
        {column.map((item) => <LegendRow key={item.key} item={item} icon={icons.get(item.key) ?? null}
          colors={colors} total={total} onOpen={onOpen} />)}
      </View>)}
    </View>}
  </View>;
}

type RowProps = { item: Series; icon: Category['icon'] | null; colors: ChartColors; total: number;
  index?: number; selected?: boolean; expanded?: boolean; onActive?: (index: number | null) => void;
  onToggle?: (expanded: boolean) => void; onOpen?: (key: string) => void };

const LegendRow = memo(function LegendRow({ item, icon, colors, total, index, selected, expanded, onActive, onToggle, onOpen }: RowProps) {
  const { t, formatAmount } = useI18n();
  const theme = useTheme();
  const haptic = useHaptics();
  const share = <View style={[styles.sharePill, { backgroundColor: theme.colors.secondaryContainer }]}>
    <Text variant="labelMedium" style={[styles.number, { color: theme.colors.onSecondaryContainer }]}>{categoryPercent(item.total, total)}</Text>
  </View>;
  return <View nativeID={selected !== undefined ? `dashboard-category-${item.key}` : undefined} role="listitem">
    <StateLayerPressable role="button" layerColor={theme.colors.onSurface} radius={rowCorner}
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
      accessibilityLabel={`${seriesLabel(item, t)}: ${formatAmount(item.total)}, ${categoryPercent(item.total, total)}`}
      style={[styles.row, selected && { backgroundColor: theme.colors.primaryContainer }, selectionFill]}>
      {/* The category's colour as a small square (the key to the chart) and its icon, with no coloured tile around the icon
          (user's request, 27 November). A series without an icon keeps the square alone. */}
      <View style={[styles.swatch, { backgroundColor: seriesColor(item, colors) }]} />
      <View style={styles.icon}>{icon && <CategoryGlyph icon={icon} size={24} color={theme.colors.onSurfaceVariant} />}</View>
      <View style={styles.figures}>
      <View style={styles.name}>
        <Text variant="bodyMedium" numberOfLines={1} style={styles.label}>{seriesLabel(item, t)}</Text>
      {expanded !== undefined && <SvgIcon shape={expanded ? iconShapes.chevronUp : iconShapes.chevronDown}
        size={22} color={theme.colors.onSurface} />}
      </View>
      <Text variant="bodyMedium" style={[styles.number, styles.amount]}>{formatAmount(item.total)}</Text>
      </View>
      {share}
    </StateLayerPressable>
  </View>;
});

// Rows have no box around them: their own rounded corner for the hover layer and the selected fill.
const rowCorner = radius.group - spacing.sm;

const styles = StyleSheet.create({
  legend: { gap: spacing.lg, minWidth: 0 },
  overview: { gap: spacing.lg },
  overviewWide: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl },
  // Beside the chart: from a readable name (narrow windows) to a long one with swatch, icon, amount and share (wide ones);
  // the rest of the row goes to the chart. A little wider since 23 December (on request; it was 1 : 1.6, 320 to 480): longer names fit.
  seriesWide: { flex: 1.2, minWidth: 340, maxWidth: 540 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: categoryLegendRowHeight,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: rowCorner },
  table: { flexDirection: 'row', alignItems: 'flex-start', columnGap: spacing.xxl },
  column: { flex: 1, minWidth: 0 },
  sharePill: { flexShrink: 0, minWidth: 48, alignItems: 'center', borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  // Name and amount on one line; where they do not fit, the amount goes under the name instead of cutting it.
  figures: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md },
  name: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  label: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0 },
  amount: { flexShrink: 0 },
  swatch: { width: 14, height: 14, borderRadius: 3 },
  icon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  number: { fontVariant: ['tabular-nums'], textAlign: 'right' },
});
