// The "Pixel art" launcher icon (24 December, on request): a small receipt with the "n" of the logo on a 32×32 pixel grid, reduced to
// paper, letter and one line (smaller and plainer, on request). The same shapes, moved by 14 pixels, are in
// android/app/src/main/res/drawable/ic_launcher_original_*.xml; it started from docs/design/app-icons-8bit/27-notturno.svg.
const size = 32;
const layers = [
  { fill: '#FAFAF7', d: 'M9,6H23V26H21V25H19V26H17V25H15V26H13V25H11V26H9Z' },
  { fill: '#171717', d: 'M12,9H14V17H12ZM15,9H18V10H19V11H20V17H18V12H17V11H15Z' },
  { fill: '#A9A294', d: 'M12,20H20V21H12Z' },
] as const;

export function PixelReceipt({ width }: { width: number }) {
  return <svg aria-hidden="true" width={width} height={width} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" style={{ display: 'block' }}>
    <rect width={size} height={size} fill="#171717" />
    {layers.map(({ fill, d }) => <path key={fill} d={d} fill={fill} />)}
  </svg>;
}
