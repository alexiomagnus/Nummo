// Light ↔ dark switch as a Material 3 Expressive circular reveal (23 November, on request): the new theme grows from the
// control that asked for it (the top-bar button or the "Tema" chip) over the old one, on a soft spring (`themeRevealSpring`).
// Web View Transitions API: the browser snapshots the old page, the update runs, and only the new
// snapshot is clipped by a growing circle. Without the API (older browsers), with reduced motion or when nothing visible
// changes, the theme switches at once, as before.

import { holdDocumentChrome } from './bootTheme.ts';

export type Spring = Readonly<{ stiffness: number; damping: number; mass: number }>;
export type Point = Readonly<{ x: number; y: number }>;
type Rect = Readonly<{ left: number; top: number; width: number; height: number }>;

// Softer than the expressive slow spatial spring (ratio 0.8, stiffness 200), first used and found hurried (23 November, on
// request): there the circle reached 90 % of its radius in 215 ms, so the visible part was over almost at once. Stiffness 80
// (410 ms) was still a little brisk (24 December, on request). Ratio 0.95 and stiffness 50: no visible bounce, 90 % at about
// 520 ms, settled in under 1 s. Same RN-style parameters as
// `spatialSpring` in tokens.ts.
export const themeRevealSpring: Spring = { stiffness: 50, damping: 0.95 * 2 * Math.sqrt(50), mass: 1 };
// The new theme also fades in while the circle is small, so that it does not start as a hard disc. Opacity only: no repaint.
export const themeRevealFade = 260;

// Step response of a damped spring from 0 to 1 at time `t` (seconds). Under-damped only (ratio < 1), as every M3 spring.
export function springValue(spring: Spring, t: number): number {
  const omega = Math.sqrt(spring.stiffness / spring.mass);
  const ratio = spring.damping / (2 * Math.sqrt(spring.stiffness * spring.mass));
  if (ratio >= 1) return 1 - Math.exp(-omega * t) * (1 + omega * t);
  const damped = omega * Math.sqrt(1 - ratio * ratio);
  return 1 - Math.exp(-ratio * omega * t) * (Math.cos(damped * t) + (ratio * omega / damped) * Math.sin(damped * t));
}

// The spring as a CSS `linear()` easing and the time it takes to settle within `precision` of the end, so a Web
// Animation follows it exactly (the overshoot included) with a fixed duration.
export function springEasing(spring: Spring, precision = 0.002, steps = 40): { easing: string; duration: number } {
  const omega = Math.sqrt(spring.stiffness / spring.mass);
  const ratio = Math.min(spring.damping / (2 * Math.sqrt(spring.stiffness * spring.mass)), 0.999);
  // The envelope e^(−ζωt)/√(1−ζ²) bounds the distance from the end: past this time the motion is invisible.
  const seconds = Math.log(1 / (precision * Math.sqrt(1 - ratio * ratio))) / (ratio * omega);
  const points = Array.from({ length: steps + 1 }, (_, i) => i === steps ? 1 : springValue(spring, (seconds * i) / steps));
  return { easing: `linear(${points.map((value) => Number(value.toFixed(4))).join(', ')})`, duration: Math.round(seconds * 1000) };
}

// Clicks wait for the end of the reveal: its last, invisible part is cut a little earlier than in the other springs.
export const themeRevealTiming = () => springEasing(themeRevealSpring, 0.005);

// Radius that covers the whole viewport from `origin`: the distance to the farthest corner.
export function revealRadius(origin: Point, width: number, height: number): number {
  return Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y));
}

// Centre of the control that changed the theme (the focused one: a tap or a key focuses it), or of the viewport when there
// is none or it is out of view.
export function revealOrigin(rect: Rect | null, width: number, height: number): Point {
  const centre = { x: width / 2, y: height / 2 };
  if (!rect || rect.width <= 0 || rect.height <= 0) return centre;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  return x >= 0 && x <= width && y >= 0 && y <= height ? { x, y } : centre;
}

// Fraction of the final radius at which the circle covers the whole top edge of the window (where the status bar and the
// browser's address bar sit): the distance from the origin to the farther top corner.
export function topEdgeCover(origin: Point, width: number, radius: number): number {
  if (!(radius > 0)) return 0;
  return Math.min(1, Math.hypot(Math.max(origin.x, width - origin.x), origin.y) / radius);
}

// First time (ms) at which the spring reaches `fraction` of its course, within `duration` (the reveal's whole length).
export function springTimeAt(spring: Spring, fraction: number, duration: number): number {
  if (fraction <= 0) return 0;
  for (let ms = 0; ms <= duration; ms += 4) if (springValue(spring, ms / 1000) >= fraction) return ms;
  return duration;
}

type ViewTransition = { ready: Promise<void>; finished: Promise<void> };
type TransitionDocument = Document & { startViewTransition?: (update: () => void) => ViewTransition };

