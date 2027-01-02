import { iconStroke } from '../theme/tokens';

// A plain <img>, decorative. Not react-native-web's Image: that one draws three elements, renders again once loaded and asks for its layout
// whenever its page is shown again, over a hundred measurements on Uscite (23 December, docs/avvio-prestazioni.md, "Cambio pagina").
// `decoding="sync"`: a new colour or shape never leaves a frame without the icon.
export function SvgImage({ svg, size }: { svg: string; size: number }) {
  return <img alt="" aria-hidden draggable={false} decoding="sync" src={`data:image/svg+xml,${encodeURIComponent(svg)}`} style={{ width: size, height: size, flexShrink: 0 }} />;
}

// Inline SVG: the project ships no icon font. `shape` is trusted static markup.
export function SvgIcon({ shape, size, color }: { shape: string; size: number; color: string }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" color="${color}" fill="none" stroke="${color}" stroke-width="${iconStroke}" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`;
  return <SvgImage svg={svg} size={size} />;
}

export const iconShapes = {
  fingerprint: '<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4M14 13.12c0 2.38 0 6.38-1 8.88M17.29 21.02c.12-.6.43-2.3.5-3.02M2 12a10 10 0 0 1 18-6M2 16h.01M21.8 16c.2-2 .131-5.354 0-6M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2M8.65 22c.21-.66.45-1.32.57-2M9 6.8a6 6 0 0 1 9 5.2v2"/>',
  flag: '<path d="M6 21V4M6 4.5c4-2.5 7.5 2 12 0v9c-4.5 2-8-2.5-12 0"/>',
  mine: '<circle cx="12" cy="12" r="5" fill="currentColor"/><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/>',
  snake: '<path d="M4 19h9a3.5 3.5 0 0 0 0-7H9.5a3.5 3.5 0 0 1 0-7H16" stroke-width="3"/><circle cx="20" cy="5" r="1.2" fill="currentColor"/>',
  spectrum: '<path d="M4 10v4M8 6v12M12 3v18M16 7.5v9M20 10v4"/>',
  circle: '<circle cx="12" cy="12" r="8"/>',
  rings: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3" stroke-width="2.6"/>',
  sparkles: '<path d="M10 4l1.8 4.7L16.5 10.5l-4.7 1.8L10 17l-1.8-4.7L3.5 10.5l4.7-1.8L10 4Z"/><path d="M18 14l.9 2.1 2.1.9-2.1.9L18 20l-.9-2.1-2.1-.9 2.1-.9L18 14Z"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5 12 6.5l2.5-2M9.5 19.5l2.5-2 2.5 2"/>',
  particles: '<circle cx="8" cy="15" r="3"/><circle cx="16" cy="8" r="2"/><circle cx="17" cy="17" r="1.4"/><path d="M10.4 13l4-3.4"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4 9.5 6a12 12 0 0 1-2.4 3.1M6.5 7.5A12 12 0 0 0 2.5 12c1 2 4.5 6 9.5 6a9 9 0 0 0 3.2-.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  rotateCcw: '<path d="M3 10a9 9 0 1 1 2.7 8.4M3 4v6h6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
  smartphone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18Z" fill="currentColor"/>',
  moon: '<path d="M20.8 13A9 9 0 0 1 11 3.2 9 9 0 1 0 20.8 13Z"/>',
  trash: '<path d="M4 7h16M10 11v6m4-6v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  check: '<path d="M5 12.5 10 17.5 19 7"/>',
  enter: '<path d="M19 6v6a2 2 0 0 1-2 2H5M9 10l-4 4 4 4"/>',
  minus: '<path d="M5 12h14"/>',
  play: '<path d="M8 5.5v13l10.5-6.5L8 5.5Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  chart: '<path d="M4 20V10m6 10V4m6 16v-7M3 20h18"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8L3 12Z"/><circle cx="7.5" cy="8.5" r="1"/>',
  logout: '<path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M15 8l4 4-4 4M19 12H9"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3A4.5 4.5 0 0 0 13 4.6l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 0 1-1.6-8.7A6 6 0 0 1 18 10.5 3.75 3.75 0 0 1 17 18H7Z"/>',
  // Offline copy on this device (page Archiviazione e backup): a drive, with a check when there is one and struck through when not.
  driveCheck: '<path d="M3.5 14 6.4 6A2 2 0 0 1 8.3 4.7h7.4A2 2 0 0 1 17.6 6l2.9 8"/><rect x="3.5" y="14" width="17" height="6" rx="1.8"/><path d="M7 17h.01M10 17h.01"/><path d="m9.2 9.4 2 2 3.6-3.8"/>',
  driveOff: '<path d="M3 3l18 18M3.5 14 6.2 6.6M9.5 4.7h6.2A2 2 0 0 1 17.6 6l2.9 8h-6.2M20.5 14v3M10 14H3.5v4.2A1.8 1.8 0 0 0 5.3 20H16M7 17h.01"/>',
  cloudOff: '<path d="M3 3l18 18M7 18a4.5 4.5 0 0 1-1.6-8.7M9.5 5.6A6 6 0 0 1 18 10.5 3.75 3.75 0 0 1 20 15M12 18H7"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14-4.5L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14 4.5l2-2M20 20v-4.5h-4.5"/>',
  alert: '<path d="M12 3 2 20h20L12 3ZM12 10v4M12 17.5h.01"/>',
  user: '<circle cx="12" cy="6.5" r="4" fill="currentColor" stroke="none"/><path d="M4 21v-1a8 8 0 0 1 16 0v1Z" fill="currentColor" stroke="none"/>',
  // The button that folds the desktop drawer.
  sidebar: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="M9.5 5v14"/>',
  // The same with the drawer folded (2 January, on request): its left part is filled.
  sidebarFolded: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="M9.5 5v14H6.5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z" fill="currentColor"/>',
  // Trips (27 December, chosen among six drawings).
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.8 8.2-2.2 5.4-5.4 2.2 2.2-5.4Z"/>',
  infinity: '<path d="M12 12c-2-2.7-4-4-6-4a4 4 0 0 0 0 8c2 0 4-1.3 6-4Zm0 0c2 2.7 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.3-6 4Z"/>',
  more: '<path d="M12 5h.01M12 12h.01M12 19h.01" stroke-width="3"/>',
  userX: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M17 8l4.5 4.5M21.5 8 17 12.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  download: '<path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 20h14"/>',
  upload: '<path d="M12 16V5m-4.5 4.5L12 5l4.5 4.5M5 20h14"/>',
  face: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  closeBold: '<path d="M6 6l12 12M18 6 6 18" stroke-width="2.8"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  euro: '<path d="M17.5 6.5A6.5 6.5 0 0 0 7 9.5v5a6.5 6.5 0 0 0 10.5 3M5 10.5h9M5 13.5h9"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  arrowLeft: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  arrowRight: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  chevronLeft: '<path d="m15 6-6 6 6 6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>',
  store: '<path d="M4 9.5 5.5 4h13L20 9.5M4 9.5h16M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4V8Z"/><circle cx="12" cy="13" r="3.5"/>',
  // Scan of a purchase, whether a photo, an image or a PDF: a receipt in the frame of a scanner.
  scan: '<path d="M3.5 8V5.5a2 2 0 0 1 2-2H8M16 3.5h2.5a2 2 0 0 1 2 2V8M20.5 16v2.5a2 2 0 0 1-2 2H16M8 20.5H5.5a2 2 0 0 1-2-2V16"/><path d="M8 7.5h8v9.5l-2-1.4-2 1.4-2-1.4L8 17V7.5Z"/><path d="M10.8 11h2.4"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m4 18 5-5 4 4 3-3 4 4"/>',
  sort: '<path d="M4 7h9M4 12h6M4 17h3M17 5v14m0 0-3-3m3 3 3-3"/>',
  filter: '<path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4m8-4v4"/>',
  // Periods of Analisi (user's request, 24 November): today's day marked, the previous month, three and twelve months.
  calendarToday: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4m8-4v4"/><rect x="8" y="13" width="3.5" height="3.5" rx="1" fill="currentColor" stroke="none"/>',
  // A whole row of the month marked: the week.
  calendarWeek: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4m8-4v4"/><rect x="6.5" y="12.5" width="11" height="3.5" rx="1" fill="currentColor" stroke="none"/>',
  calendarPrevious: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4m8-4v4M15 15H9m2.5-2.5L9 15l2.5 2.5"/>',
  calendarQuarter: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4m8-4v4M8.5 15h.01M12 15h.01M15.5 15h.01" stroke-width="2.6"/>',
  calendarYear: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4m8-4v4"/><path d="M8.5 13.5h.01M12 13.5h.01M15.5 13.5h.01M8.5 17h.01M12 17h.01M15.5 17h.01" stroke-width="2.4"/>',
  // Sort orders of Spese (user's request, 26 November): newest/oldest first (a calendar with the arrow down/up), highest/lowest amount
  // first (bars, longest/shortest on top).
  sortNewest: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4m8-4v4M12 12.5v5m-2.2-2.2L12 17.5l2.2-2.2"/>',
  sortOldest: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4m8-4v4M12 17.5v-5m-2.2 2.2L12 12.5l2.2 2.2"/>',
  sortAmountHigh: '<path d="M4 6.5h16M4 12h10.5M4 17.5h5" stroke-width="3"/>',
  sortAmountLow: '<path d="M4 6.5h5M4 12h10.5M4 17.5h16" stroke-width="3"/>',
  // Chart types of Analisi: donut, bars (horizontal, longest first, as drawn), blocks (treemap).
  donut: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 4v4.5m6.9 7.5-3.9-2.2"/>',
  bars: '<path d="M5 6.5h13M5 12h9M5 17.5h5" stroke-width="3"/>',
  blocks: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 4v16m0-7h8m-4 0v7"/>',
  wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="4" y="8" width="16" height="11" rx="2"/><path d="M16 13.5h1.5"/>',
  swap: '<path d="M4 8h14m-3-3 3 3-3 3M20 16H6m3-3-3 3 3 3"/>',
  archive: '<rect x="3.5" y="4.5" width="17" height="4" rx="1"/><path d="M5 8.5V18a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18V8.5M10 12h4"/>',
  // Storage and backup (account menu): a database cylinder.
  database: '<ellipse cx="12" cy="6" rx="7.5" ry="2.5"/><path d="M4.5 6v6c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5V6M4.5 12v6c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5v-6"/>',
  // The symbol of Claude (Info, CreatorCredit): the official shape, from Simple Icons.
  claude: '<path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z" fill="currentColor" stroke="none"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9L12 3.5Z"/>',
  coffee: '<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm13 1h2a2.5 2.5 0 0 1 0 5h-2M3 22h16M8 5V2m4 3V2"/>',
  // Shopping lists (navigation, "Lista spesa" mark on expenses).
  checklist: '<path d="m3.5 6.5 1.5 1.5 3-3M3.5 15.5 5 17l3-3M11 7h9.5M11 16h9.5"/>',
  // Notifications (account menu, in-app notices).
  bell: '<path d="M18 16v-5a6 6 0 0 0-12 0v5l-1.5 2h15L18 16Z"/><path d="M10 18a2 2 0 0 0 4 0"/>',
  // Protection of the device archive (page Archiviazione e backup).
  shield: '<path d="M12 3 5 6v5.5c0 4.2 2.9 7.9 7 9.5 4.1-1.6 7-5.3 7-9.5V6l-7-3Z"/>',
  shieldCheck: '<path d="M12 3 5 6v5.5c0 4.2 2.9 7.9 7 9.5 4.1-1.6 7-5.3 7-9.5V6l-7-3Z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><path d="M12 15.5v2"/>',
  shieldAlert: '<path d="M12 3 5 6v5.5c0 4.2 2.9 7.9 7 9.5 4.1-1.6 7-5.3 7-9.5V6l-7-3Z"/><path d="M12 8.5v4.2M12 15.6v.1"/>',
  shieldOff: '<path d="M8 4.7 12 3l7 3v5.5c0 1.8-.5 3.5-1.5 5M16 19a12 12 0 0 1-4 2c-4.1-1.6-7-5.3-7-9.5V7M3 3l18 18"/>',
  template: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
  // Enlarge / reduce a photo (receipt scan): four corners pointing out / in.
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  // An API key.
  key: '<circle cx="8" cy="15.5" r="4"/><path d="m11 12.5 8.5-8.5m-3.5 3.5 3 3"/>',
  // The AI chat of Nuova spesa.
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  send: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
  // Torch of the camera (receipt scan): a lightning bolt.
  flash: '<path d="M13 3 5 13.5h6L10 21l9-11h-6l1-7Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4.5M12 8h.01"/>',
  externalLink: '<path d="M14 4h6v6M10 14 20 4M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  pullRequest: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5V20M13 6h3a2 2 0 0 1 2 2v7.5M15.5 3.5 13 6l2.5 2.5"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 4l-3 16"/>',
  bug: '<rect x="7" y="7" width="10" height="13" rx="5"/><path d="M9 7.5V7a3 3 0 0 1 6 0v.5M12 11v9M7 12H3M21 12h-4M7.5 17 4 19M16.5 17l3.5 2M7.5 9 4 7M16.5 9 20 7"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  typeIcon: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
  palette: '<circle cx="13.5" cy="6.5" r=".6"/><circle cx="17.5" cy="10.5" r=".6"/><circle cx="8.5" cy="7.5" r=".6"/><circle cx="6.5" cy="12.5" r=".6"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.12a1.64 1.64 0 0 1 1.67-1.67H16.4c3.05 0 5.55-2.5 5.55-5.55C21.97 6.01 17.46 2 12 2Z"/>',
  copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>',
} as const;
