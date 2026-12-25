import { radius } from './tokens.ts';

// Corners of a grid of joined tiles (Esercenti): large where the grid ends, small where two tiles meet, also when the last row
// is not full. Pure, tested in tests/tileCorners.test.ts.
export function tileCorners(index: number, count: number, columns: number) {
  const left = index % columns > 0;
  const right = index % columns < columns - 1 && index + 1 < count;
  const above = index >= columns;
  const below = index + columns < count;
  const corner = (...neighbours: boolean[]) => (neighbours.some(Boolean) ? radius.groupInner : radius.group);
  return {
    borderTopLeftRadius: corner(left, above), borderTopRightRadius: corner(right, above),
    borderBottomLeftRadius: corner(left, below), borderBottomRightRadius: corner(right, below),
  };
}
