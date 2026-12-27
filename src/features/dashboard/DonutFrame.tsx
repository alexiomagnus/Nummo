import type { ReactNode } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { useI18n } from '../../i18n/I18nProvider';
import { groupGap, layout, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { categoryLegendRowHeight } from './CategoryLegend';
import { categoryChartEntryLimit, compactChartMaxSize, compactChartWidth } from './categoryPresentation';
import { donutMaxSize } from './donutLayout';

// Height left out of the donut's size for the hint or "Mostra transazioni" under it.
const wideDonutAction = spacing.sm + spacing.xs + layout.minTouch;
// On desktop the donut takes 85% of the height of a full legend, less its caption (23 December, on request: at full height it was too
// large), whatever the number of categories (24 December, on request: with few of them it shrank).
const wideDonutMaxSize =
  `calc(0.85 * max(clamp(280px, calc(100dvh - 480px), 520px), ${Math.min(donutMaxSize, categoryChartEntryLimit * categoryLegendRowHeight - wideDonutAction)}px))` as DimensionValue;

// The donut and what is under it, the same in Analisi and in the detail of a trip: the hint or, with a category selected, "Mostra transazioni".
// They take the same box, so the space before the legend is the same in both states.
export function DonutColumn({ onOpen, children }: { onOpen: (() => void) | null; children: ReactNode }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const wide = useSizeClass() === 'expanded';
  return <View style={[styles.column, wide && styles.columnWide]}>
    <DonutFrame>{children}</DonutFrame>
    <View style={[styles.action, wide && styles.actionWide]}>
      {onOpen ? <Button mode="text" onPress={onOpen}>{t('Mostra transazioni')}</Button>
        : <Text variant="bodyMedium" style={[styles.hint, { color: colors.onSurfaceVariant }]}>{t('Tocca una sezione per vedere i dettagli della categoria.')}</Text>}
    </View>
  </View>;
}

// The size of a donut on a page: the same in Analisi and in the detail of a trip (27 December, on request).
function DonutFrame({ children }: { children: ReactNode }) {
  const size = useSizeClass();
  const compact = size === 'compact';
  const wide = size === 'expanded';
  return <View style={{ width: compact ? compactChartWidth : '100%', maxWidth: compact ? compactChartMaxSize : wide ? wideDonutMaxSize : 400, alignSelf: 'center', marginVertical: wide ? 'auto' : 0 }}>
    {children}
  </View>;
}

const styles = StyleSheet.create({
  column: { minWidth: 0, gap: spacing.sm },
  // Most of the row goes to the chart (19 December, on request). As tall as the legend: the donut in the middle of the free space, its
  // caption on the line of the last row (23 December, on request).
  columnWide: { flex: 1.6, maxWidth: 1040, alignSelf: 'stretch' },
  // Clear space from the donut (plus the column gap), so the hint reads as a caption rather than part of the chart.
  action: { minHeight: layout.minTouch, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg },
  actionWide: { marginBottom: (categoryLegendRowHeight - groupGap - layout.minTouch) / 2 },
  hint: { textAlign: 'center' },
});
