import { themeRevealAttribute } from '../theme/themeTransition';
import { viewportMovingAttribute } from '../theme/viewport';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from '../theme/useSizeClass';
import { useTheme } from 'react-native-paper';
import { radius } from '../theme/tokens';
import { backgroundFrameMs, backgroundIdleAttribute, backgroundIntensity, backgroundPace, backgroundPausedAttribute, backgroundUses, defaultBackground, idleAfterMs, type Background } from '../theme/background';

// The background of the app (27 November, on request, after Morphe's "Animazione dello sfondo"): `circles` = a few large soft circles
// drifting very slowly (GlobalStyle, `data-orb`); `rings`, `space`, `snow` and `particles` are drawn on a canvas; `none` draws nothing
// (the glass cards stay over the plain background). Behind everything, never a target; still with reduced motion.
const orbLayout = [
  { size: 0.95, top: -0.18, left: -0.42 },
  { size: 0.8, top: 0.12, left: 0.55 },
  { size: 0.7, top: 0.55, left: -0.3 },
  { size: 0.9, top: 0.78, left: 0.45 },
] as const;

// The `background` preferences (App.tsx). `idleStop`: still after 15 seconds without use.
const BackgroundChoice = createContext<{ kind: Background; intensity: number; idleStop: boolean }>({ kind: defaultBackground, intensity: backgroundIntensity.default, idleStop: false });
export const OrbsProvider = BackgroundChoice.Provider;
const coveredAttribute = 'data-page-background-covered';
let coveringScreens = 0;

// While the document carries one of these the background holds still (a page under a whole screen only counts for the page's own).
export const backgroundHoldAttributes = [themeRevealAttribute, viewportMovingAttribute, backgroundPausedAttribute, coveredAttribute] as const;
export const backgroundHeld = (root: HTMLElement, page: boolean) =>
  backgroundHoldAttributes.some((name) => (page || name !== coveredAttribute) && root.hasAttribute(name));

export function coverPageBackground(): () => void {
  const root = document.documentElement;
  if (++coveringScreens === 1) root.setAttribute(coveredAttribute, '');
  return () => {
    if (--coveringScreens === 0) root.removeAttribute(coveredAttribute);
  };
}

// The chosen animation, for a card that shows it in miniature (the Info header, 27 November, on request).
export const useBackgroundAnimation = () => useContext(BackgroundChoice);

// The canvas animations (not `circles`, `none`) drawn inside a small card, in the given ink: the card's own discs stand for `circles`.
export function MotionBackdrop({ ink }: { ink: string }) {
  const { kind, intensity } = useBackgroundAnimation();
  return kind === 'circles' || kind === 'none' || intensity === 0 ? null : <Canvas kind={kind} ink={ink} opacity={intensity / 100} />;
}

export function Orbs({ color, page = false, stableViewport = false }: { color: string; page?: boolean; stableViewport?: boolean }) {
  const { kind, intensity } = useBackgroundAnimation();
  if (kind === 'none' || intensity === 0) return null;
  return kind === 'circles' ? <Circles color={color} opacity={intensity / 100} stableViewport={stableViewport} /> : <Canvas kind={kind} opacity={intensity / 100} page={page} stableViewport={stableViewport} />;
}

