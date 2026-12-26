import { currentAndroidWindowHeight, subscribeTopInset } from '../services/androidApp.ts';

// The keyboard may resize only the visual viewport. Keep pinch zoom independent
// of layout: resizing the app to the magnified viewport would reflow its contents.
// The scale the page itself asks for ("Scala dell'interfaccia", theme/uiScale.ts: the viewport tag sets the visual viewport's scale to
// 0.75–1.25 for good). Not a pinch zoom: measuring goes on at that scale. Without this the height stayed at its old value, since
// any scale other than 1 was read as a pinch, and a 75 % page filled only the top three quarters of the screen (27 November).
let pageScale = 1;
export function setPageScale(scale: number): void { pageScale = Number.isFinite(scale) && scale > 0 ? scale : 1; }
export const isPinchZoom = (scale: number): boolean => Math.abs(scale - pageScale) > 0.01;

export function visibleViewportHeight(layoutHeight: number, visual?: { height: number; scale: number } | null): number | null {
  if (visual && isPinchZoom(visual.scale)) return null;
  const height = visual?.height ?? layoutHeight;
  // Up, never down: a phone's height is rarely a whole number (2400 px at density 2.625 is 914.29), and rounding it down left the
  // last row of pixels to the page's background, a light line under the camera and dimmed pages (24 December, user's report).
  // The margin absorbs floating-point noise on whole heights.
  return Number.isFinite(height) && height > 0 ? Math.ceil(height - 0.01) : null;
}

// The native root keeps its full height as Kotlin resizes the WebView above the IME.
// The difference comes from the very viewport frame being painted, without a second per-frame bridge message.
export function androidViewportHeight(windowDp: number, scale = pageScale): number {
  return Math.ceil(windowDp / scale);
}

export function androidKeyboardInset(windowDp: number, height: number, scale?: number): number {
  const difference = androidViewportHeight(windowDp, scale) - height;
  return difference > 1 && Number.isFinite(difference) ? difference : 0;
}

// Virtual keyboard: no web API reports it everywhere, so it is inferred. A text field with focus and a visibly shorter
// viewport confirms it; touch entry anticipates opening and recovered height confirms closing even after blur.
// The reference is the tallest viewport seen at the same width (resizes-content shrinks the layout
// viewport, iOS only the visual one; both are covered). A rotation or window resize changes the width and resets the
// reference; browser bars and pinch zoom stay below the threshold or are ignored.
export const keyboardHeightRatio = 0.8;
// A window lower than this without the keyboard (a phone on its side, a split screen): with the keyboard open only a strip of
// about 150 px is left, and the shell gives the top bar's room to the form.
export const shortScreenHeight = 480;
// Longest time the navigation stays hidden while the keyboard closes. Wait for the full height
// within pixel rounding, with a fallback if browser chrome or an Android task switch changed the reference height.
export const keyboardClosingLimit = 1000;
// Longest time between the touch leaving a field (pointerup) and the focus it gives, for that focus to count as a touch.
export const touchFocusWindow = 500;
export type KeyboardReference = { width: number; tallest: number };

export function nextKeyboardReference(previous: KeyboardReference | null, width: number, height: number): KeyboardReference {
  return previous && previous.width === width ? { width, tallest: Math.max(previous.tallest, height) } : { width, tallest: height };
}

export function keyboardOpen(reference: KeyboardReference | null, height: number, editing: boolean): boolean {
  return editing && reference !== null && height < reference.tallest * keyboardHeightRatio;
}

const nonTextInputs = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);
type FocusTarget = { tagName?: string; type?: string; readOnly?: boolean; disabled?: boolean; isContentEditable?: boolean } | null;

// Fields that bring up a virtual keyboard (read-only pickers such as Data/Categoria do not).
export function isTextEntry(element: FocusTarget): boolean {
  if (!element) return false;
  if (element.isContentEditable) return true;
  const tag = element.tagName?.toLowerCase();
  if (tag === 'textarea') return !element.readOnly && !element.disabled;
  if (tag !== 'input') return false;
  return !nonTextInputs.has((element.type ?? 'text').toLowerCase()) && !element.readOnly && !element.disabled;
}

