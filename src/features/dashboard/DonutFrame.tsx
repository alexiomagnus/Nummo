import type { ReactNode } from 'react';
import { View, type DimensionValue } from 'react-native';
import { layout, spacing } from '../../theme/tokens';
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

// The size of a donut on a page: the same in Analisi and in the detail of a trip (27 December, on request).
export function DonutFrame({ children }: { children: ReactNode }) {
  const size = useSizeClass();
  const compact = size === 'compact';
  const wide = size === 'expanded';
  return <View style={{ width: compact ? compactChartWidth : '100%', maxWidth: compact ? compactChartMaxSize : wide ? wideDonutMaxSize : 400, alignSelf: 'center', marginVertical: wide ? 'auto' : 0 }}>
    {children}
  </View>;
}
