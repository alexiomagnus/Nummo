// Keyboard transitions in the Android app (1.0.0, docs/android-tastiera.md). The app no longer resizes the WebView at every
// frame of the keyboard's animation: on opening it keeps the WebView whole until the keyboard is up, then shrinks it once; on
// closing it grows it once at the start, after this page has been told. Meanwhile what is anchored to the bottom of the page
// (sheets, `data-ime-lift`) rides on the keyboard with a CSS transform transition on the keyboard's own duration and curve,
// composited, with no layout per frame. The lift is the part of the keyboard over the WebView: 0 whenever nothing moves.

export const imeLiftProperty = '--nummo-ime-lift';
export const imeDurationProperty = '--nummo-ime-duration';
export const imeEasingProperty = '--nummo-ime-easing';
// On <html> while a lift is applied or travelling: only then do lifted layers get a transform (a transform also changes how
// fixed descendants and stacking behave, so a layer at rest keeps none).
export const imeLiftingAttribute = 'data-ime-lifting';
// On <html> while the lift travels with the keyboard: the transition is on only then, so the jumps that keep layers in place
// when the WebView changes size are instant.
export const imeTravelAttribute = 'data-ime-travel';
// A wait for the WebView's single resize after the keyboard's animation: past it the lift is put back to rest anyway.
export const imeSettleLimit = 600;

// Lift at the start of an animation and where it goes, in CSS px (dp over the page's own scale). Opening: the WebView keeps its
// size, the lift follows the keyboard up to the part the WebView will leave out at the end. Closing: the WebView grows by
// `growth` once the page knows; the lift then starts that much higher and comes down to 0 with the keyboard.
export type ImePlan = Readonly<{ from: number; to: number; growth: number }>;
export function planImeLift(current: number, target: number, padding: number, scale = 1): ImePlan {
  const k = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const from = Math.max(0, current - padding) / k;
  if (target >= padding) return { from, to: (target - padding) / k, growth: 0 };
  return { from, to: 0, growth: (padding - target) / k };
}

// Android's own curve when the WebView cannot read the sampled one (`linear()` needs Chromium 113).
export const imeFallbackEasing = 'cubic-bezier(0.2, 0, 0, 1)';
export function imeEasing(easing: string, supports: (value: string) => boolean): string {
  try { return supports(easing) ? easing : imeFallbackEasing; } catch { return imeFallbackEasing; }
}

type StyleHost = {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  style: { setProperty(name: string, value: string): void; removeProperty(name: string): string };
};
type Timers = { set: (run: () => void, ms: number) => unknown; clear: (timer: unknown) => void };
const realTimers: Timers = { set: (run, ms) => setTimeout(run, ms), clear: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>) };

// `commit` makes the browser take the current lift as the transition's starting point (a style flush) before it changes again.
export function createImeLift(host: StyleHost, commit: () => void, timers: Timers = realTimers) {
  let lift = 0;
  let travelling = false;
  let lastHeight: number | null = null;
  let pendingGrowth = 0;
  let duration = 0;
  let restTimer: unknown;
  let settleTimer: unknown;
  const set = (value: number) => { lift = Math.max(0, value); host.style.setProperty(imeLiftProperty, `${lift}px`); };
  const rest = () => {
    timers.clear(restTimer);
    restTimer = undefined;
    travelling = false;
    host.removeAttribute(imeTravelAttribute);
    if (lift === 0) host.removeAttribute(imeLiftingAttribute);
  };
  // Instantly to `value`: no transition, and the browser has it before anything else changes.
  const jump = (value: number) => {
    timers.clear(restTimer);
    travelling = false;
    host.removeAttribute(imeTravelAttribute);
    set(value);
    if (lift > 0) host.setAttribute(imeLiftingAttribute, '');
    commit();
    if (lift === 0) host.removeAttribute(imeLiftingAttribute);
  };
  // From the current lift to `value` with the keyboard's timing; the layers keep their transform until the travel ends.
  const travel = (value: number) => {
    host.setAttribute(imeLiftingAttribute, '');
    commit();
    travelling = true;
    host.setAttribute(imeTravelAttribute, '');
    set(value);
    timers.clear(restTimer);
    restTimer = timers.set(rest, duration + 50);
  };
  return {
    get lift() { return lift; },
    get travelling() { return travelling; },
    // The keyboard starts moving (the app's message). The app grows the WebView only after this has run.
    start(plan: ImePlan, durationMs: number, easing: string) {
      timers.clear(settleTimer);
      duration = durationMs;
      host.style.setProperty(imeDurationProperty, `${durationMs}ms`);
      host.style.setProperty(imeEasingProperty, easing);
      jump(plan.from);
      pendingGrowth = plan.growth;
      if (plan.growth === 0) travel(plan.to);
    },
    // The visible height of the page, after every change. A growth announced by `start` lifts the layers by as much as the
    // WebView grew, so they stay over the keyboard, and they come down with it; a shrink (the keyboard is up) takes the same
    // amount off the lift, which is then normally 0: the layers stay where they are, now by layout.
    resized(height: number) {
      const previous = lastHeight;
      lastHeight = height;
      if (previous === null || Math.abs(height - previous) < 1) return;
      const delta = height - previous;
      if (pendingGrowth > 0 && delta > 0) {
        pendingGrowth = 0;
        jump(lift + delta);
        travel(0);
        return;
      }
      if (delta < 0 && lift > 0) jump(lift + delta);
    },
    // The keyboard's animation is over (the app's message). Its resize may still be on the way: the lift rests in any case later.
    end() {
      timers.clear(settleTimer);
      settleTimer = timers.set(() => {
        pendingGrowth = 0;
        if (lift !== 0 && !travelling) jump(0);
      }, imeSettleLimit);
    },
    cancel() {
      timers.clear(restTimer);
      timers.clear(settleTimer);
      host.removeAttribute(imeTravelAttribute);
      host.removeAttribute(imeLiftingAttribute);
      host.style.removeProperty(imeLiftProperty);
      host.style.removeProperty(imeDurationProperty);
      host.style.removeProperty(imeEasingProperty);
    },
  };
}

// Tells the app ahead of time that the keyboard is about to close (androidImeAnticipation). `lifted`: a sheet stands on the keyboard;
// it needs the usual order (the page first, then the WebView), or it would drop under the keyboard for a moment.
export function createImeAnticipation(app: { eager: (allowed: boolean) => void; closing: () => void }, lifted: () => boolean) {
  let allowed: boolean | null = null;
  let closing = false;
  return {
    // A text field took the focus: also cancels a closing just announced.
    entered() {
      const next = !lifted();
      if (next === allowed && !closing) return;
      allowed = next;
      closing = false;
      app.eager(next);
    },
    // The focus left a text field and no other took it.
    left() {
      if (closing || allowed !== true || lifted()) return;
      closing = true;
      app.closing();
    },
  };
}
