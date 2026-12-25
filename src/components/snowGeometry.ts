// The outline of the snow settled on the top edge of a rounded card (SnowPile.tsx). Pure: x from the card's left side, y = 0 on its top
// edge, negative above it. The base is flat along the edge and follows the rounded corners; the ends are round.
export const snowHeight = 11; // tallest crest above the edge, fully grown: less than the gap above a card (spacing.md)
export const snowLip = 2; // how far it hangs over the edge, fully grown
const endInset = 6; // where it starts on the corner, from the card's side
const endLength = 44; // how long an end takes to reach its full height
const cornerReach = 34; // see `wipeSnow`
const sideCells = 3; // on each side, see `snowLevel`
const step = 4;
const crestWidth = 1;

// How far below the top edge the card's outline is at `x`.
export function cornerDrop(x: number, width: number, radius: number): number {
  const r = Math.min(radius, width / 2);
  const side = Math.min(x, width - x);
  return side >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - side) ** 2));
}

// Long and short waves that never line up: soft and irregular, the same at the same place whatever the width.
const swell = (x: number) => 0.74 + 0.13 * Math.sin(x / 21 + 1.3) + 0.05 * Math.sin(x / 9.7 + 0.4) + 0.08 * Math.sin(x / 43 + 2.1);

// How long the snow has been falling on each stretch (`snowCell` px) of the edge, in ms: a stretch wiped away starts again on its own.
export const snowCell = 2;
export const snowCells = (width: number) => Math.ceil(width / snowCell) + 1;
export function wipeSnow(cells: number[], width: number, from: number, to: number, value = 0): void {
  // A pointer moving straight along the edge does not reach a rounded corner: what little is left there goes too.
  const start = from < cornerReach ? 0 : from, end = to > width - cornerReach ? width : to;
  for (let cell = Math.ceil(start / snowCell); cell <= Math.min(cells.length - 1, end / snowCell); cell += 1) cells[cell] = value;
}
// `passed` ms more of snow on every stretch, up to `full`. What is higher also slides towards what is lower beside it, so a wiped stretch
// fills from its sides too, without an edge. Averaging never lowers the lowest stretch: they all get to `full` in time.
export function settleSnow(cells: readonly number[], passed: number, full: number): number[] {
  const slide = Math.min(0.25, passed / 130);
  return cells.map((ms, cell) => Math.min(full, ms + passed + slide * ((cells[cell - 1] ?? ms) + (cells[cell + 1] ?? ms) - 2 * ms)));
}
// The growth (0…1) at `x`, averaged with what is beside it: the sides of a wiped stretch slope instead of being cut straight.
export function snowLevel(cells: readonly number[], growthOf: (ms: number) => number): (x: number) => number {
  const growth = cells.map(growthOf);
  return (x) => {
    const middle = Math.round(x / snowCell);
    let sum = 0, count = 0;
    for (let cell = Math.max(0, middle - sideCells); cell <= Math.min(growth.length - 1, middle + sideCells); cell += 1) { sum += growth[cell]!; count += 1; }
    return count === 0 ? 0 : sum / count;
  };
}

// `growth` 0…1 along the edge. `body` is the snow, `crest` the thin line along its top, itself a shape to fill: it thins out with the snow
// instead of appearing at once. Both empty while there is nothing to draw. One piece for each stretch with snow.
export function snowPaths(width: number, radius: number, growth: (x: number) => number): { crest: string; body: string } {
  const start = endInset, end = width - endInset;
  let crest = '', body = '', top: string[] = [], base: string[] = [], under: string[] = [];
  if (end - start < endLength * 2) return { crest, body };
  const close = () => {
    if (top.length > 1) {
      const line = `M${top.join('L')}`;
      crest += `${line}L${under.reverse().join('L')}Z`;
      body += `${line}L${base.reverse().join('L')}Z`;
    }
    top = [];
    base = [];
    under = [];
  };
  const add = (x: number, level: number) => {
    if (level <= 0) { close(); return; }
    const u = Math.min(1, (x - start) / endLength, (end - x) / endLength);
    const round = Math.sqrt(Math.max(0, 1 - (1 - u) ** 2)) * level;
    const edge = cornerDrop(x, width, radius);
    const height = snowHeight * swell(x) * round;
    top.push(`${x.toFixed(1)} ${(edge - height).toFixed(2)}`);
    under.push(`${x.toFixed(1)} ${(edge - height + Math.min(crestWidth, height / 3)).toFixed(2)}`);
    base.push(`${x.toFixed(1)} ${(edge + snowLip * round).toFixed(2)}`);
  };
  let x = start;
  while (x < end) {
    const level = growth(x);
    add(x, level);
    // Closer points where the outline turns: on the ends and beside a wiped stretch.
    x += x >= start + endLength && x + step < end - endLength && Math.abs(growth(x + step) - level) < 1e-6 ? step : 1;
  }
  add(end, growth(end));
  close();
  return { crest, body };
}
