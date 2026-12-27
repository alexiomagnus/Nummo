// Upper bound of the drawing; the page sets the size through the container (Dashboard: 320 on phones, 400 on tablets, on desktop
// 85% of the height of a full legend).
export const donutMaxSize = 640;
export const donutMaxAmountFont = 40;

// The text box is a square inscribed inside the hole, with breathing room.
// Scale the ring on narrow surfaces so its inner radius can never turn negative.
// `textScale`: how much the system enlarges the text (useTextScale); the box does not grow with it.
export function donutMetrics(width: number, amount: string, textScale = 1) {
  const size = Number.isFinite(width) ? Math.max(0, Math.min(width, donutMaxSize)) : 0;
  const outer = size / 2;
  // 40 thick up to 400, then in proportion, so a large ring does not look thin.
  const inner = outer - Math.min(Math.max(40, size / 10), size / 8);
  const centerSide = Math.max(0, inner * Math.SQRT2 - 8);
  const amountFontSize = Math.min(donutMaxAmountFont, centerSide / Math.max(1, Array.from(amount).length * 0.7 * textScale));
  return { size, outer, inner, centerSide, amountFontSize };
}

// The total of the period in the hole (Analisi, 26 December, on request): one line across the middle, so it may be wider than the square.
export function donutTotalMetrics(inner: number, amount: string, textScale = 1) {
  const width = Math.max(0, 2 * Math.sqrt(Math.max(0, inner * inner - 24 * 24)) - 24);
  return { width, fontSize: Math.min(donutMaxAmountFont, width / Math.max(1, Array.from(amount).length * 0.62 * textScale)) };
}
