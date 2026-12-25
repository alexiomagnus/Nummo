// Geometry of the compact navigation pill: equal slots separated by a gap, inside a padding. Pure, so the drag-to-switch
// mapping (finger → fractional slot → destination) is testable without a DOM.

export type PillGeometry = Readonly<{ slot: number; step: number }>;

// Width of one slot and distance between the starts of two neighbouring slots; null while the pill has not been measured.
export function pillGeometry(width: number, count: number, padding: number, gap: number): PillGeometry | null {
  if (!(width > 0) || count < 1) return null;
  const slot = (width - padding * 2 - gap * (count - 1)) / count;
  return slot > 0 ? { slot, step: slot + gap } : null;
}

// The active indicator in shares of the pill and of itself, for a pill without gaps (one slot = one step): the browser follows the pill
// as it widens and narrows with the round action. Measured in React, every frame of that animation drew the navigation again.
export const indicatorWidth = (count: number, padding: number): string => `calc((100% - ${padding * 2}px) / ${Math.max(count, 1)})`;
export const indicatorShift = (position: number): string => `${position * 100}%`;

// Fractional slot under the finger (x relative to the pill's left edge): the indicator is centred on the finger and
// clamped to the first/last slot, so it never leaves the pill.
export function slotAt(x: number, width: number, count: number, padding: number, gap: number): number {
  const geometry = pillGeometry(width, count, padding, gap);
  if (!geometry) return 0;
  const raw = (x - padding - geometry.slot / 2) / geometry.step;
  return Math.min(count - 1, Math.max(0, raw));
}

// Destination under a dragging finger, with a dead band around each border: the slot changes only once the finger is
// `margin` of a step past the midpoint between two destinations. Without it a finger resting on a border flipped the slot
// back and forth at every pointer event, and each flip vibrated (a buzz instead of one tick). A jump over several slots
// (fast drag) goes straight to the nearest one.
export const slotHysteresis = 0.15;
export function slotWithHysteresis(value: number, current: number | null, margin: number = slotHysteresis): number {
  const nearest = Math.round(value);
  if (current === null || nearest === current) return nearest;
  return Math.abs(value - current) > 0.5 + margin ? nearest : current;
}

// A drag becomes a navigation gesture only once clearly horizontal: small or vertical movements stay taps.
export const dragThreshold = 8;
export function isHorizontalDrag(dx: number, dy: number): boolean {
  return Math.abs(dx) >= dragThreshold && Math.abs(dx) > Math.abs(dy);
}

// Space below the floating bar. Elsewhere the bar sits a gap above the bottom safe area. On iPhone the home indicator
// lives inside that area (34 pt on Face ID models, indicator top ≈ 13 pt from the edge), so gap + inset left ~46 pt of
// empty space: there the bar overlaps the inset by one gap and still stays clear of the indicator.
export function floatingBarBottomSpace(inset: number, gap: number, iPhone: boolean): number {
  return iPhone && inset > 0 ? Math.max(gap, inset - gap) : gap + inset;
}

// Space at the sides of the floating bar. Elsewhere a few points from the edge. iPhone displays have strongly rounded
// corners (≈ 55–62 pt on Face ID models): with 4 pt the round ends of the pill went past the corner curve and looked cut
// by the edge of the screen (iPhone 16 Pro Max, 17 November). 12 pt keeps them inside a 62 pt corner at either bottom space.
export function floatingBarSideSpace(iPhone: boolean, gap: number, tight: number): number {
  return iPhone ? gap : tight;
}

// Whether a pill of `height` placed `side` from the side and `bottom` from the bottom edge stays inside a display corner
// of radius `corner`: its round end (a circle of radius height / 2) must lie within the corner's circle.
export function pillInsideCorner(side: number, bottom: number, height: number, corner: number): boolean {
  const r = height / 2;
  const dx = corner - (side + r);
  const dy = corner - (bottom + r);
  // Ends already beyond the corner's centre on an axis meet only the straight edge there.
  if (dx <= 0 || dy <= 0) return side >= 0 && bottom >= 0;
  return Math.hypot(dx, dy) + r <= corner;
}

// iPhone (and iPod touch) Safari and home-screen apps; iPad and other platforms keep the default spacing.
export function isIPhone(userAgent: string): boolean {
  return /\b(iPhone|iPod)\b/.test(userAgent);
}
