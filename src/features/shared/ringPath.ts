const turn = 2 * Math.PI;

// One part of a ring as a closed shape, `begin` and `share` in turns clockwise from the top. The space between two parts has parallel sides:
// cut along the radii it was a wedge, wider outside (2 January 2027, on request). A part too thin for the space keeps a line of 1.
// A whole ring has no space and no joint: two circles, to fill with the even-odd rule.
export function ringPath(middle: number, outer: number, inner: number, begin: number, share: number, gap: number): string {
  if (share > 0.999) {
    const circle = (r: number) => `M ${middle - r} ${middle} A ${r} ${r} 0 1 0 ${middle + r} ${middle} A ${r} ${r} 0 1 0 ${middle - r} ${middle} Z`;
    return `${circle(outer)} ${circle(inner)}`;
  }
  const from = begin * turn - turn / 4, sweep = share * turn;
  const side = (r: number) => {
    const space = Math.min(Math.asin(gap / 2 / r), Math.max(0, sweep / 2 - 0.5 / r));
    const point = (angle: number) => `${(middle + r * Math.cos(angle)).toFixed(3)} ${(middle + r * Math.sin(angle)).toFixed(3)}`;
    return { start: point(from + space), end: point(from + sweep - space), large: sweep - 2 * space > Math.PI ? 1 : 0 };
  };
  const out = side(outer), into = side(inner);
  return `M ${out.start} A ${outer} ${outer} 0 ${out.large} 1 ${out.end} L ${into.end} A ${inner} ${inner} 0 ${into.large} 0 ${into.start} Z`;
}
