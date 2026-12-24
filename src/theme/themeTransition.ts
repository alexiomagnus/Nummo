// Light ↔ dark switch as a short cross-fade (24 December, on request: "un'animazione più facile da gestire"). It was a circle growing from
// the control: clipping two whole pages at every frame, and turning back at every press, dropped frames on a Pixel 8. Now the browser
// takes a picture of the old page (View Transitions API), the new page is drawn under it, and only the opacity of the picture moves (and,
// in Settings, the rows from the AMOLED one down: `layerRows`).
// Without the API (older browsers) or with reduced motion the theme switches at once. The fade itself is in GlobalStyle.

import { holdDocumentChrome } from './bootTheme.ts';
import { groupGap } from './tokens.ts';

export type Spring = Readonly<{ stiffness: number; damping: number; mass: number }>;

// Length and constant speed measured on the reference the user gave (24 December): three changes, 410–420 ms each, linear.
export const themeFade = { duration: 420, easing: 'linear' } as const;
// Pressed again during a fade: what is left of it runs this much faster, then the new choice has its own.
const themeRush = 3;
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

// The row shown only in the dark look (`themeRow`: AMOLED in Settings) and what is below it move inside the same transition as the page, so
// they share its start, length and speed. Each is a layer of its own (GlobalStyle): the row closes or opens, the ones below slide while they
// fade; in one picture with the page they would be seen twice. The bars become layers too, or the sliding ones would be drawn over them.
// In the light one it is out of the flow and hidden, not unmounted: while it closes it takes the new colours like everything else.
export const themeRow = (shown: boolean) => ({ dataSet: { themeRow: shown ? 'in' : 'out' }, inert: shown ? undefined : true, 'aria-hidden': shown ? undefined : true }) as object;
export const themeRowClass = 'theme-row';
export const themeBarClass = 'theme-bar';
export const themePanelLayer = 'theme-panel';
function layerRows(doc: Document): { settleRow: () => void; release: () => void } {
  const named: HTMLElement[] = [];
  // The card of "Tema": the row comes right after it.
  const card = doc.querySelector<HTMLElement>('[data-glass-group] > :has([data-theme-control])');
  const name = (element: HTMLElement, value: string, kind?: string) => {
    element.style.setProperty('view-transition-name', value);
    if (kind) element.style.setProperty('view-transition-class', kind);
    named.push(element);
  };
  // Before the picture of the old page and again once the new one is drawn: out of the flow, the row shows in its place under the "Tema" card.
  let row: HTMLElement | null = null;
  const hideRow = () => { row?.style.removeProperty('visibility'); row?.style.removeProperty('top'); };
  const settleRow = () => {
    row = card?.parentElement?.querySelector<HTMLElement>(':scope > [data-theme-row]') ?? null;
    if (!row || !card) return;
    hideRow();
    if (row.dataset.themeRow === 'out') {
      row.style.setProperty('visibility', 'visible');
      row.style.setProperty('top', `${card.offsetTop + card.offsetHeight + groupGap}px`);
    }
    name(row, 'theme-row', `${themeRowClass}-${row.dataset.themeRow}`);
  };
  const release = () => {
    named.splice(0).forEach((element) => {
      element.style.removeProperty('view-transition-name');
      element.style.removeProperty('view-transition-class');
      element.style.removeProperty('view-transition-group');
    });
    hideRow();
  };
  const scroller = card?.closest<HTMLElement>('[data-page-scroll]');
  if (!card || !scroller) return { settleRow: () => undefined, release };
  const height = doc.defaultView!.innerHeight;
  const frame = scroller.getBoundingClientRect();
  // The panel of the wide layout ends above the edge of the window: it holds the layers inside it and clips them (nested groups, Chromium
  // 140); without them what crosses its edge stays in the page.
  const panel = frame.bottom < height - 1 ? scroller.closest<HTMLElement>('[data-app-panel]') : null;
  const nested = panel !== null && Boolean(doc.defaultView!.CSS?.supports?.('view-transition-group', 'contain'));
  if (nested) {
    name(panel, themePanelLayer);
    panel.style.setProperty('view-transition-group', 'contain');
  }
  let count = 0;
  for (let from: Element = card; from !== scroller && from.parentElement; from = from.parentElement) {
    for (let next = from.nextElementSibling; next; next = next.nextElementSibling) {
      const { top, bottom } = next.getBoundingClientRect();
      // Also what is about to enter from below.
      if (next.matches('[data-theme-row]') || bottom <= 0 || top > height + 100 || (frame.bottom < height - 1 && !nested && bottom > frame.bottom)) continue;
      name(next as HTMLElement, `theme-below-${count++}`);
    }
  }
  settleRow();
  doc.querySelectorAll<HTMLElement>('[data-app-chrome]').forEach((bar, index) => name(bar, `theme-bar-${index}`, themeBarClass));
  return { settleRow, release };
}

// Runs `apply` (which must commit synchronously: flushSync) under a picture of the old page that fades out. `dark`: the look `apply`
// leads to. Asked again during a fade, only the last request is kept: it runs at the end, with a fade of its own if the look changes.
export function switchTheme(doc: Document, apply: () => void, options: { reducedMotion: boolean; dark: boolean }): void {
  const current = fades.get(doc);
  if (current) {
    current.aim = options.dark;
    current.request = apply;
    doc.getAnimations?.().forEach((animation) => {
      if ((animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition')) animation.updatePlaybackRate(themeRush);
    });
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
  // The system bars are outside the picture: they change halfway through the fade.
  const releaseChrome = holdDocumentChrome();
  doc.addEventListener('click', forwardPress, true);
  const layers = layerRows(doc);
  const end = () => {
    fades.delete(doc);
    layers.release();
    doc.removeEventListener('click', forwardPress, true);
    root.removeAttribute(themeSwitchAttribute);
    root.removeAttribute(themeRevealAttribute);
    releaseChrome();
  };
  let transition: ViewTransition;
  try {
    transition = start.call(doc, () => { apply(); layers.settleRow(); });
  } catch {
    end();
    apply();
    runWaiting(doc);
    return;
  }
  const shown = () => root.removeAttribute(themeSwitchAttribute);
  transition.ready.then(() => { shown(); setTimeout(releaseChrome, themeFade.duration / 2); }, shown);
  transition.finished.catch(() => undefined).finally(() => {
    end();
    if (fade.request) {
      if (fade.aim === options.dark) fade.request();
      else switchTheme(doc, fade.request, { ...options, dark: fade.aim });
    }
    runWaiting(doc);
  });
}