// Focus distinguishes an opening IME from other window changes. Once confirmed, the WebView's recovery
// ends the transition: blur and removing an editor can precede the last frame of the IME.
export function androidTextEntryInset(windowDp: number, height: number, scale: number | undefined, active: FocusTarget, wasOpen = false): number {
  return isTextEntry(active) || wasOpen ? androidKeyboardInset(windowDp, height, scale) : 0;
}

let androidImeOpen = false;
const androidImeListeners = new Set<() => void>();
export function publishAndroidIme(offset: number): void {
  const open = offset > 0;
  if (androidImeOpen === open) return;
  androidImeOpen = open;
  androidImeListeners.forEach((listener) => listener());
}

// Whether an overlay may move the focus to `element` on opening. On touch-first devices (no hover, coarse pointer) a
// text field would bring up the on-screen keyboard over half of the dialog before the user has chosen a field.
// Only editors opting in with 'touch' focus a writable field on touch-first devices.
export function initialFocusAllowed(element: FocusTarget, touchFirst: boolean, textEntry: boolean | 'touch' = false): boolean {
  return !(touchFirst && isTextEntry(element) && textEntry !== 'touch');
}

// `update` hides navigation immediately; `onConfirmedChange` permits layout changes only after viewport confirmation. Its `short`
// compares the height without the keyboard, so it is settled when the keyboard starts and does not change during its animation.
export function observeVirtualKeyboard(target: Window, update: (open: boolean) => void, onConfirmedChange?: (confirmed: boolean, short: boolean) => void): () => void {
  const visual = target.visualViewport;
  const doc = target.document;
  const touchCapable = target.matchMedia?.('(any-pointer: coarse)');
  let reference: KeyboardReference | null = null;
  let height: number | null = null;
  let open = false;
  let opening = false;
  let confirmed = false;
  let publishedConfirmed = false;
  let publishedShort = false;
  let openingTimer: ReturnType<typeof setTimeout> | undefined;
  let closingTimer: ReturnType<typeof setTimeout> | undefined;
  const publish = (next: boolean) => {
    if (next !== open) { open = next; update(open); }
    const windowDp = currentAndroidWindowHeight();
    const full = windowDp > 0 ? androidViewportHeight(windowDp) : reference?.tallest ?? Infinity;
    const short = confirmed && full < shortScreenHeight;
    if (confirmed !== publishedConfirmed || short !== publishedShort) {
      publishedConfirmed = confirmed;
      publishedShort = short;
      onConfirmedChange?.(confirmed, short);
    }
  };
  const evaluate = () => {
    const windowDp = currentAndroidWindowHeight();
    if (windowDp > 0) {
      if (height === null || (visual && isPinchZoom(visual.scale))) return;
      clearTimeout(openingTimer);
      clearTimeout(closingTimer);
      opening = false;
      closingTimer = undefined;
      confirmed = androidImeOpen;
      publish(confirmed);
      return;
    }
    // Resizing a desktop window with a focused field does not imply a virtual keyboard.
    const detected = touchCapable?.matches !== false && height !== null && keyboardOpen(reference, height, isTextEntry(doc.activeElement as FocusTarget));
    if (detected) { confirmed = true; opening = false; clearTimeout(openingTimer); clearTimeout(closingTimer); closingTimer = undefined; }
    // Blur often precedes the keyboard's closing animation. Returning navigation a few frames early
    // floats them above the keyboard for the remainder of its travel.
    const closing = !detected && confirmed && height !== null && reference !== null && reference.tallest - height > 1;
    if (closing && closingTimer === undefined) {
      // Still short when the limit expires: that height is the page's own now, the new reference.
      closingTimer = setTimeout(() => {
        closingTimer = undefined;
        confirmed = false;
        if (reference !== null && height !== null) reference = { width: reference.width, tallest: height };
        evaluate();
      }, keyboardClosingLimit);
    }
    if (!closing && !detected) { clearTimeout(closingTimer); closingTimer = undefined; }
    const next = opening || detected || closing;
    if (!next) confirmed = false;
    publish(next);
  };
  // Anticipation: hide before the first viewport resize, not halfway through the animation. It starts when a touch has
  // really entered a field, never on pointerdown: a touch on a field that turns into a scroll (and on Nuova spesa almost
  // every scroll starts on a field) hid the bar on pointerdown and showed it again on pointercancel, a flash at every
  // scroll (user's report, 22 November). A tap focuses the field after the finger lifts and before the keyboard opens:
  // so remember the touch on pointerup and anticipate once an editable field receives focus. A tap on the
  // field that already has focus (keyboard closed with Back) anticipates on pointerup itself. A tap that stops a fling
  // focuses nothing and hides nothing.
  const anticipate = () => {
    if (currentAndroidWindowHeight() > 0) return;
    opening = true;
    publish(true);
    clearTimeout(openingTimer);
    // A hardware keyboard or a prevented focus may leave the viewport unchanged.
    openingTimer = setTimeout(() => { opening = false; evaluate(); }, 800);
  };
  let touchPending = false;
  let touchedAt = 0;
  const touchEnd = (event: PointerEvent) => {
    if (currentAndroidWindowHeight() > 0) return;
    touchPending = false;
    if (event.pointerType !== 'touch') return;
    if (event.target === doc.activeElement && isTextEntry(doc.activeElement as FocusTarget)) { anticipate(); return; }
    // The tap may also open an editor that focuses its first field.
    touchPending = true;
    touchedAt = Date.now();
  };
  const touchFocus = () => {
    const active = doc.activeElement;
    if (!isTextEntry(active as FocusTarget)) return;
    const touched = touchPending && Date.now() - touchedAt < touchFocusWindow;
    touchPending = false;
    if (touched) anticipate();
  };
  const resize = () => {
    // Background windows may report transient dimensions during Android task transitions: they must not become the
    // reference, or the bar would wait for a height the page never reaches again.
    if (doc.visibilityState === 'hidden') return;
    const measured = visibleViewportHeight(target.innerHeight, visual);
    if (measured === null) return; // pinch zoom: keep the current state
    // The visual width: the layout viewport can widen while a wide overlay is shown, the visual one cannot.
    const width = Math.round(visual?.width ?? target.innerWidth);
    height = measured;
    reference = nextKeyboardReference(reference, width, measured);
    evaluate();
  };
  // Focus moving between two fields passes through <body>: decide after the new field has received focus.
  let pending: ReturnType<typeof setTimeout> | undefined;
  const focusChange = (event: Event) => {
    if (event.type === 'focusin' && currentAndroidWindowHeight() <= 0) touchFocus();
    clearTimeout(pending);
    pending = setTimeout(evaluate, 0);
  };
  resize();
  const unsubscribe = subscribeTopInset(resize);
  androidImeListeners.add(evaluate);
  target.addEventListener('resize', resize);
  visual?.addEventListener('resize', resize);
  doc.addEventListener('visibilitychange', resize);
  target.addEventListener('pageshow', resize);
  doc.addEventListener('focusin', focusChange, true);
  doc.addEventListener('focusout', focusChange, true);
  doc.addEventListener('pointerup', touchEnd, true);
  return () => {
    androidImeListeners.delete(evaluate);
    unsubscribe();
    clearTimeout(pending);
    clearTimeout(openingTimer);
    clearTimeout(closingTimer);
    target.removeEventListener('resize', resize);
    visual?.removeEventListener('resize', resize);
    doc.removeEventListener('visibilitychange', resize);
    target.removeEventListener('pageshow', resize);
    doc.removeEventListener('focusin', focusChange, true);
    doc.removeEventListener('focusout', focusChange, true);
    doc.removeEventListener('pointerup', touchEnd, true);
  };
}

