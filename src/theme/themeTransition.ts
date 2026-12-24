// Light ↔ dark switch as a short cross-fade (24 December, on request: "un'animazione più facile da gestire"). It was a circle growing from
// the control: clipping two whole pages at every frame, and turning back at every press, dropped frames on a Pixel 8. Now the browser
// takes a picture of the old page (View Transitions API), the new page is drawn under it, and only the opacity of the picture moves.
// Without the API (older browsers) or with reduced motion the theme switches at once. The fade itself is in GlobalStyle.

import { holdDocumentChrome } from './bootTheme.ts';

export type Spring = Readonly<{ stiffness: number; damping: number; mass: number }>;

export const themeFade = { duration: 240, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' } as const;
// What moves because of the new theme (the AMOLED row in Settings) starts when the old picture has almost gone: earlier, the rows below
// were seen twice, in the picture and on the page.
export const themeFollow = 220;
// From a press on "Tema" to the switch: the tile pressed lights up first, and of several quick presses only the last draws the page.
export const themeSettle = 90;
// From the end of the fade to the night mode sent to Android (GlobalStyle), whose answer is then believed (App).
export const nightModeDelay = 450;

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

type ViewTransition = { ready: Promise<void>; finished: Promise<void> };
type TransitionDocument = Document & { startViewTransition?: (update: () => void) => ViewTransition };

// Attribute that turns off CSS transitions while the new page is drawn (GlobalStyle): controls would fade from the old colours on their own.
export const themeSwitchAttribute = 'data-theme-switching';
// Set from the start of the switch to the end of the fade: the new page is live under the picture, so what moves on its own behind the
// glass (the drifting circles in CSS, the canvas animations of Orbs.tsx) stands still meanwhile.
export const themeRevealAttribute = 'data-theme-revealing';

// A fade in progress: the look it leads to, and the last theme asked for meanwhile, applied when it has finished.
type Fade = { aim: boolean; request: (() => void) | null };
const fades = new WeakMap<Document, Fade>();

// The look (dark or not) last asked for while a fade is in progress; null without one.
export const themeAim = (doc: Document): boolean | null => fades.get(doc)?.aim ?? null;

// Runs `task` once no fade is in progress: at once, or after the current one. For work that would freeze it. Returns the cancel.
const waiting = new WeakMap<Document, Set<() => void>>();
export function afterReveal(doc: Document, task: () => void): () => void {
  if (!fades.has(doc)) { task(); return () => undefined; }
  const tasks = waiting.get(doc) ?? new Set<() => void>();
  waiting.set(doc, tasks);
  tasks.add(task);
  return () => { tasks.delete(task); };
}
function runWaiting(doc: Document): void {
  if (fades.has(doc)) return;
  const tasks = [...waiting.get(doc) ?? []];
  waiting.delete(doc);
  tasks.forEach((task) => task());
}

// Marks what changes the theme (the top-bar button, "Tema" in Settings): its buttons still answer during a fade.
export const themeControl = { dataSet: { themeControl: 'true' } } as object;

// While the picture is up the browser does not hit-test the page: every press lands on the root element, whatever
// `pointer-events` says (Chromium). A press over a theme control is passed on to it.
function forwardPress(event: MouseEvent): void {
  const doc = event.currentTarget as Document;
  if (event.target !== doc.documentElement) return;
  const under = [...doc.querySelectorAll<HTMLElement>('[data-theme-control] :is(button, [role="button"], [role="radio"])')].find((control) => {
    const { left, right, top, bottom } = control.getBoundingClientRect();
    return right > left && event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom && !control.closest('[inert]');
  });
  under?.focus({ preventScroll: true });
  under?.click();
}

// Runs `apply` (which must commit synchronously: flushSync) under a picture of the old page that fades out. `dark`: the look `apply`
// leads to. Asked again during a fade, only the last request is kept: it runs at the end, with a fade of its own if the look changes.
export function switchTheme(doc: Document, apply: () => void, options: { reducedMotion: boolean; dark: boolean }): void {
  const current = fades.get(doc);
  if (current) {
    current.aim = options.dark;
    current.request = apply;
    return;
  }
  const view = doc.defaultView;
  const start = (doc as TransitionDocument).startViewTransition;
  if (!view || !start || options.reducedMotion || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    apply();
    return;
  }
  const root = doc.documentElement;
  const fade: Fade = { aim: options.dark, request: null };
  fades.set(doc, fade);
  root.setAttribute(themeSwitchAttribute, '');
  root.setAttribute(themeRevealAttribute, '');
  // The system bars are outside the picture: they change when the new page starts to show.
  const releaseChrome = holdDocumentChrome();
  doc.addEventListener('click', forwardPress, true);
  const end = () => {
    fades.delete(doc);
    doc.removeEventListener('click', forwardPress, true);
    root.removeAttribute(themeSwitchAttribute);
    root.removeAttribute(themeRevealAttribute);
    releaseChrome();
  };
  let transition: ViewTransition;
  try {
    transition = start.call(doc, apply);
  } catch {
    end();
    apply();
    runWaiting(doc);
    return;
  }
  const shown = () => { root.removeAttribute(themeSwitchAttribute); releaseChrome(); };
  transition.ready.then(shown, shown);
  transition.finished.catch(() => undefined).finally(() => {
    end();
    if (fade.request) {
      if (fade.aim === options.dark) fade.request();
      else switchTheme(doc, fade.request, { ...options, dark: fade.aim });
    }
    runWaiting(doc);
  });
}
