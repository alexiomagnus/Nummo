// Geometry of SlidingPanel, pure so it is testable without a DOM.

// How far the page scrolls back by itself when `height` leaves its content: near the bottom the browser has less left to scroll. The
// panel's movement includes it, or the page would jump by this much at the end.
export function scrollBack(scrollTop: number, scrollHeight: number, clientHeight: number, height: number): number {
  return Math.max(0, scrollTop - Math.max(0, scrollHeight - height - clientHeight));
}

// Offsets at `progress` (0 closed, 1 open) of a panel already laid out open: what is below it, the clip that uncovers it, its content
// (still, whatever the clip does) and the page.
export function slideOffsets(progress: number, height: number, back: number) {
  const left = 1 - progress;
  return { below: -left * height, clip: -left * height, content: left * height, page: left * back };
}