export type KeyboardState = Readonly<{ open: boolean; confirmed: boolean; short: boolean }>;

// observeVirtualKeyboard reports `open` and `confirmed` one at a time, and window and visual viewport fire their own
// resize events for one keyboard change. Gather every report made before `queue` runs into a single `commit` of the
// latest state, so the shell renders once (AppShell commits it with flushSync from a microtask, still before the paint:
// the same frame as the new viewport height). `cancel` drops a pending commit (unmount).
export function batchKeyboardReports(commit: (state: KeyboardState) => void, queue: (run: () => void) => void = queueMicrotask) {
  let next: KeyboardState = { open: false, confirmed: false, short: false };
  let queued = false;
  let live = true;
  const schedule = (change: Partial<KeyboardState>) => {
    next = { ...next, ...change };
    if (queued) return;
    queued = true;
    queue(() => { queued = false; if (live) commit(next); });
  };
  return {
    open: (open: boolean) => schedule({ open }),
    confirmed: (confirmed: boolean, short: boolean) => schedule({ confirmed, short }),
    cancel: () => { live = false; },
  };
}

// Whether a full-screen form keeps the height it had before the virtual keyboard opened. The final actions sit at the bottom
// of the form when it is short (AppDialog): without a floor they followed the shrinking viewport and ended half visible above
// the keyboard (19 December, on request: "non si deve spostare il tasto crea"). A visible viewport shrinking at the same width
// while a text field has touch focus holds the previous height; it is held until the height comes back (the keyboard can close
// after blur) or the width changes (rotation, window resize). Any other change measures afresh.
export type FormFloor = Readonly<{ width: number; height: number; held: boolean }>;
export function nextFormFloor(previous: FormFloor | null, width: number, height: number, editing: boolean): FormFloor {
  const shorter = previous !== null && Math.abs(previous.width - width) <= 1 && height < previous.height - 1;
  if (shorter && (editing || previous.held)) return { width, height: previous.height, held: true };
  return { width, height, held: false };
}

