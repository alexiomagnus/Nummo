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

// The last, invisible part of the reveal is cut a little earlier than in the other springs.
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

// Fraction of the final radius at which the circle is under the icons of the status bar, at both sides of the top edge. Not the very
// corners: from "Tema" in Settings they are the farthest points, so the icons changed only when the spring had stopped, half a second
// after the page under them (white on white, seen on a Pixel 8 on 24 December).
const barIcons = { side: 0.15, middle: 24 };
export function topEdgeCover(origin: Point, width: number, radius: number): number {
  if (!(radius > 0)) return 0;
  const side = width * barIcons.side;
  return Math.min(1, Math.hypot(Math.max(origin.x - side, width - side - origin.x), origin.y - barIcons.middle) / radius);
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

// A reveal in progress. The theme can be asked for again (`forwardPress`) before the circle has finished (24 December, on report):
// the circle then goes back from where it is and the old theme is committed when it has closed, while only the old snapshot is
// visible; a third press sends it out again. `starting`: the browser is still taking the snapshots; `ending`: the circle has
// arrived and the snapshots are about to go.
// `back`: the last choice is the one drawn on the page the reveal started from, so the circle may close over that picture.
type Reveal = { readonly to: boolean; readonly shown: string | undefined; readonly lifted: boolean; aim: boolean; back: boolean; request: (() => void) | null; phase: 'starting' | 'moving' | 'ending'; steer: () => void };
const reveals = new WeakMap<Document, Reveal>();

// The look (dark or not) the reveal in progress is heading to; null without one. While the circle goes back it differs from the
// theme on the page, so the next press must be read against this one.
export const themeAim = (doc: Document): boolean | null => reveals.get(doc)?.aim ?? null;

// A circle sent back, or out again, moves at once from where it is. It never replays the opening backwards: the spring's long
// tail made the answer 200 ms late, and a reversal at time zero jumps to the end (a flash of the whole new page).
export const steerEasing = 'cubic-bezier(0.25, 0.1, 0.25, 1)';
// Closing keeps its speed to the end: a slow tail left an invisible circle, and the choice pressed was drawn a quarter of a second late.
export const closeEasing = 'cubic-bezier(0.25, 0.1, 0.65, 0.85)';
// The old page is only a picture: with "Sistema" selected on it, it cannot show "Scuro" chosen meanwhile, and the selection jumped after the
// circle had closed (24 December, on report). Such a choice lets the circle finish quickly and opens its own, from the control pressed.
export const rushDuration = (from: number): number => Math.round(90 + 130 * (1 - from));
export const steerDuration = (from: number, target: 0 | 1): number => Math.round(200 + 260 * Math.abs(target - from));

// Runs `task` once no reveal is in progress: at once, or after the current one. For work that would freeze the circle. Returns the cancel.
const waiting = new WeakMap<Document, Set<() => void>>();
export function afterReveal(doc: Document, task: () => void): () => void {
  if (!reveals.has(doc)) { task(); return () => undefined; }
  const tasks = waiting.get(doc) ?? new Set<() => void>();
  waiting.set(doc, tasks);
  tasks.add(task);
  return () => { tasks.delete(task); };
}
function runWaiting(doc: Document): void {
  if (reveals.has(doc)) return;
  const tasks = [...waiting.get(doc) ?? []];
  waiting.delete(doc);
  tasks.forEach((task) => task());
}

// From the end of the circle to the night mode sent to Android (GlobalStyle), whose answer is then believed (App).
export const nightModeDelay = 600;

// Marks what changes the theme (the top-bar button, "Tema" in Settings): its buttons still answer during a reveal.
export const themeControl = { dataSet: { themeControl: 'true' } } as object;

// While the snapshots are up the browser does not hit-test the page: every press lands on the root element, whatever
// `pointer-events` says (Chromium). A press over a theme control is passed on to it.
function forwardPress(event: MouseEvent): void {
  const doc = event.currentTarget as Document;
  if (event.target !== doc.documentElement) return;
  const under = [...doc.querySelectorAll<HTMLElement>('[data-theme-control] :is(button, [role="button"], [role="radio"])')].find((control) => {
    const { left, right, top, bottom } = control.getBoundingClientRect();
    return right > left && event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom && !control.closest('[inert], [aria-hidden="true"]');
  });
  // The next circle starts from the focused control: `click` alone would leave it on the previous one.
  under?.focus({ preventScroll: true });
  under?.click();
}

// The "Tema" choice in Settings (ThemePicker). During a reveal it is a layer of its own, live above the two pages: it answers each press at
// once, while in a picture the selection could only change after the circle (24 December, on request). Only when nothing covers it: the
// layer would be drawn above the bars too.
export const themeChoice = { dataSet: { themeControl: 'true', themeChoice: 'true' } } as object;
export const themeChoiceLayer = 'theme-choice';
export const themeChoiceTop = 'theme-choice-top';
export const themeTopAttribute = 'data-theme-top';
// Its tiles exist in both looks, each a layer of the transition: those of the new one on top, clipped by the page's own circle. Clipped
// inside the page instead, they made the WebView draw it again in blocks, with pieces of the other look in between.
type Lifted = { origin: Point; top: boolean; raise: () => void; drop: () => void };
function liftChoice(doc: Document, dark: boolean, origin: Point): Lifted | null {
  const choice = [...doc.querySelectorAll?.<HTMLElement>('[data-theme-choice]') ?? []].find((element) => element.getBoundingClientRect().width > 0);
  if (!choice) return null;
  const { left, right, top, bottom } = choice.getBoundingClientRect();
  const middle = (top + bottom) / 2;
  const free = [[left + 24, top + 2], [right - 24, top + 2], [left + 24, middle], [right - 24, middle], [left + 24, bottom - 2], [right - 24, bottom - 2]]
    .every(([x, y]) => { const hit = doc.elementFromPoint(x!, y!); return hit !== null && choice.contains(hit); });
  if (!free) return null;
  const tilesOf = (look: boolean) => choice.querySelector<HTMLElement>(`[data-theme-tiles="${look ? 'dark' : 'light'}"]`);
  const above = tilesOf(dark);
  const below = tilesOf(!dark) ?? choice;
  below.style.setProperty('view-transition-name', themeChoiceLayer);
  return { origin: { x: origin.x - left, y: origin.y - top }, top: above !== null,
    // Once the old page is pictured: earlier, both looks would show at once.
    raise: () => { above?.style.setProperty('view-transition-name', themeChoiceTop); above?.setAttribute(themeTopAttribute, ''); },
    drop: () => {
      below.style.removeProperty('view-transition-name');
      above?.style.removeProperty('view-transition-name');
      above?.removeAttribute(themeTopAttribute);
    } };
}

// Runs `apply` (which must commit synchronously: flushSync) inside a view transition revealed from `origin`. `dark`: the look
// `apply` leads to. During a reveal the request steers the circle instead of starting another one: back over the old page, or, when
// that page shows another choice (`shown` at the start, `choice` now), on to the end and then a circle of its own.
export function switchTheme(doc: Document, apply: () => void, options: { reducedMotion: boolean; dark: boolean; choice?: string; shown?: () => string }): void {
  const current = reveals.get(doc);
  if (current) {
    current.aim = options.dark;
    current.back = current.lifted || options.choice === undefined || options.choice === current.shown;
    current.request = apply;
    current.steer();
    return;
  }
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
  // The bars keep the old colour until the circle has reached their icons (holdDocumentChrome): at the top
  // they then always match the page under them. With one colour for both bars (theme-color, the Android app), the bottom
  // one changes a little before the circle gets there; it used to change at the very start for both.
  const releaseChrome = holdDocumentChrome();
  const cover = topEdgeCover(origin, width, radius);
  const at = `${origin.x}px ${origin.y}px`;
  const layer = '::view-transition-new(root)';
  // Where the circle is going and where it started from, as fractions of the radius.
  let target: 0 | 1 = 1;
  let from = 0;
  let circle: Animation | null = null;
  let hold: Animation | null = null;
  let tilesCircle: Animation | null = null;
  let chromeTimer: ReturnType<typeof setTimeout> | undefined;
  const takeRequest = () => { const request = reveal.request; reveal.request = null; return request; };
  const arrive = () => {
    reveal.phase = 'ending';
    if (target === 0) {
      // Commits the old theme without colour transitions, hidden by the closed circle.
      root.setAttribute(themeSwitchAttribute, '');
      takeRequest()?.();
    }
    hold?.cancel();
  };
  const move = (next: 0 | 1, timing: { duration: number; easing: string }) => {
    const previous = circle;
    const previousTiles = tilesCircle;
    if (previous) from += (target - from) * (previous.effect?.getComputedTiming().progress ?? 1);
    target = next;
    // `both`: once closed, the circle stays closed until the old theme is on the page.
    circle = root.animate({ clipPath: [`circle(${from * radius}px at ${at})`, `circle(${target * radius}px at ${at})`] },
      { ...timing, fill: 'both', pseudoElement: layer });
    circle.onfinish = arrive;
    if (lifted?.top) {
      const here = `${lifted.origin.x}px ${lifted.origin.y}px`;
      tilesCircle = root.animate({ clipPath: [`circle(${from * radius}px at ${here})`, `circle(${target * radius}px at ${here})`] },
        { ...timing, fill: 'both', pseudoElement: `::view-transition-new(${themeChoiceTop})` });
    }
    if (previous) { previous.onfinish = null; previous.cancel(); }
    previousTiles?.cancel();
    clearTimeout(chromeTimer);
  };
  // Once steered the bars follow the circle frame by frame, both ways: they show the page that is under the top edge.
  let following = false;
  const followChrome = () => {
    if (following || !view.requestAnimationFrame) return;
    following = true;
    const step = () => {
      if (reveal.phase !== 'moving') return;
      releaseChrome.show(doc, from + (target - from) * (circle?.effect?.getComputedTiming().progress ?? 1) >= cover);
      view.requestAnimationFrame(step);
    };
    step();
  };
  const lifted = liftChoice(doc, options.dark, origin);
  let rushing = false;
  const reveal: Reveal = { to: options.dark, shown: options.shown?.(), lifted: lifted !== null, aim: options.dark, back: true, request: null, phase: 'starting', steer: () => {
    if (reveal.phase !== 'moving') return;
    const same = reveal.aim === reveal.to;
    const next = same || !reveal.back ? 1 : 0;
    const rush = !same && next === 1;
    if (next !== target || (rush && !rushing)) {
      rushing = rush;
      const progress = circle?.effect?.getComputedTiming().progress ?? 1;
      if (rush) move(1, { duration: rushDuration(from + (target - from) * progress), easing: 'ease-out' });
      else move(next, { duration: steerDuration(from + (target - from) * progress, next), easing: next === 0 ? closeEasing : steerEasing });
      followChrome();
    }
    // Same look as the page under the circle ("Sistema" after "Scuro"): nothing visible changes, no need to wait.
    if (same) takeRequest()?.();
  } };
  reveals.set(doc, reveal);
  doc.addEventListener('click', forwardPress, true);
  let transition: ViewTransition;
  try {
    // A wave still running is a layer of its own in the pictures (waveTheme): gone from the new page, the browser fades it out.
    transition = start.call(doc, () => { doc.querySelectorAll?.('[data-theme-wave]').forEach((wave) => wave.remove()); lifted?.raise(); apply(); });
  } catch {
    reveals.delete(doc);
    lifted?.drop();
    doc.removeEventListener('click', forwardPress, true);
    root.removeAttribute(themeSwitchAttribute);
    root.removeAttribute(themeRevealAttribute);
    releaseChrome();
    apply();
    runWaiting(doc);
    return;
  }
  const spring = themeRevealTiming();
  const easing = view.CSS?.supports?.('animation-timing-function', 'linear(0, 1)') ? spring.easing : 'cubic-bezier(0.05, 0.7, 0.1, 1)';
  const chromeAt = springTimeAt(themeRevealSpring, cover, spring.duration);
  transition.ready.then(() => {
    root.removeAttribute(themeSwitchAttribute);
    reveal.phase = 'moving';
    // The browser ends the transition when no animation is left: a paused one keeps the snapshots until `arrive` has run.
    hold = root.animate({ opacity: [1, 1] }, { duration: 1, pseudoElement: '::view-transition' });
    hold.pause();
    move(1, { duration: spring.duration, easing });
    root.animate({ opacity: [0, 1] }, { duration: themeRevealFade, easing: 'ease-out', fill: 'both', pseudoElement: layer });
    if (lifted?.top) root.animate({ opacity: [0, 1] }, { duration: themeRevealFade, easing: 'ease-out', fill: 'both', pseudoElement: `::view-transition-new(${themeChoiceTop})` });
    chromeTimer = setTimeout(() => releaseChrome.show(doc, true), chromeAt);
    // Asked for again before the circle existed: it closes from zero, so nothing of the new theme is ever seen.
    if (reveal.request) reveal.steer();
  }, () => { root.removeAttribute(themeSwitchAttribute); releaseChrome(); });
  transition.finished.catch(() => undefined).finally(() => {
    clearTimeout(chromeTimer);
    circle?.cancel();
    tilesCircle?.cancel();
    hold?.cancel();
    const ended = reveal.phase === 'ending';
    const look = ended && target === 0 ? !reveal.to : reveal.to;
    reveals.delete(doc);
    lifted?.drop();
    doc.removeEventListener('click', forwardPress, true);
    root.removeAttribute(themeSwitchAttribute);
    root.removeAttribute(themeRevealAttribute);
    releaseChrome();
    const request = takeRequest();
    if (!request) { runWaiting(doc); return; }
    // Pressed while the snapshots were going: a reveal of its own. When the browser dropped the transition (a resize, a hidden
    // page) the last theme asked for is applied as it is.
    if (ended && reveal.aim !== look) switchTheme(doc, request, { ...options, dark: reveal.aim });
    else request();
    runWaiting(doc);
  });
}

// Fades out the waves still running; true when there were some. A reveal started over one would freeze it while the pictures are taken.
export const waveFade = 90;
export function fadeWaves(doc: Document): boolean {
  const waves = [...doc.querySelectorAll<HTMLElement>('[data-theme-wave]')];
  waves.forEach((wave) => {
    wave.style.setProperty('view-transition-name', 'none');
    wave.animate({ opacity: [1, 0] }, { duration: waveFade, fill: 'both' }).finished.catch(() => undefined).finally(() => wave.remove());
  });
  return waves.length > 0;
}

// A choice of theme that keeps the same look ("Sistema" on a device already in that theme): two equal pages would make the reveal
// invisible, so a soft tinted wave takes its place, from the same control, with the same spring and time (24 December, on request).
// Transform and opacity only.
export function waveTheme(doc: Document, color: string, options: { reducedMotion: boolean }): void {
  const view = doc.defaultView;
  if (!view || options.reducedMotion || !doc.body?.animate || reveals.has(doc)) return;
  const focused = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement.getBoundingClientRect() : null;
  const origin = revealOrigin(focused, view.innerWidth, view.innerHeight);
  const radius = revealRadius(origin, view.innerWidth, view.innerHeight);
  const layer = doc.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.themeWave = 'true';
  fadeWaves(doc);
  layer.style.setProperty('view-transition-name', 'theme-wave');
  Object.assign(layer.style, { position: 'fixed', inset: '0', overflow: 'hidden', pointerEvents: 'none', zIndex: '2147483647' });
  const wave = doc.createElement('div');
  Object.assign(wave.style, { position: 'absolute', left: `${origin.x - radius}px`, top: `${origin.y - radius}px`, width: `${radius * 2}px`, height: `${radius * 2}px`,
    borderRadius: '50%', background: `radial-gradient(closest-side, transparent 30%, ${color} 80%, transparent)` });
  layer.append(wave);
  doc.body.append(layer);
  const spring = themeRevealTiming();
  const easing = view.CSS?.supports?.('animation-timing-function', 'linear(0, 1)') ? spring.easing : 'cubic-bezier(0.05, 0.7, 0.1, 1)';
  wave.animate({ transform: ['scale(0)', 'scale(1)'] }, { duration: spring.duration, easing, fill: 'both' });
  wave.animate({ opacity: [0, 0.4, 0] }, { duration: spring.duration * 0.8, easing: 'ease-out', fill: 'both' })
    .finished.catch(() => undefined).finally(() => layer.remove());
}
