import { useEffect, useId, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { backgroundFrameMs, backgroundPace, backgroundUses } from '../theme/background';
import { snowColors } from '../theme/tokens';
import { useReducedMotion, useSizeClass } from '../theme/useSizeClass';
import { backgroundHeld, backgroundHoldAttributes, useBackgroundAnimation } from './Orbs';
import { breakSnow, createSnowBurst } from './snowBurst';
import { cornerDrop, snowCells, snowGrowth, snowHeight, snowLevel, snowLip, snowPaths, wipedCells } from './snowGeometry';

const growMs = 25_000;
// The pace of the background, each step on a frame of the screen (ten a second were visible, 25 December); none once it is grown.
const stepMs = backgroundFrameMs;
const longestStepMs = 200; // a slow device catches up, a pause does not
// Wiping: half the width a pointer clears, and how far from the snow it still counts. A finger is wider and less precise.
const brushes = { mouse: { half: 14, above: 4, below: 4 }, touch: { half: 20, above: 14, below: 8 } } as const;

// Snow that settles on the top edge of a card while the background is "Neve" (25 December, on request). Put it beside the card, in a
// parent of the same size: the card clips its own content. It takes no room and no touches, starts from nothing each time its page
// opens, and grows only while the background moves; with reduced motion it is there from the start, still.
// A finger passed over it, or the mouse pressed on it, wipes it away there (25 December, on request): it breaks
// into lumps that jump and fall behind the card (snowBurst.ts), and settles again at once, as it did at first. With reduced motion
// there are no lumps, and it comes back whole after the same time.
// On desktop it lies on the large panel of the page (`panel`, AppShell) and not on the cards inside it (25 December, on request).
export function SnowPile({ radius, panel = false }: { radius: number; panel?: boolean }) {
  const desktop = useSizeClass() === 'expanded';
  const { kind, intensity, idleStop } = useBackgroundAnimation();
  return kind === 'snow' && intensity > 0 && desktop === panel ? <Pile radius={radius} idleStop={idleStop} /> : null;
}

function Pile({ radius, idleStop }: { radius: number; idleStop: boolean }) {
  const { dark } = useTheme();
  const reduce = useReducedMotion();
  const svg = useRef<SVGSVGElement>(null);
  const body = useRef<SVGPathElement>(null);
  const crest = useRef<SVGPathElement>(null);
  const cells = useRef<number[]>([]); // ms of snow on each stretch, kept when a preference changes
  const gradient = useId();
  // A page left (Activity hides it and takes its effects away, but keeps the refs) starts again when it is opened. Not in the effect
  // below, which also runs again when a preference changes.
  useEffect(() => () => {
    cells.current = [];
    body.current?.removeAttribute('d');
    crest.current?.removeAttribute('d');
  }, []);
  const ink = dark ? snowColors.dark : snowColors.light;
  useEffect(() => {
    const node = svg.current;
    if (!node) return;
    const root = document.documentElement;
    let width = 0, last = 0, active = performance.now(), timer: ReturnType<typeof setTimeout> | null = null, frame = 0;
    const growthOf = (ms: number) => reduce ? (ms < growMs ? 0 : 1) : snowGrowth(ms, growMs);
    const layer = node.parentElement!;
    const burst = createSnowBurst(layer, radius, { fill: dark ? snowColors.dark.top : snowColors.light.top, outline: dark ? null : snowColors.light.outline });
    // The card is what this lies beside, or the first of a list (Fondi, Liste).
    const cardSize = () => {
      const beside = layer.previousElementSibling, card = beside?.getAttribute('role') === 'list' ? beside.firstElementChild : beside;
      return { width, height: (card as HTMLElement | null)?.offsetHeight ?? 0 };
    };
    const draw = () => {
      const paths = snowPaths(width, radius, snowLevel(cells.current, growthOf));
      body.current?.setAttribute('d', paths.body);
      crest.current?.setAttribute('d', paths.crest);
    };
    const pace = (now: number) => reduce ? (document.hidden ? 0 : 1) : document.hidden || backgroundHeld(root, true) ? 0 : backgroundPace(now - active, idleStop);
    const settled = () => cells.current.every((ms) => ms >= growMs);
    const stop = () => { if (timer !== null) clearTimeout(timer); timer = null; cancelAnimationFrame(frame); };
    // `timer` stays set until the step is done, so only one is ever waiting. Not a frame loop: nothing runs between two steps.
    const next = () => { timer = setTimeout(() => { frame = requestAnimationFrame(tick); }, stepMs - 8); };
    const tick = () => {
      timer = null;
      const now = performance.now(), speed = pace(now);
      if (speed === 0) return;
      const passed = Math.min(now - last, longestStepMs) * speed;
      cells.current = cells.current.map((ms) => Math.min(growMs, ms + passed));
      last = now;
      draw();
      if (!settled()) next();
    };
    const sync = () => {
      if (timer !== null || width === 0 || settled() || pace(performance.now()) === 0) return;
      last = performance.now();
      next();
    };
    const onUse = () => { active = performance.now(); sync(); };
    // No width = not shown: the next time it starts again.
    const size = new ResizeObserver(() => {
      width = node.clientWidth;
      burst.stop(); // its canvas has the old size
      if (width === 0) { stop(); cells.current = []; return; }
      // Resized: what is there stays, the new room is as covered as the rest.
      const before = cells.current, fresh = before.length > 0 ? Math.max(...before) : reduce ? growMs : 0;
      cells.current = Array.from({ length: snowCells(width) }, (_, cell) => before[cell] ?? fresh);
      draw();
      onUse();
    });
    size.observe(node);
    // Listened to on the window, so nothing is taken from the page and a finger may miss the snow a little. Touch events and not pointer ones, which end as soon as the page scrolls.
    let from: { x: number; at: number } | null = null; // where the pointer was on the snow, to clear the whole way between two events
    const wipe = (clientX: number, clientY: number, target: EventTarget | null, brush: (typeof brushes)[keyof typeof brushes]): boolean => {
      const before = from;
      from = null;
      if (width === 0 || !(target instanceof Node) || node.closest('[inert]')) return false;
      // Not through what covers the snow: the bars over the page, a screen or a dialog.
      if (!(node.closest('[data-app-panel]') ?? node.closest('[data-app-shell]'))?.contains(target)) return false;
      const box = node.getBoundingClientRect(), x = clientX - box.left;
      if (x < 0 || x > width) return false;
      const y = clientY - box.top - cornerDrop(x, width, radius);
      if (y < -snowHeight - brush.above || y > snowLip + brush.below) return false;
      const at = performance.now(), start = before?.x ?? x;
      from = { x, at };
      const [first, last] = wipedCells(cells.current.length, width, Math.min(x, start) - brush.half, Math.max(x, start) + brush.half);
      if (!reduce) {
        const sweep = before ? (x - before.x) / Math.max(8, at - before.at) * 1000 : 0;
        burst.add(breakSnow(cells.current.slice(first, last + 1).map(growthOf), first, width, radius, sweep), cardSize);
      }
      cells.current.fill(0, first, last + 1);
      draw();
      onUse();
      return true;
    };
    const onMouseDown = (event: MouseEvent) => {
      from = null;
      // No text selected while wiping.
      if (event.button === 0 && wipe(event.clientX, event.clientY, event.target, brushes.mouse)) event.preventDefault();
    };
    const onMouseMove = (event: MouseEvent) => { if (event.buttons & 1) wipe(event.clientX, event.clientY, event.target, brushes.mouse); };
    const onTouch = (event: TouchEvent) => {
      if (event.type === 'touchstart') from = null;
      const touch = event.touches[0];
      if (touch) wipe(touch.clientX, touch.clientY, touch.target, brushes.touch);
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('touchstart', onTouch, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    const holds = new MutationObserver(sync);
    document.addEventListener('visibilitychange', onUse);
    if (!reduce) {
      holds.observe(root, { attributeFilter: [...backgroundHoldAttributes] });
      if (idleStop) for (const type of backgroundUses) window.addEventListener(type, onUse, { capture: true, passive: true });
    }
    return () => {
      stop();
      burst.stop();
      size.disconnect();
      holds.disconnect();
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('touchstart', onTouch);
      window.removeEventListener('touchmove', onTouch);
      document.removeEventListener('visibilitychange', onUse);
      for (const type of backgroundUses) window.removeEventListener(type, onUse, { capture: true });
    };
  }, [radius, reduce, idleStop, dark]);
  return (
    <View pointerEvents="box-none" aria-hidden style={styles.layer}>
      <svg ref={svg} data-snow-pile focusable="false" style={{ display: 'block', width: '100%', height: 1, overflow: 'visible', pointerEvents: 'none' }}>
        <defs>
          <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={-snowHeight} y2={snowLip}>
            <stop offset="0" stopColor={ink.top} />
            <stop offset="1" stopColor={ink.base} />
          </linearGradient>
        </defs>
        <path ref={body} fill={`url(#${gradient})`} />
        <path ref={crest} fill={ink.outline} />
      </svg>
      {/* Along the snow a finger moving sideways only wipes: without this Chrome goes back a page. Scrolling up and down still works.
          Only just over the edge: the card under it may be a button. */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: -snowHeight - 3, height: snowHeight + 3 + snowLip + 2, touchAction: 'pan-y', pointerEvents: 'auto' }} />
    </View>
  );
}

const styles = StyleSheet.create({ layer: { position: 'absolute', top: 0, left: 0, right: 0, height: 1 } });