// How far to scroll so that a field stands `margin` above `bottom`, never past the top of the visible area: where there is no room
// for both (a phone on its side with the keyboard open) the start of the field counts, with its first line of text. A tall field
// also keeps its floating label, half of which stands above its box; a single line needs that room for itself.
const floatingLabelRoom = 8;
export function revealDelta(field: { top: number; bottom: number }, top: number, bottom: number, margin: number, singleLine: boolean): number {
  if (field.top < top) return field.top - top;
  return Math.max(0, Math.min(field.bottom - (bottom - margin), field.top - top - (singleLine ? 0 : floatingLabelRoom)));
}

// How much a scroller lacks to move by `delta` now, before the keyboard takes `covered` off its height: what it will be able to
// scroll once shorter, never more, so that taking the room away after the resize moves nothing.
export function missingScrollRoom(delta: number, scrollTop: number, clientHeight: number, scrollHeight: number, covered: number): number {
  return Math.max(0, Math.min(Math.ceil(scrollTop + delta - (scrollHeight - clientHeight)), Math.floor(covered)));
}

// An empty, out-of-flow element past the end of the content: the scroll range grows, nothing is laid out again (padding would move
// the actions anchored at the foot of a short form).
function addScrollRoom(node: HTMLElement, room: number): () => void {
  const spacer = node.ownerDocument.createElement('div');
  spacer.setAttribute('aria-hidden', 'true');
  spacer.style.cssText = `position:absolute;left:0;width:1px;height:1px;top:${node.scrollHeight + room - 1}px;visibility:hidden;pointer-events:none`;
  node.appendChild(spacer);
  return () => spacer.remove();
}

// Reveal inside the actual scrolling container. scrollIntoView also scrolls overflow:hidden ancestors and can
// shift a clipping frame or the document while an editor is translated.
// `covered`: the part of the page a rising Android keyboard is about to take, still laid out. A field near the end of a form has no
// room to scroll above it until the WebView shrinks: it stayed covered and jumped up at the end (26 December, user's video). The
// room is lent meanwhile; the returned function takes it back, after the resize.
export function revealFocusedField(doc: Document, margin: number, within?: Element | null, behavior: 'auto' | 'smooth' = 'auto', covered = 0): (() => void) | undefined {
  const active = doc.activeElement;
  if (!(active instanceof HTMLElement) || !isTextEntry(active) || (within && !within.contains(active))) return undefined;
  const field = active.getBoundingClientRect();
  // Sheets and centred dialogs ride on the keyboard by themselves.
  const lends = covered > 0 && !active.closest('[data-ime-lift], [data-ime-center]');
  for (let node = active.parentElement; node && node !== doc.body; node = node.parentElement) {
    // A form that fits now will scroll once shorter, since it keeps its height (useFormFloor in AppDialog).
    if (node.clientHeight >= node.scrollHeight && !(lends && node.dataset.screenScroll)) continue;
    const style = getComputedStyle(node);
    if (!/^(auto|scroll)$/.test(style.overflowY)) continue;
    const bounds = node.getBoundingClientRect();
    const top = bounds.top + node.clientTop + (parseFloat(style.scrollPaddingTop) || 0);
    const bottom = bounds.top + node.clientTop + node.clientHeight - (parseFloat(style.scrollPaddingBottom) || 0);
    const delta = revealDelta(field, top, bottom, margin + covered, active.tagName !== 'TEXTAREA');
    if (Math.abs(delta) <= 1) return undefined;
    const room = lends ? missingScrollRoom(delta, node.scrollTop, node.clientHeight, node.scrollHeight, covered) : 0;
    const release = room > 0 ? addScrollRoom(node, room) : undefined;
    // Smooth: the Android keyboard announces its height before it rises (imeTransition.ts), the field moves up with it.
    // `scroll`, not `scrollTo`: React Native Web replaces the latter on its scrollers with a method that reads `y` and, given
    // `top`, went to the top of the page.
    if (behavior === 'smooth') node.scroll({ top: node.scrollTop + delta, behavior });
    else node.scrollTop += delta;
    return release;
  }
  return undefined;
}

