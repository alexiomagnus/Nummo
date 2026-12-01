import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { registerScrollWindow } from './scrollToRendered';
import { rowOffsets, visibleRange, type RowOffsets } from './windowing';

type Props<T> = {
  items: readonly T[];
  keyOf: (item: T) => string;
  // One host element per item (a ListRow): rows stay direct siblings, so the glass groups keep their corners (GlobalStyle).
  // Keep it stable (useCallback): a drawn row renders again only when its item or this function changes.
  renderItem: (item: T, index: number) => ReactNode;
  // Expected height of a row plus the gap after it, for rows not drawn yet.
  estimate: number;
  // Space between rows (flex gap of the list), kept out of the spacers so the rows sit where the full list would put them.
  gap?: number;
  // Accessible name of the list.
  label?: string;
  style?: StyleProp<ViewStyle>;
};

const spacerData = { dataSet: { listSpacer: 'true' } };
// The drawn rows move in steps of this many rows, so scrolling changes the window every few rows rather than at each one.
const step = 8;

// A long list inside a scrolling area (ListScrollView, a page) that draws only the rows near the visible band: the rest is
// two empty boxes as tall as the rows they stand for, measured once drawn (estimated before). The scroll area, the rows and
// their look are unchanged. With 3 769 rows (Analisi, «Altre categorie», 29 November 2026) the full list took 18 s of a
// throttled phone CPU and 68 000 DOM nodes; this one draws two screens of rows whatever the length (docs/avvio-prestazioni.md).
// Rows not drawn are not in the page: the browser's find and a screen reader's list count see the drawn ones only, which is
// why the pages using it state the number of rows themselves.
export function WindowedList<T>({ items, keyOf, renderItem, estimate, gap = 0, label, style }: Props<T>) {
  const list = useRef<ComponentRef<typeof View>>(null);
  const heights = useRef(new Map<string, number>());
  const typicalHeight = useRef<number | null>(null);
  const measuredInputs = useRef({ items, renderItem });
  const [version, setVersion] = useState(0);
  const keys = useMemo(() => items.map(keyOf), [items, keyOf]);
  // Keep the first measured estimate for this width: measuring a distant window with taller rows must not grow every
  // unmeasured spacer at once and shift the destination away from that window.
  const offsets = useMemo(() => rowOffsets(keys, heights.current, typicalHeight.current ?? estimate), [keys, estimate, version]);
  const [range, setRange] = useState(() => {
    const rows = Math.ceil((typeof window === 'undefined' ? 1000 : window.innerHeight) * 2 / estimate);
    return { start: 0, end: Math.min(items.length, Math.ceil(rows / step) * step) };
  });
  const latest = useRef<{ offsets: RowOffsets; count: number; range: typeof range }>({ offsets, count: items.length, range });
  latest.current = { offsets, count: items.length, range };
  const node = () => list.current as unknown as HTMLElement | null;

  const prepare = useCallback((scroller: HTMLElement | null, destination?: number) => {
    const element = node();
    if (!element) return;
    const viewport = scroller ? scroller.getBoundingClientRect() : { top: 0, height: window.innerHeight };
    if (viewport.height <= 0) return;
    const distance = destination === undefined ? 0 : destination - (scroller?.scrollTop ?? 0);
    const top = viewport.top - element.getBoundingClientRect().top + distance;
    const height = viewport.height;
    const { offsets: current, count, range: drawn } = latest.current;
    const immediate = destination !== undefined;
    const band = visibleRange(current, count, top, top + height, 0);
    const uncovered = drawn.start > band.start || drawn.end < band.end;
    if (immediate && !uncovered) return;
    // A distant jump needs only the visible band synchronously. Ordinary scroll fills its overscan in the next update.
    const wanted = immediate ? band : visibleRange(current, count, top, top + height, height);
    const next = immediate ? band : { start: Math.floor(wanted.start / step) * step, end: Math.min(count, Math.ceil(wanted.end / step) * step) };
    if (drawn.start !== next.start || drawn.end !== next.end) return { commit: () => setRange(next), uncovered };
  }, []);

  // Scroll and size of the area: one update per frame at most. A new width re-measures the drawn rows (text may wrap).
  useLayoutEffect(() => {
    const element = node();
    if (!element) return;
    const scroller = scrollParent(element);
    let frame = 0;
    let width = element.offsetWidth;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        // A fling or a layout-driven reset can pass the overscan. Fill the painted band before yielding this frame.
        const change = prepare(scroller);
        if (change?.uncovered) flushSync(change.commit);
        else change?.commit();
      });
    };
    const resized = () => {
      if (element.offsetWidth !== width && element.offsetWidth > 0) {
        width = element.offsetWidth;
        heights.current.clear();
        typicalHeight.current = null;
        setVersion((value) => value + 1);
      }
      schedule();
    };
    const target: HTMLElement | Window = scroller ?? window;
    const unregister = scroller && registerScrollWindow(scroller, (top) => prepare(scroller, top)?.commit);
    target.addEventListener('scroll', schedule, { passive: true });
    const resize = new ResizeObserver(resized);
    if (scroller) resize.observe(scroller);
    resize.observe(element);
    prepare(scroller)?.commit();
    return () => { unregister?.(); cancelAnimationFrame(frame); target.removeEventListener('scroll', schedule); resize.disconnect(); };
  }, [prepare]);

  // New data or measurements: the wanted rows may change.
  useLayoutEffect(() => {
    const element = node();
    if (!element) return;
    const scroller = scrollParent(element);
    prepare(scroller, scroller?.scrollTop)?.commit();
  }, [prepare, offsets]);

  const start = Math.min(range.start, items.length);
  const end = Math.min(Math.max(range.end, start), items.length);
  // Measure new rows, plus drawn rows after a width or content change: top of the next element
  // minus own top, so margins and the gap are included. Reading positions costs one layout, which the paint needs anyway.
  useLayoutEffect(() => {
    const element = node();
    if (!element) return;
    const all = measuredInputs.current.items !== items || measuredInputs.current.renderItem !== renderItem;
    measuredInputs.current = { items, renderItem };
    const rows = [...element.children].filter((child): child is HTMLElement => child instanceof HTMLElement && !child.hasAttribute('data-list-spacer'));
    let changed = false;
    rows.forEach((row, index) => {
      const key = keys[start + index];
      if (key === undefined || (!all && heights.current.has(key))) return;
      const next = row.nextElementSibling as HTMLElement | null;
      const height = next ? next.offsetTop - row.offsetTop : row.offsetHeight + parseFloat(getComputedStyle(row).marginBottom) + gap;
      if (height > 0 && Math.abs((heights.current.get(key) ?? -1) - height) > 0.5) { heights.current.set(key, height); changed = true; }
    });
    if (typicalHeight.current === null && heights.current.size) {
      let sum = 0;
      for (const height of heights.current.values()) sum += height;
      typicalHeight.current = sum / heights.current.size;
    }
    if (changed) setVersion((value) => value + 1);
  });

  const before = Math.max(0, offsets.starts[start]! - gap);
  const after = Math.max(0, offsets.total - offsets.starts[end]! - gap);
  return <View ref={list} role="list" accessibilityLabel={label} style={[gap ? { gap } : null, style]}>
    {before > 0 && <View {...spacerData} aria-hidden style={{ height: before }} />}
    {items.slice(start, end).map((item, index) => <Row key={keys[start + index]} item={item} index={start + index} render={renderItem as Render} />)}
    {after > 0 && <View {...spacerData} aria-hidden style={{ height: after }} />}
  </View>;
}

type Render = (item: unknown, index: number) => ReactNode;
// No element of its own: the row's host element stays a direct child of the list.
const Row = memo(function Row({ item, index, render }: { item: unknown; index: number; render: Render }) {
  return <>{render(item, index)}</>;
});

function scrollParent(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return parent;
  }
  return null;
}
