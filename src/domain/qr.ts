// QR code of a short text (ISO/IEC 18004): byte mode, correction level L, versions 1 to 20 (up to 858 bytes). Pure, no dependency:
// the invitation to a synced group is the only text shown this way. Checked against `qrencode` in tests/qr.test.ts.
const eccPerBlock = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28];
const blockCount = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8];

const rawModules = (version: number): number => {
  let bits = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2;
    bits -= (25 * align - 10) * align - 55;
    if (version >= 7) bits -= 36;
  }
  return bits;
};
const dataCodewords = (version: number): number => Math.floor(rawModules(version) / 8) - eccPerBlock[version - 1]! * blockCount[version - 1]!;

// GF(2^8) with the polynomial of QR codes (0x11d).
function multiply(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}
function correction(data: readonly number[], degree: number): number[] {
  const divisor: number[] = [...Array<number>(degree - 1).fill(0), 1];
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) divisor[j] = multiply(divisor[j]!, root) ^ (divisor[j + 1] ?? 0);
    root = multiply(root, 2);
  }
  const rest = Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    divisor.forEach((value, i) => { rest[i]! ^= multiply(value, factor); });
  }
  return rest;
}

function codewords(bytes: Uint8Array, version: number): number[] {
  const bits: number[] = [];
  const append = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  const capacity = dataCodewords(version) * 8;
  append(4, 4);
  append(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((byte) => append(byte, 8));
  append(0, Math.min(4, capacity - bits.length));
  append(0, (8 - bits.length % 8) % 8);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) append(pad, 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0));

  // Blocks of nearly equal length, the shorter ones first, then interleaved.
  const count = blockCount[version - 1]!, ecc = eccPerBlock[version - 1]!;
  const total = Math.floor(rawModules(version) / 8);
  const short = count - total % count, length = Math.floor(total / count) - ecc;
  const blocks: number[][] = [];
  for (let i = 0, at = 0; i < count; i++) {
    const size = length + (i < short ? 0 : 1);
    blocks.push(data.slice(at, at + size));
    at += size;
  }
  const checks = blocks.map((block) => correction(block, ecc));
  const result: number[] = [];
  for (let i = 0; i <= length; i++) for (const block of blocks) if (i < block.length) result.push(block[i]!);
  for (let i = 0; i < ecc; i++) for (const check of checks) result.push(check[i]!);
  return result;
}

const masks: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

// How hard a pattern is to read: long runs, 2×2 squares, shapes like a finder, too much of one colour.
function penalty(grid: readonly (readonly boolean[])[]): number {
  const size = grid.length;
  let score = 0, dark = 0;
  const lines = [...grid, ...grid.map((_, x) => grid.map((row) => row[x]!))];
  for (const line of lines) {
    let run = 0;
    line.forEach((cell, i) => {
      run = i > 0 && cell === line[i - 1] ? run + 1 : 1;
      if (run === 5) score += 3; else if (run > 5) score += 1;
    });
    const text = line.map(Number).join('');
    for (let i = 0; i + 11 <= size; i++) if (text.startsWith('10111010000', i) || text.startsWith('00001011101', i)) score += 40;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const cell = grid[y]![x]!;
    if (cell) dark++;
    if (x + 1 < size && y + 1 < size && cell === grid[y]![x + 1] && cell === grid[y + 1]![x] && cell === grid[y + 1]![x + 1]) score += 3;
  }
  return score + 10 * Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size));
}

// The modules by row, true = dark, without the quiet zone (4 modules on each side, left to who draws it). Null: too long a text.
// `forced`: the mask, only for the comparison in the tests.
export function qrCode(text: string, forced?: number): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (version <= 20 && 4 + (version < 10 ? 8 : 16) + bytes.length * 8 > dataCodewords(version) * 8) version++;
  if (version > 20) return null;
  const size = 17 + 4 * version;
  const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean) => { grid[y]![x] = dark; fixed[y]![x] = true; };

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const)
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, ring = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, ring !== 2 && ring !== 4);
    }
  const align: number[] = [];
  if (version > 1) {
    const count = Math.floor(version / 7) + 2;
    const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
    for (let i = 0; i < count - 1; i++) align.unshift(size - 7 - i * step);
    align.unshift(6);
  }
  const last = align.length - 1;
  align.forEach((cx, i) => align.forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1, a = size - 11 + i % 3, b = Math.floor(i / 3);
      set(a, b, dark); set(b, a, dark);
    }
  }
  const format = (mask: number) => {
    const data = (1 << 3) | mask; // 01 = level L
    let rest = data;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((data << 10) | rest) ^ 0x5412;
    const bit = (i: number) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0); // Reserves the cells before the data go in.

  const data = codewords(bytes, version);
  let at = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
      if (fixed[y]![x] || at >= data.length * 8) continue;
      grid[y]![x] = ((data[at >>> 3]! >>> (7 - (at & 7))) & 1) === 1;
      at++;
    }
  }
  const apply = (mask: number) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y]![x] && masks[mask]!(x, y)) grid[y]![x] = !grid[y]![x];
  };
  let best = forced ?? 0;
  if (forced === undefined) {
    let lowest = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      apply(mask); format(mask);
      const score = penalty(grid);
      if (score < lowest) { lowest = score; best = mask; }
      apply(mask);
    }
  }
  apply(best); format(best);
  return grid;
}