// While the keyboard is open, call `onShrink` whenever the visible viewport gets shorter again: iOS shrinks its visual
// viewport in steps during the keyboard animation, and a suggestion strip may shrink it later. `onShrink` runs in a
// microtask, after every listener of that resize event (GlobalStyle's new --nummo-viewport-height included) and still
// before the paint. Growth (keyboard closing, browser bars) is ignored. Returns the cleanup.
export function observeViewportShrink(target: Window, onShrink: () => void, queue: (run: () => void) => void = queueMicrotask): () => void {
  const visual = target.visualViewport;
  const measure = () => visual?.height ?? target.innerHeight;
  let last = measure();
  const resize = () => {
    const height = measure();
    const shrunk = height < last - 1;
    last = height;
    if (shrunk) queue(onShrink);
  };
  target.addEventListener('resize', resize);
  visual?.addEventListener('resize', resize);
  return () => { target.removeEventListener('resize', resize); visual?.removeEventListener('resize', resize); };
}

// Scrollbars of overlays appear only while their content scrolls: each scrolled element is marked with
// `data-scrolling` and unmarked `delay` ms after its last scroll event (CSS in GlobalStyle draws the thumb).
export const scrollingAttribute = 'data-scrolling';
type ScrollMark = { setAttribute(name: string, value: string): void; removeAttribute(name: string): void };
export function observeScrolling(doc: Pick<Document, 'addEventListener' | 'removeEventListener'>, delay = 900): () => void {
  const timers = new Map<ScrollMark, ReturnType<typeof setTimeout>>();
  const onScroll = (event: Event) => {
    const target = event.target as Partial<ScrollMark> | null;
    if (!target || typeof target.setAttribute !== 'function' || typeof target.removeAttribute !== 'function') return; // the document itself
    const element = target as ScrollMark;
    element.setAttribute(scrollingAttribute, '');
    clearTimeout(timers.get(element));
    timers.set(element, setTimeout(() => { timers.delete(element); element.removeAttribute(scrollingAttribute); }, delay));
  };
  doc.addEventListener('scroll', onScroll, true);
  return () => {
    doc.removeEventListener('scroll', onScroll, true);
    for (const [element, timer] of timers) { clearTimeout(timer); element.removeAttribute(scrollingAttribute); }
    timers.clear();
  };
}

export const stickyBottomProperty = '--nummo-sticky-bottom';
type ScrollHost = { parentElement: ScrollHost | null; style: { getPropertyValue(name: string): string; setProperty(name: string, value: string): void; removeProperty(name: string): string } };

// A sticky bar at the bottom of a scroll container covers what the browser scrolls into view when focus moves there.
// Its height is published on the nearest scroll container; GlobalStyle turns it into scroll padding during keyboard
// navigation only (Tab), because Paper menus also move focus programmatically on mount, and that must not scroll the
// page. Returns the cleanup.
export function reserveScrollPadding(element: ScrollHost | null, height: number, overflowOf: (node: ScrollHost) => string): () => void {
  let host = element?.parentElement ?? null;
  while (host && !/(auto|scroll)/.test(overflowOf(host))) host = host.parentElement;
  if (!host || height <= 0) return () => {};
  const target = host;
  const previous = target.style.getPropertyValue(stickyBottomProperty);
  target.style.setProperty(stickyBottomProperty, `${Math.ceil(height)}px`);
  return () => { if (previous) target.style.setProperty(stickyBottomProperty, previous); else target.style.removeProperty(stickyBottomProperty); };
}

