// Size of the icons of a grid that must stay inside a given room (Modifica categoria does not scroll). Pure, tested in tests/iconCells.test.ts.
export type IconCell = { size: number; gap: number };
export const largestIconCell: IconCell = { size: 48, gap: 8 };
const smallestSize = 32;
const gapOf = (size: number) => (size >= 44 ? 8 : 4);

const heightOf = (count: number, width: number, size: number) => {
  const gap = gapOf(size);
  const columns = Math.max(1, Math.floor((width + gap) / (size + gap)));
  return Math.ceil(count / columns) * (size + gap) - gap;
};

// The largest cell whose rows fit; the smallest when none does (the container then grows, see iconCellsMinHeight).
export function iconCells(count: number, width: number, height: number): IconCell {
  for (let size = largestIconCell.size; size > smallestSize; size -= 1) {
    if (heightOf(count, width, size) <= height) return { size, gap: gapOf(size) };
  }
  return { size: smallestSize, gap: gapOf(smallestSize) };
}

export const iconCellsMinHeight = (count: number, width: number) => heightOf(count, width, smallestSize);
