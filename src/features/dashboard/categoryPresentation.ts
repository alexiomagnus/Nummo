import { otherCategoriesKey, uncategorizedKey, type Breakdown, type Series } from '../../domain/history.ts';
import { treemap, type Rect } from './treemap.ts';

// Donut and blocks group categories to keep their charts readable.
export const categoryChartEntryLimit = 10;
export function categoryPresentation(source: Breakdown): { data: Breakdown; others: Series[] } {
  const ranked = source.series.filter((series) => series.total > 0)
    .sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
  if (ranked.length <= categoryChartEntryLimit) return { data: { ...source, series: ranked }, others: [] };
  const uncategorized = ranked.find((series) => series.key === uncategorizedKey);
  const named = ranked.filter((series) => series.key !== uncategorizedKey);
  const keep = categoryChartEntryLimit - 1 - (uncategorized ? 1 : 0);
  const others = named.slice(keep);
  const group: Series = {
    key: otherCategoriesKey, label: 'Altre categorie', slot: null,
    total: others.reduce((sum, series) => sum + series.total, 0),
    values: source.buckets.map((_, index) => others.reduce((sum, series) => sum + series.values[index]!, 0)),
  };
  return { data: { ...source, series: [...named.slice(0, keep), ...(uncategorized ? [uncategorized] : []), group] }, others };
}

// Keep compact charts readable when browser chrome or safe areas reduce the visible height.
const compactChartShare = 70;
export const compactChartWidth = `${compactChartShare}%` as const;
export const compactChartMaxSize = 320;
export const compactBlockHeight = (width: number) => Math.min(compactChartMaxSize, Math.round(width * compactChartShare / 100));

// Inset per side: 2 px of surface between neighbouring tiles.
export const blockGap = 1;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
// Phones get a taller canvas (narrow width, squarer tiles); wide windows a flatter one that never dominates the page.
export function blockHeight(width: number): number {
  return Math.round(width < 600 ? clamp(width * 0.85, 240, 380) : clamp(width * 0.45, 300, 440));
}
export function blockLayout(series: readonly Series[], width: number, maxHeight = Infinity, preferredHeight = blockHeight(width)) {
  const height = Math.min(preferredHeight, maxHeight);
  const tiles = treemap(series.map((item) => ({ item, value: item.total })), width, height);
  return { height, tiles };
}

// Keep a visible proportional tile even when a fixed gutter would consume it entirely.
// Shrink inside its original bounds, never grow hit areas into adjacent tiles.
export function blockTileBounds(tile: Rect): Rect {
  const inset = Math.min(blockGap, Math.min(tile.w, tile.h) * 0.1);
  return { x: tile.x + inset, y: tile.y + inset, w: tile.w - 2 * inset, h: tile.h - 2 * inset };
}

// Corner radius of a tile: the shared tile token, smaller for slivers so the rounding never eats the fill.
export function blockRadius(bounds: Pick<Rect, 'w' | 'h'>, base: number): number {
  return Math.max(0, Math.min(base, Math.min(bounds.w, bounds.h) / 4));
}

export function categoryPercent(part: number, total: number): string {
  if (total <= 0) return '0%';
  const value = part / total * 100;
  return value > 0 && value < 1 ? '<1%' : `${Math.round(value)}%`;
}