// Where the visible part of the page starts, from the top of the layout viewport. iOS never shrinks the layout viewport
// for its keyboard: it shrinks only the visual one and, to show a field the keyboard would cover, pans it down inside the
// layout viewport (`offsetTop`). An app sized to the visual height but drawn from the layout top then had its top bar
// scrolled out of view and an empty strip of background above the keyboard. #root is `position: fixed` at this offset
// (index.html, `--nummo-viewport-top`), so it always covers exactly what can be seen. Chrome on Android
// (resizes-content) and desktop browsers always report 0. Pinch zoom (offset of a magnified view): null, keep the value.
export function visibleViewportTop(visual?: { offsetTop: number; scale: number } | null): number | null {
  if (!visual) return 0;
  if (isPinchZoom(visual.scale)) return null;
  return Number.isFinite(visual.offsetTop) ? Math.max(0, Math.round(visual.offsetTop)) : 0;
}

// Reports visibleViewportTop on every change: the visual viewport's own `scroll` (the pan) and `resize`, plus the same
// resumption events as observeViewportHeight. Returns the cleanup.
export function observeViewportTop(target: Window, update: (top: number) => void): () => void {
  const visual = target.visualViewport;
  const doc = target.document;
  let previous: number | null = null;
  const measure = () => {
    if (doc?.visibilityState === 'hidden') return;
    const top = visibleViewportTop(visual);
    if (top !== null && top !== previous) { previous = top; update(top); }
  };
  measure();
  visual?.addEventListener('scroll', measure);
  visual?.addEventListener('resize', measure);
  target.addEventListener('resize', measure);
  doc?.addEventListener('visibilitychange', measure);
  target.addEventListener('pageshow', measure);
  return () => {
    visual?.removeEventListener('scroll', measure);
    visual?.removeEventListener('resize', measure);
    target.removeEventListener('resize', measure);
    doc?.removeEventListener('visibilitychange', measure);
    target.removeEventListener('pageshow', measure);
  };
}

// While the visible viewport is changing (the keyboard's animation resizes it at every frame, as do a rotation and a window
// being dragged), the document carries this attribute: the moving backgrounds pause (Orbs, `data-orb` in GlobalStyle) so the
// frames go to layout instead of repainting what lies behind the page. Set at the first change, removed `quiet` ms after the
// last one: two attribute changes per transition, whatever the number of frames.
export const viewportMovingAttribute = 'data-viewport-moving';
export const viewportQuietMs = 200;
type AttributeHost = { setAttribute(name: string, value: string): void; removeAttribute(name: string): void };
export function markViewportMoving(host: AttributeHost, quiet = viewportQuietMs,
  timers: { set: (run: () => void, ms: number) => unknown; clear: (timer: unknown) => void } = {
    set: (run, ms) => setTimeout(run, ms), clear: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>) }) {
  let timer: unknown;
  let moving = false;
  return {
    mark: () => {
      if (moving) timers.clear(timer); else { moving = true; host.setAttribute(viewportMovingAttribute, ''); }
      timer = timers.set(() => { moving = false; host.removeAttribute(viewportMovingAttribute); }, quiet);
    },
    cancel: () => {
      if (!moving) return;
      timers.clear(timer);
      moving = false;
      host.removeAttribute(viewportMovingAttribute);
    },
  };
}

export function observeViewportHeight(target: Window, update: (height: number) => void): () => void {
  const visual = target.visualViewport;
  const doc = target.document;
  let previous: number | null = null;
  const resize = () => {
    // Background windows may report transient dimensions during Android task transitions.
    if (doc?.visibilityState === 'hidden') return;
    const height = visibleViewportHeight(target.innerHeight, visual);
    if (height !== null && height !== previous) { previous = height; update(height); }
  };
  resize();
  target.addEventListener('resize', resize);
  visual?.addEventListener('resize', resize);
  doc?.addEventListener('visibilitychange', resize);
  target.addEventListener('pageshow', resize);
  return () => {
    target.removeEventListener('resize', resize);
    visual?.removeEventListener('resize', resize);
    doc?.removeEventListener('visibilitychange', resize);
    target.removeEventListener('pageshow', resize);
  };
}
