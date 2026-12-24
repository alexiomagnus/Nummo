// The «8 bit» launcher icon (24 December, on request): a receipt with the «n» of the logo on a 32×32 pixel grid. The same shapes, moved
// by 14 pixels, are in android/app/src/main/res/drawable/ic_launcher_original_*.xml; the source is docs/design/app-icons-8bit/27-notturno.svg.
const size = 32;
const stripes = Array.from({ length: size * size }, (_, i) => [i % size, Math.floor(i / size)] as const)
  .filter(([x, y]) => (x - y) % 6 === 0).map(([x, y]) => `M${x},${y}h1v1h-1Z`).join('');
const layers = [
  { fill: '#000000', d: 'M9,4H27V30H26V29H24V30H22V29H20V30H18V29H16V30H14V29H12V30H10V29H9Z' },
  { fill: '#CFCFC8', d: 'M7,3H25V29H24V28H22V29H20V28H18V29H16V28H14V29H12V28H10V29H8V28H7Z' },
  { fill: '#FAFAF7', d: 'M7,4H24V28H22V29H20V28H18V29H16V28H14V29H12V28H10V29H8V28H7Z' },
  { fill: '#171717', d: 'M10,6H13V18H10ZM15,6H18V7H20V8H21V10H22V18H19V11H18V10H15Z' },
  { fill: '#A9A294', d: 'M9,20H17V21H9ZM9,22H15V23H9ZM9,24H18V25H9Z' },
  { fill: '#4FAE88', d: 'M20,20H23V21H20ZM20,22H23V23H20ZM20,24H23V25H20Z' },
] as const;

export function PixelReceipt({ width }: { width: number }) {
  return <svg aria-hidden="true" width={width} height={width} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" style={{ display: 'block' }}>
    <rect width={size} height={size} fill="#171717" />
    <path d={stripes} fill="#202020" />
    {layers.map(({ fill, d }) => <path key={fill} d={d} fill={fill} />)}
  </svg>;
}
