// Pure part of WindowedList: where each row starts, and which rows a scroll position needs. Heights are those measured on
// screen (by key) or the estimate for rows never drawn; offsets are prefix sums, so a list of 50 000 rows costs one pass.

export type RowOffsets = Readonly<{ starts: Float64Array; total: number }>;

export function rowOffsets(keys: readonly string[], heights: ReadonlyMap<string, number>, estimate: number): RowOffsets {
  const starts = new Float64Array(keys.length + 1);
  let total = 0;
  for (let index = 0; index < keys.length; index++) {
    starts[index] = total;
    total += heights.get(keys[index]!) ?? estimate;
  }
  starts[keys.length] = total;
  return { starts, total };
}

// First row whose bottom edge is below `y` (binary search over the starts).
function rowAt(offsets: RowOffsets, count: number, y: number): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (offsets.starts[middle + 1]! <= y) low = middle + 1;
    else high = middle;
  }
  return low;
}

// Rows to draw for the visible band [top, bottom) of the list (list coordinates), widened by `overscan` pixels each side.
// Always at least `minimum` rows from the start of the band, so a first frame without measurements already fills the screen.
export function visibleRange(offsets: RowOffsets, count: number, top: number, bottom: number, overscan: number, minimum = 1): { start: number; end: number } {
  if (count === 0) return { start: 0, end: 0 };
  const from = Math.max(0, top - overscan);
  const to = Math.max(from, bottom + overscan);
  const start = Math.min(rowAt(offsets, count, from), count - 1);
  const end = Math.min(count, Math.max(rowAt(offsets, count, to) + 1, start + minimum));
  return { start, end };
}

type ScrollNode<T> = { parentElement: T | null; hasAttribute(name: string): boolean };
// The area that scrolls a list. The page's own scroller (`data-page-scroll`, AppShell) counts even while its overflow is hidden: on
// desktop it is locked as long as the page fits, which is the case when a list mounts coming from a short page. Taken for a
// page without a scroller, the list listened to the window and never drew the rows below (24 December, user's report).
export function scrollAreaOf<T extends ScrollNode<T>>(element: T, overflowOf: (node: T) => string): T | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent.hasAttribute('data-page-scroll') || /^(auto|scroll)$/.test(overflowOf(parent))) return parent;
  }
  return null;
}
