// Where the tour's panel goes, in the coordinates of its layer. Pure, so it can be tested.
export type Box = Readonly<{ x: number; y: number; width: number; height: number }>;
export type Size = Readonly<{ width: number; height: number }>;
export type Edges = Readonly<{ top: number; bottom: number; left: number; right: number }>;
export type Place = Readonly<{ left: number; top: number; maxHeight: number }>;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, Math.max(min, max)));

// Phones: at the bottom of the screen; raised above the target when the target is down there (the navigation). A target that leaves
// too little room on both sides gets the larger one, and the panel scrolls: it never covers the target.
// `edges`: the room to keep free on each side (margin and safe area).
export function placeAtBottom(target: Box | null, panel: Size, screen: Size, edges: Edges, gap: number): Place {
  const end = screen.height - edges.bottom;
  const whole = Math.max(0, end - edges.top);
  if (!target) { const height = Math.min(panel.height, whole); return { left: edges.left, top: end - height, maxHeight: whole }; }
  const below = Math.max(0, end - (target.y + target.height + gap));
  const above = Math.max(0, target.y - gap - edges.top);
  if (panel.height <= below || (panel.height > above && below >= above)) {
    return { left: edges.left, top: end - Math.min(panel.height, below), maxHeight: below };
  }
  return { left: edges.left, top: target.y - gap - Math.min(panel.height, above), maxHeight: above };
}

// Larger windows: beside the target (right, left, below, above: the first side with room), or centred without one.
export function placeBeside(target: Box | null, panel: Size, screen: Size, edges: Edges, gap: number): Place {
  const whole = Math.max(0, screen.height - edges.top - edges.bottom);
  const height = Math.min(panel.height, whole);
  const lastLeft = screen.width - edges.right - panel.width;
  const lastTop = screen.height - edges.bottom - height;
  if (!target) return { left: Math.max(edges.left, (screen.width - panel.width) / 2), top: Math.max(edges.top, (screen.height - height) / 2), maxHeight: whole };
  const right = target.x + target.width + gap, left = target.x - gap - panel.width;
  const besideTop = clamp(target.y, edges.top, lastTop);
  if (right <= lastLeft) return { left: right, top: besideTop, maxHeight: whole };
  if (left >= edges.left) return { left, top: besideTop, maxHeight: whole };
  const alignedLeft = clamp(target.x + target.width / 2 - panel.width / 2, edges.left, lastLeft);
  const vertical = placeAtBottom(target, panel, screen, edges, gap);
  // Next to the target, not at the far end of the window.
  const under = vertical.top > target.y;
  return { left: alignedLeft, top: under ? target.y + target.height + gap : vertical.top, maxHeight: vertical.maxHeight };
}
