import { seriesLabel } from './seriesLabel';
import { useI18n } from '../../i18n/I18nProvider';
import { useId, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { Text, type MD3Theme } from 'react-native-paper';
import type { Breakdown, Series } from '../../domain/history';
import { chartPalette } from '../../theme/chartPalette';
import { spacing } from '../../theme/tokens';
import { useTextScale } from '../../theme/useTextScale';
import { donutMetrics, donutTotalMetrics } from './donutLayout';
import { useHaptics } from '../../components/Haptics';
import { entranceEasing, useChartEntrance } from './chartEntrance';

// Entrance (chartEntrance): the ring opens clockwise from 12 o'clock under a mask while the chart grows from 96%. The sweep
// eases in and out (on the decelerating entrance curve half the ring opened in the first 150 ms, then crawled).
const donutSweep = 1000;
const sweepEasing = 'cubic-bezier(0.4, 0, 0.2, 1)';
const donutScale = 0.96;

export type ChartColors = {
  series: readonly string[]; // 12 validated categorical slots, fixed order
  neutral: string; // "Senza categoria"
  surface: string;
  text: string;
  muted: string;
  grid: string;
  baseline: string;
};
export type ChartProps = {
  data: Breakdown;
  colors: ChartColors;
  active: number | null;
  onActive: (index: number | null) => void;
};

export function seriesColor(series: Series, colors: ChartColors): string {
  return series.slot === null ? colors.neutral : colors.series[series.slot] ?? colors.neutral;
}

function useWidth(): [number, (event: LayoutChangeEvent) => void] {
  const [width, setWidth] = useState(0);
  return [width, (event) => setWidth(Math.round(event.nativeEvent.layout.width))];
}

export const chartColorsOf = (theme: MD3Theme): ChartColors => ({
  series: theme.dark ? chartPalette.dark : chartPalette.light,
  neutral: theme.colors.outline,
  surface: theme.colors.background,
  text: theme.colors.onSurface,
  muted: theme.colors.onSurfaceVariant,
  grid: theme.colors.outlineVariant,
  baseline: theme.colors.outline,
});

// `totalLabel`: what the total in the hole refers to; a highlighted category takes its place. `equivalent`: the same amount in another
// currency (a trip), of a category or of the total (null).
export function DonutChart({ data, colors, active, onActive, totalLabel, equivalent }: ChartProps & { totalLabel: string; equivalent?: (key: string | null) => string }) {
  const { t, formatAmount } = useI18n();
  const [width, onLayout] = useWidth();
  // Hover is only a preview. A clicked/tapped selection belongs to the dashboard and survives pointer exit.
  const [hovered, setHovered] = useState<number | null>(null);
  const haptic = useHaptics(); // on selecting a part of the chart ("Vibrazione" in Settings)
  const highlighted = hovered ?? active;
  const focus = highlighted === null ? null : data.series[highlighted];
  const amount = focus ? formatAmount(focus.total) : '';
  const share = focus && data.total > 0 ? (focus.total / data.total) * 100 : 0;
  const caption = focus ? seriesLabel(focus, t) : '';
  const percent = `${share > 0 && share < 1 ? '<1' : Math.round(share)}%`;
  const textScale = useTextScale();
  const { size, outer, inner, centerSide, amountFontSize } = donutMetrics(width, amount, textScale);
  const totalAmount = formatAmount(data.total);
  const total = donutTotalMetrics(inner, totalAmount, textScale);
  const { entered, settled } = useChartEntrance(size > 0, donutSweep);
  // An id usable in `url(#…)` (React's ids contain colons).
  const maskId = `donut-sweep-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  // The mask is a stroke along the middle of the ring, wide enough to cover it, drawn from 0 to the whole circumference.
  const middle = (outer + inner) / 2;
  const circumference = 2 * Math.PI * middle;
  const segments: { d: string; color: string; full: boolean }[] = [];
  let angle = -Math.PI / 2;
  const point = (r: number, a: number) => `${outer + r * Math.cos(a)} ${outer + r * Math.sin(a)}`;
  for (const series of data.series) {
    // A single category is the whole ring: two circles with the even-odd rule (no start/end edge, so no seam at 12 o'clock).
    if (data.series.length === 1) {
      const circle = (r: number) => `M ${outer - r} ${outer} A ${r} ${r} 0 1 0 ${outer + r} ${outer} A ${r} ${r} 0 1 0 ${outer - r} ${outer} Z`;
      segments.push({ color: seriesColor(series, colors), d: `${circle(outer)} ${circle(inner)}`, full: true });
      continue;
    }
    // Full circle cannot be one SVG arc: draw a 99.99% sweep instead.
    const sweep = Math.min((series.total / data.total) * 2 * Math.PI, 2 * Math.PI - 0.0001);
    const end = angle + sweep;
    const large = sweep > Math.PI ? 1 : 0;
    segments.push({
      full: false,
      color: seriesColor(series, colors),
      d: `M ${point(outer, angle)} A ${outer} ${outer} 0 ${large} 1 ${point(outer, end)} `
        + `L ${point(inner, end)} A ${inner} ${inner} 0 ${large} 0 ${point(inner, angle)} Z`,
    });
    angle = end;
  }
  return (
    // Square from the first layout pass: a remount (new period) used to measure a width of 0 and collapse the chart for a frame.
    <View onLayout={onLayout} style={styles.center}>
      {size > 0 && (
        <View style={[{ position: 'relative', width: size, height: size }, !settled && {
          opacity: entered ? 1 : 0, transform: [{ scale: entered ? 1 : donutScale }],
          transitionProperty: 'opacity, transform', transitionDuration: `300ms, ${donutSweep}ms`, transitionTimingFunction: entranceEasing,
        } as ViewStyle]}>
        <svg width={size} height={size} role="group" aria-label={t("Grafico ad anello delle spese per categoria: {p0}, {p1}", { p0: focus ? amount : totalAmount, p1: focus ? caption + ' • ' + percent : t('totale') })}
          onPointerLeave={() => setHovered(null)}>
          {!settled && <defs><mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={size} height={size}>
            <circle cx={outer} cy={outer} r={middle} fill="none" stroke="#fff" strokeWidth={outer - inner + 8}
              strokeDasharray={circumference} strokeDashoffset={entered ? 0 : circumference} transform={`rotate(-90 ${outer} ${outer})`}
              style={{ transition: `stroke-dashoffset ${donutSweep}ms ${sweepEasing}` }} />
          </mask></defs>}
          <g mask={settled ? undefined : `url(#${maskId})`}>
          {segments.map((segment, index) => (
            <path key={index} role="button" tabIndex={0} aria-pressed={active === index}
              aria-label={seriesLabel(data.series[index]!, t) + ': ' + formatAmount(data.series[index]!.total)}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onActive(active === index ? null : index); } }}
              d={segment.d} fill={segment.color} fillRule={segment.full ? 'evenodd' : undefined} stroke={segment.full ? 'none' : colors.surface} strokeWidth={2}
              opacity={highlighted === null || highlighted === index ? 1 : 0.35} style={{ cursor: 'pointer', transition: 'opacity 150ms cubic-bezier(0.2, 0, 0, 1)' }}
              onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHovered(index); }}
              onPointerLeave={() => setHovered(null)}
              onClick={() => { haptic(); setHovered(null); onActive(active === index ? null : index); }} />
          ))}
          </g>
        </svg>
        {!focus && centerSide >= 64 && <View pointerEvents="none" style={[styles.caption, {
          width: total.width, height: centerSide, left: outer - total.width / 2, top: outer - centerSide / 2,
        }]}>
          <Text numberOfLines={1} style={[styles.captionText, { color: colors.muted, fontSize: 14, lineHeight: 18 }]}>{totalLabel}</Text>
          <Text numberOfLines={1} style={[styles.captionText, styles.total, { color: colors.text, fontSize: total.fontSize, lineHeight: total.fontSize * 1.2 }]}>{totalAmount}</Text>
          {equivalent && <Text numberOfLines={1} style={[styles.captionText, { color: colors.muted, fontSize: 14, lineHeight: 18 }]}>{equivalent(null)}</Text>}
        </View>}
        {focus && centerSide >= 64 && <View pointerEvents="none" accessibilityLiveRegion="polite" style={[styles.caption, {
          width: centerSide, height: centerSide, left: outer - centerSide / 2, top: outer - centerSide / 2,
        }]}>
          <Text numberOfLines={2} style={[styles.captionText, { color: colors.muted, fontSize: 14, lineHeight: 18 }]}>{caption}</Text>
          <Text numberOfLines={1} style={[styles.captionText, { color: colors.text, fontSize: Math.min(amountFontSize, 32), lineHeight: Math.min(amountFontSize, 32) * 1.3, fontWeight: '700' }]}>{amount}</Text>
          <Text style={[styles.captionText, { color: colors.muted, fontSize: 14, lineHeight: 18 }]}>{equivalent ? `${equivalent(focus.key)} · ${percent}` : percent}</Text>
        </View>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', width: '100%', aspectRatio: 1 },
  caption: { position: 'absolute', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, overflow: 'hidden' },
  total: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  captionText: { width: '100%', textAlign: 'center' },
});
