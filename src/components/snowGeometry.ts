// The outline of the snow settled on the top edge of a rounded card (SnowPile.tsx). Pure: x from the card's left side, y = 0 on its top
// edge, negative above it. The base is flat along the edge and follows the rounded corners; the ends are round.
export const snowHeight = 11; // tallest crest above the edge, fully grown: less than the gap above a card (spacing.md)
export const snowLip = 2; // how far it hangs over the edge, fully grown
const endInset = 6; // where it starts on the corner, from the card's side
const endLength = 44; // how long an end takes to reach its full height
const cornerReach = 34; // see `wipedCells`
const slope = 10; // how far a stretch blends with what is beside it, see `snowLevel`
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
// The first and the last stretch a pointer clears going `from`…`to`.
export function wipedCells(cells: number, width: number, from: number, to: number): [first: number, last: number] {
  // A pointer moving straight along the edge does not reach a rounded corner: what little is left there goes too.
  const start = from < cornerReach ? 0 : from, end = to > width - cornerReach ? width : to;
  return [Math.ceil(start / snowCell), Math.min(cells - 1, Math.floor(end / snowCell))];
}
// From 0 to 1 in `full` ms: quick at once, then slower and slower (half in 5 of the 25 seconds; 25 December, on request, measured on a recording).
const settling = 3.6;
export const snowGrowth = (ms: number, full: number) => (1 - Math.exp(-settling * Math.min(1, Math.max(0, ms / full)))) / (1 - Math.exp(-settling));
// The growth (0…1) at `x`, averaged with what is beside it, less the farther it is: a wiped stretch has soft sides instead of straight cuts.
export function snowLevel(cells: readonly number[], growthOf: (ms: number) => number): (x: number) => number {
  const growth = cells.map(growthOf);
  return (x) => {
    let sum = 0, total = 0;
    for (let cell = Math.max(0, Math.ceil((x - slope) / snowCell)); cell <= Math.min(growth.length - 1, (x + slope) / snowCell); cell += 1) {
      const weight = slope - Math.abs(x - cell * snowCell);
      sum += growth[cell]! * weight;
      total += weight;
    }
    return total === 0 ? 0 : sum / total;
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
