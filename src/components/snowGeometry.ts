// The outline of the snow settled on the top edge of a rounded card (SnowPile.tsx). Pure: x from the card's left side, y = 0 on its top
// edge, negative above it. The base is flat along the edge and follows the rounded corners; the ends are round.
export const snowHeight = 11; // tallest crest above the edge, fully grown: less than the gap above a card (spacing.md)
export const snowLip = 2; // how far it hangs over the edge, fully grown
const endInset = 6; // where it starts on the corner, from the card's side
const endLength = 44; // how long an end takes to reach its full height
const step = 4;

// How far below the top edge the card's outline is at `x`.
export function cornerDrop(x: number, width: number, radius: number): number {
  const r = Math.min(radius, width / 2);
  const side = Math.min(x, width - x);
  return side >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - side) ** 2));
}

// Long and short waves that never line up: soft and irregular, the same at the same place whatever the width.
const swell = (x: number) => 0.74 + 0.13 * Math.sin(x / 21 + 1.3) + 0.05 * Math.sin(x / 9.7 + 0.4) + 0.08 * Math.sin(x / 43 + 2.1);

// `growth` 0…1. `crest` is the upper line alone (its outline), `body` the closed shape; both empty while there is nothing to draw.
export function snowPaths(width: number, radius: number, growth: number): { crest: string; body: string } {
  const start = endInset, end = width - endInset;
  if (growth <= 0 || end - start < endLength * 2) return { crest: '', body: '' };
  const top: string[] = [], base: string[] = [];
  const add = (x: number) => {
    const u = Math.min(1, (x - start) / endLength, (end - x) / endLength);
    const round = Math.sqrt(Math.max(0, 1 - (1 - u) ** 2)) * growth;
    const edge = cornerDrop(x, width, radius);
    top.push(`${x.toFixed(1)} ${(edge - snowHeight * swell(x) * round).toFixed(2)}`);
    base.push(`${x.toFixed(1)} ${(edge + snowLip * round).toFixed(2)}`);
  };
  // Closer points on the ends, where the outline turns.
  for (let x = start; x < start + endLength; x += 1) add(x);
  for (let x = start + endLength; x < end - endLength; x += step) add(x);
  for (let x = end - endLength; x <= end; x += 1) add(x);
  const crest = `M${top.join('L')}`;
  return { crest, body: `${crest}L${base.reverse().join('L')}Z` };
}