function Circles({ color, opacity, stableViewport }: { color: string; opacity: number; stableViewport: boolean }) {
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const { idleStop } = useBackgroundAnimation();
  const host = useRef<unknown>(null);
  useEffect(() => {
    const node = host.current as HTMLElement | null;
    if (!node || !idleStop) return;
    let timer: ReturnType<typeof setTimeout> | undefined, last = -Infinity;
    const onUse = () => {
      const now = performance.now();
      // Moves and scrolls come in bursts: one restart of the wait every half second is enough.
      if (now - last < 500) return;
      last = now;
      clearTimeout(timer);
      node.removeAttribute(backgroundIdleAttribute);
      timer = setTimeout(() => node.setAttribute(backgroundIdleAttribute, ''), idleAfterMs);
    };
    const onVisibility = () => { if (!document.hidden) onUse(); };
    for (const type of backgroundUses) window.addEventListener(type, onUse, { capture: true, passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    onUse();
    return () => {
      clearTimeout(timer);
      node.removeAttribute(backgroundIdleAttribute);
      for (const type of backgroundUses) window.removeEventListener(type, onUse, { capture: true });
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [idleStop]);
  const side = box ? Math.max(Math.min(box.width, 900), 360) : 0;
  return (
    <View ref={host as never} pointerEvents="none" aria-hidden style={[styles.orbs, stableViewport && stableHeight, { opacity }]} onLayout={(event) => setBox(event.nativeEvent.layout)}>
      {box && orbLayout.map((orb, index) => (
        <View key={index} {...{ dataSet: { orb: String(index) } }} style={[styles.orb, {
          backgroundColor: color, width: side * orb.size, height: side * orb.size,
          top: box.height * orb.top, left: box.width * orb.left,
        }]} />
      ))}
    </View>
  );
}

type Mote = { x: number; y: number; r: number; vx: number; vy: number; phase: number; speed: number };
type Ring = { x: number; y: number; age: number; period: number; max: number };

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const connectionDistance = 110;
const count = (kind: Background, w: number, h: number) => {
  const area = (w * h) / (390 * 800);
  return Math.round(Math.min(kind === 'space' ? 90 : kind === 'snow' ? 46 : 54, (kind === 'space' ? 70 : kind === 'snow' ? 34 : 40) * Math.max(area, 0.1)));
};

function Canvas({ kind, ink: given, opacity, page = false, stableViewport = false }: { kind: Background; ink?: string; opacity: number; page?: boolean; stableViewport?: boolean }) {
  const { colors } = useTheme();
  const host = useRef<unknown>(null);
  const reduce = useReducedMotion();
  // Read by the running loop: changing the preference must not build a new animation.
  const { idleStop } = useBackgroundAnimation();
  const stopsIdle = useRef(idleStop);
  const wake = useRef<(() => void) | null>(null);
  // Light ink on dark, dark ink on light: the dots and flakes read on either background.
  const ink = given ?? colors.onSurface;
  useEffect(() => {
    const node = host.current as HTMLElement | null;
    if (!node) return;
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    node.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) { canvas.remove(); return; }
    let w = 0, h = 0, motes: Mote[] = [], rings: Ring[] = [], frame: number | null = null, last = 0;
    const setup = () => {
      const box = { width: node.clientWidth, height: node.clientHeight };
      if (box.width === w && box.height === h) return false;
      const oldWidth = w, oldHeight = h;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(box.width, 1); h = Math.max(box.height, 1);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (oldWidth && oldHeight) {
        for (const point of [...motes, ...rings]) {
          point.x *= w / oldWidth;
          point.y *= h / oldHeight;
        }
        return true;
      }
      if (kind === 'rings') {
        rings = Array.from({ length: 5 }, (_, i) => ({ x: rand(0.1, 0.9) * w, y: rand(0.1, 0.9) * h, age: i / 5, period: rand(24, 36), max: rand(0.35, 0.6) * Math.min(Math.max(w, 400), 900) }));
      } else {
        motes = Array.from({ length: count(kind, w, h) }, () => kind === 'snow'
          ? { x: rand(0, w), y: rand(0, h), r: rand(1.2, 4), vx: rand(-4, 4), vy: rand(14, 34), phase: rand(0, 6.28), speed: rand(0.4, 1) }
          : kind === 'space'
            ? { x: rand(0, w), y: rand(0, h), r: rand(0.4, 1.7), vx: rand(-1.5, 1.5), vy: rand(-1.5, 1.5), phase: rand(0, 6.28), speed: rand(0.3, 1.2) }
            : { x: rand(0, w), y: rand(0, h), r: rand(0.8, 2.4), vx: rand(-11, 11), vy: rand(-11, 11), phase: 0, speed: 1 });
      }
      return true;
    };
    const draw = (t: number, dt: number) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = ink; ctx.fillStyle = ink;
      if (kind === 'rings') {
        for (const ring of rings) {
          ring.age = (ring.age + dt / ring.period) % 1;
          for (let k = 0; k < 3; k++) {
            const a = (ring.age + k * 0.12) % 1;
            ctx.globalAlpha = 0.16 * (1 - a) ** 2; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.arc(ring.x, ring.y, 6 + a * ring.max, 0, 6.2832); ctx.stroke();
          }
        }
      } else {
        for (const m of motes) {
          m.x += m.vx * dt; m.y += m.vy * dt;
          if (kind === 'snow') m.x += Math.sin(t * m.speed + m.phase) * 6 * dt;
          if (m.x < -10) m.x = w + 10; else if (m.x > w + 10) m.x = -10;
          if (m.y < -10) m.y = h + 10; else if (m.y > h + 10) m.y = -10;
          const twinkle = kind === 'space' ? 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * m.speed * 1.6 + m.phase)) : kind === 'snow' ? 0.5 : 0.4;
          ctx.globalAlpha = twinkle;
          if (kind === 'snow' && m.r > 2.8) { // the larger flakes get six arms
            ctx.lineWidth = 1; ctx.beginPath();
            for (let a = 0; a < 3; a++) { const x = Math.cos(a * 1.0472 + m.phase) * m.r * 1.6, y = Math.sin(a * 1.0472 + m.phase) * m.r * 1.6; ctx.moveTo(m.x - x, m.y - y); ctx.lineTo(m.x + x, m.y + y); }
            ctx.stroke();
          } else { ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 6.2832); ctx.fill(); }
        }
        if (kind === 'particles') { // near particles are joined by a faint line
          ctx.lineWidth = 0.8;
          for (let i = 0; i < motes.length; i++) for (let j = i + 1; j < motes.length; j++) {
            const a = motes[i]!, b = motes[j]!;
            const dx = a.x - b.x, dy = a.y - b.y;
            const distanceSquared = dx * dx + dy * dy;
            if (distanceSquared >= connectionDistance ** 2) continue;
            ctx.globalAlpha = 0.14 * (1 - Math.sqrt(distanceSquared) / connectionDistance);
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;
    };
    const root = document.documentElement;
    const covered = () => page && root.hasAttribute(coveredAttribute);
    const canAnimate = () => !reduce && !document.hidden && !backgroundHeld(root, page);
    let painted = false;
    // `clock` advances only with the drawing, so nothing jumps after a stop. The next frame is asked for only when it is due (a timer,
    // then the frame): a callback on every frame of the screen would keep the browser awake.
    let clock = 0, active = performance.now(), timer: ReturnType<typeof setTimeout> | null = null;
    const stop = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      if (timer !== null) clearTimeout(timer);
      frame = null; timer = null;
    };
    const tick = (now: number) => {
      frame = null;
      if (!canAnimate()) return;
      const pace = backgroundPace(now - active, stopsIdle.current);
      if (pace === 0) return;
      const dt = Math.min(Math.max(now - last, 0) / 1000, 0.1) * pace;
      clock += dt;
      draw(clock, dt);
      painted = true;
      last = now;
      timer = setTimeout(() => { timer = null; frame = requestAnimationFrame(tick); }, backgroundFrameMs - 5);
    };
    const resize = () => {
      const changed = setup();
      if (changed || !painted) {
        draw(clock, 0);
        painted = true;
      }
    };
    const syncAnimation = () => {
      if (!canAnimate()) {
        stop();
        if (!document.hidden && !painted) resize();
        return;
      }
      if (frame !== null || timer !== null) return;
      setup();
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const revealObserver = new MutationObserver(syncAnimation);
    if (!reduce) revealObserver.observe(root, { attributeFilter: backgroundHoldAttributes.filter((name) => page || name !== coveredAttribute) });
    const onVisibility = () => {
      if (reduce && !document.hidden) resize();
      active = performance.now();
      syncAnimation();
    };
    const onUse = () => { active = performance.now(); syncAnimation(); };
    if (!reduce) wake.current = onUse;
    if (!reduce) for (const type of backgroundUses) window.addEventListener(type, onUse, { capture: true, passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    syncAnimation();
    // A full-screen backdrop is clipped above the IME. Only a real box resize needs a new bitmap.
    const observer = new ResizeObserver(() => {
      if (!document.hidden && (!covered() || reduce)) resize();
    });
    observer.observe(node);
    return () => {
      stop();
      wake.current = null;
      for (const type of backgroundUses) window.removeEventListener(type, onUse, { capture: true });
      document.removeEventListener('visibilitychange', onVisibility);
      revealObserver.disconnect();
      observer.disconnect();
      canvas.remove();
    };
  }, [kind, ink, page, reduce]);
  // Applied at once: a stopped animation starts again.
  useEffect(() => { stopsIdle.current = idleStop; wake.current?.(); }, [idleStop]);
  return <View ref={host as never} pointerEvents="none" aria-hidden style={[styles.orbs, stableViewport && stableHeight, { opacity }]} />;
}

const stableHeight = { bottom: 'auto', height: 'var(--nummo-backdrop-height, 100%)' } as const;

const styles = StyleSheet.create({
  orbs: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  orb: { position: 'absolute', borderRadius: radius.pill },
});
