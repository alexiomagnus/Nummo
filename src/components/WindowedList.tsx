import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { listJumpThresholdData } from './ListJump';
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
  // Zero-based item whose bottom activates ListJump, including when that item scrolls out of the window.
  jumpAfterIndex?: number;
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
export function WindowedList<T>({ items, keyOf, renderItem, estimate, gap = 0, label, style, jumpAfterIndex }: Props<T>) {
  const list = useRef<ComponentRef<typeof View>>(null);
  const heights = useRef(new Map<string, number>());
  const remeasure = useRef(false);
  const measuredInputs = useRef({ items, renderItem });
  const [version, setVersion] = useState(0);
  const keys = useMemo(() => items.map(keyOf), [items, keyOf]);
  // Rows never drawn count as the average of those measured (the estimate until the first measurement), so the list's total
  // height — and «Vai alla fine» — is right after the first screen. `version` changes when a drawn row gets a new height.
  const offsets = useMemo(() => {
    let sum = 0;
    for (const height of heights.current.values()) sum += height;
    return rowOffsets(keys, heights.current, heights.current.size ? sum / heights.current.size : estimate);
  }, [keys, estimate, version]);
  const [range, setRange] = useState(() => {
    const rows = Math.ceil((typeof window === 'undefined' ? 1000 : window.innerHeight) * 2 / estimate);
    return { start: 0, end: Math.min(items.length, Math.ceil(rows / step) * step) };
  });
  const latest = useRef<{ offsets: RowOffsets; count: number }>({ offsets, count: items.length });
  latest.current = { offsets, count: items.length };
  const node = () => list.current as unknown as HTMLElement | null;

  // The rows wanted for the current scroll position (one screen of margin each side, in steps); the state changes only
  // when the set of rows does.
  const update = useCallback(() => {
    const element = node();
    if (!element) return;
    const scroller = scrollParent(element);
    const viewport = scroller ? scroller.getBoundingClientRect() : { top: 0, height: window.innerHeight };
    const top = viewport.top - element.getBoundingClientRect().top;
    const height = viewport.height || window.innerHeight;
    const { offsets: current, count } = latest.current;
    const wanted = visibleRange(current, count, top, top + height, height, Math.ceil(height / estimate) + 1);
    const next = { start: Math.floor(wanted.start / step) * step, end: Math.min(count, Math.ceil(wanted.end / step) * step) };
    setRange((previous) => previous.start === next.start && previous.end === next.end ? previous : next);
  }, [estimate]);

  // Scroll and size of the area: one update per frame at most. A new width re-measures the drawn rows (text may wrap).
  useLayoutEffect(() => {
    const element = node();
    if (!element) return;
    const scroller = scrollParent(element);
    let frame = 0;
    let width = element.offsetWidth;
    const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; update(); }); };
    const resized = () => {
      if (element.offsetWidth !== width) { width = element.offsetWidth; remeasure.current = true; setVersion((value) => value + 1); }
      schedule();
    };
    const target: HTMLElement | Window = scroller ?? window;
    target.addEventListener('scroll', schedule, { passive: true });
    const resize = new ResizeObserver(resized);
    if (scroller) resize.observe(scroller);
    resize.observe(element);
    update();
    return () => { cancelAnimationFrame(frame); target.removeEventListener('scroll', schedule); resize.disconnect(); };
  }, [update]);

  // New data or measurements: the wanted rows may change.
  useLayoutEffect(update, [update, offsets]);

  const start = Math.min(range.start, items.length);
  const end = Math.min(Math.max(range.end, start), items.length);
  // Measure new rows, plus drawn rows after a width or content change: top of the next element
  // minus own top, so margins and the gap are included. Reading positions costs one layout, which the paint needs anyway.
  useLayoutEffect(() => {
    const element = node();
    if (!element) return;
    const all = remeasure.current || measuredInputs.current.items !== items || measuredInputs.current.renderItem !== renderItem;
    remeasure.current = false;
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
    if (changed) setVersion((value) => value + 1);
  });

  const before = Math.max(0, offsets.starts[start]! - gap);
  const after = Math.max(0, offsets.total - offsets.starts[end]! - gap);
  const content = <View ref={list} role="list" accessibilityLabel={label} style={[gap ? { gap } : null, style]}>
    {before > 0 && <View {...spacerData} aria-hidden style={{ height: before }} />}
    {items.slice(start, end).map((item, index) => <Row key={keys[start + index]} item={item} index={start + index} render={renderItem as Render} />)}
    {after > 0 && <View {...spacerData} aria-hidden style={{ height: after }} />}
  </View>;
  if (jumpAfterIndex === undefined) return content;
  return <View>
    {content}
    {jumpAfterIndex >= 0 && jumpAfterIndex < items.length && <View aria-hidden pointerEvents="none" {...{ dataSet: listJumpThresholdData }}
      style={{ position: 'absolute', top: Math.max(0, offsets.starts[jumpAfterIndex + 1]! - gap), left: 0, width: 1, height: 0 }} />}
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