// Attribute that turns off CSS transitions while the new snapshot is taken (GlobalStyle): without it, controls with a
// colour transition would fade from the old colours inside the circle.
export const themeSwitchAttribute = 'data-theme-switching';
// Set from the start of the switch to the end of the reveal (28 November, on report: the reveal sometimes dragged): the live new
// snapshot repaints the whole page every frame, so what moves on its own behind the glass (the drifting circles in CSS, the
// canvas animations of Orbs.tsx) stands still meanwhile; it would also make every blurred layer over it recompute its blur.
export const themeRevealAttribute = 'data-theme-revealing';

// Runs `apply` (which must commit synchronously: flushSync) inside a view transition revealed from `origin`.
export function switchTheme(doc: Document, apply: () => void, options: { reducedMotion: boolean }): void {
  const view = doc.defaultView;
  const start = (doc as TransitionDocument).startViewTransition;
  if (!view || !start || options.reducedMotion || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    apply();
    return;
  }
  const width = view.innerWidth;
  const height = view.innerHeight;
  const focused = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement.getBoundingClientRect() : null;
  const origin = revealOrigin(focused, width, height);
  const radius = revealRadius(origin, width, height);
  const root = doc.documentElement;
  root.setAttribute(themeSwitchAttribute, '');
  root.setAttribute(themeRevealAttribute, '');
  // The bars keep the old colour until the circle has covered the top edge of the page (holdDocumentChrome): at the top
  // they then always match the page under them. With one colour for both bars (theme-color, the Android app), the bottom
  // one changes a little before the circle gets there; it used to change at the very start for both.
  const releaseChrome = holdDocumentChrome();
  let transition: ViewTransition;
  try {
    transition = start.call(doc, apply);
  } catch {
    root.removeAttribute(themeSwitchAttribute);
    root.removeAttribute(themeRevealAttribute);
    releaseChrome();
    apply();
    return;
  }
  const spring = themeRevealTiming();
  const easing = view.CSS?.supports?.('animation-timing-function', 'linear(0, 1)') ? spring.easing : 'cubic-bezier(0.05, 0.7, 0.1, 1)';
  const at = `${origin.x}px ${origin.y}px`;
  const chromeAt = springTimeAt(themeRevealSpring, topEdgeCover(origin, width, radius), spring.duration);
  transition.ready.then(() => {
    root.removeAttribute(themeSwitchAttribute);
    root.animate({ clipPath: [`circle(0px at ${at})`, `circle(${radius}px at ${at})`] },
      { duration: spring.duration, easing, pseudoElement: '::view-transition-new(root)' });
    root.animate({ opacity: [0, 1] }, { duration: themeRevealFade, easing: 'ease-out', pseudoElement: '::view-transition-new(root)' });
    setTimeout(releaseChrome, chromeAt);
  }, () => { root.removeAttribute(themeSwitchAttribute); releaseChrome(); });
  const endReveal = () => root.removeAttribute(themeRevealAttribute);
  transition.finished.catch(() => undefined).finally(() => { root.removeAttribute(themeSwitchAttribute); endReveal(); releaseChrome(); });
}

// A choice of theme that keeps the same look ("Sistema" on a device already in that theme): two equal pages would make the reveal
// invisible, so a soft tinted wave takes its place, from the same control, with the same spring and time (24 December, on request).
// Transform and opacity only.
export function waveTheme(doc: Document, color: string, options: { reducedMotion: boolean }): void {
  const view = doc.defaultView;
  if (!view || options.reducedMotion || !doc.body?.animate) return;
  const focused = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement.getBoundingClientRect() : null;
  const origin = revealOrigin(focused, view.innerWidth, view.innerHeight);
  const radius = revealRadius(origin, view.innerWidth, view.innerHeight);
  const layer = doc.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.themeWave = 'true';
  Object.assign(layer.style, { position: 'fixed', inset: '0', overflow: 'hidden', pointerEvents: 'none', zIndex: '2147483647' });
  const wave = doc.createElement('div');
  Object.assign(wave.style, { position: 'absolute', left: `${origin.x - radius}px`, top: `${origin.y - radius}px`, width: `${radius * 2}px`, height: `${radius * 2}px`,
    borderRadius: '50%', background: `radial-gradient(closest-side, transparent 35%, ${color})` });
  layer.append(wave);
  doc.querySelectorAll('[data-theme-wave]').forEach((previous) => previous.remove());
  doc.body.append(layer);
  const spring = themeRevealTiming();
  const easing = view.CSS?.supports?.('animation-timing-function', 'linear(0, 1)') ? spring.easing : 'cubic-bezier(0.05, 0.7, 0.1, 1)';
  wave.animate({ transform: ['scale(0)', 'scale(1)'] }, { duration: spring.duration, easing, fill: 'both' });
  wave.animate({ opacity: [0, 0.4, 0] }, { duration: spring.duration * 0.8, easing: 'ease-out', fill: 'both' })
    .finished.catch(() => undefined).finally(() => layer.remove());
}
