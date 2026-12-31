import { useContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { Text, ThemeProvider, useTheme } from 'react-native-paper';
import { bottomInsetSpace, useInsets } from '../theme/insets';
import { scrimOpacity, slideSpring, slideTimings, type Box } from '../theme/containerTransform';
import { springEasing } from '../theme/themeTransition';
import { overrideDocumentChrome } from '../theme/bootTheme';
import { motion, radius, sizeClassOf, spacing, type SizeClass } from '../theme/tokens';
import { useSizeClass } from '../theme/useSizeClass';
import { useEscape, useFocusHandoff, useOverlayMotion } from './Overlay';
import { isTextEntry, revealFocusedField } from '../theme/viewport';
import { useI18n } from '../i18n/I18nProvider';
import { detailGestureOwner, detentOutcome, fittedPeek, heightWithoutKeyboard, peekOffset, recentVelocity, sheetDragOutcome, sheetDragSlop, sheetGestureOwner, type Detent, type DragSample } from './menuGeometry';
import { FastScrollbar } from './FastScrollbar';
import { StateLayerPressable } from './StateLayerPressable';
import { InSidePanel, pagePanel, sidePanel } from './sidePanel';
import { coverPageBackground } from './Orbs';
import { SvgIcon, iconShapes } from './SvgIcon';

// A full screen of the app (23 November, on request): the detail of an expense or a subscription and every editor or content
// panel that used to be a centred dialog (AppDialog without `variant="alert"`). A layer of the shared overlay level (Paper
// portals, like menus and sheets): the page under it stays mounted and untouched (search, filters, scroll, drafts), so
// closing restores it exactly, with no render of the page. It covers the whole app on phones (its own top bar with a round
// Back button, safe areas inside) and the content panel from medium up (navigation and top bar stay visible).
//
// Every layer, whole screen or sheet, rises from the bottom edge and goes back down (`slide`, user's choice of 24 November among
// three trial pairs; until then a Material 3 container transform from the pressed element, history in docs/architecture.md). On
// phones the app's top bar and floating navigation fade out as a whole screen opens and back in as it closes (`holdChrome`).
// A screen usually closes by unmounting (`{editing && <Editor />}`): the cleanup clones the layer as it is at that moment
// and plays the way back on the copy (inert, outside React), so every screen also closes smoothly and the page is usable at
// once. Web Animations only (transform, opacity, shadow and corners); with reduced motion everything is instant.

export type ScreenLayerProps = {
  // Accessible name of the screen.
  label: string;
  // Title in the top bar, beside Back (editors); details put their own heading in the content.
  title?: ReactNode;
  // Buttons at the end of the top bar (the chat: its history and a new one). Not on sheets.
  headerActions?: ReactNode;
  // A short line under the title (full screens only), read out when it changes.
  subtitle?: string;
  backLabel: string;
  onBack: () => void;
  // Back disabled while an operation runs (Escape and the system Back are refused too, through `onEscape`).
  backDisabled?: boolean;
  // Escape and the system Back: return false to refuse.
  onEscape: () => boolean | void;
  // Wrap the content in a scroll view (details); editors bring their own scroll area and actions.
  scroll?: boolean;
  // With `scroll`: actions pinned under the scroll area while the virtual keyboard is closed.
  footer?: ReactNode;
  // Focus the first text field on opening also on touch-first devices (Nuova lista).
  textEntry?: boolean | 'touch';
  // Colours of a screen that continues a coloured card (the "Prossimo mese" card: its container colour fills the screen, so the
  // card turns into it without a change of colour). Default: the page's background and the tonal Back button.
  tone?: ScreenTone;
  // A bottom sheet as tall as its content instead of the whole screen (short forms: Nuova lista, a product; user's request,
  // 23 November): handle on top instead of Back (drag it down to close), the page dimmed behind it (a tap there closes too),
  // at most 640 wide on large screens. It slides up from the bottom like the screens.
  sheet?: boolean;
  // Panels on phones (the details were too until 26 November, now whole with Back): dragged down they stop halfway ("peek", the top half of the screen over the
  // dimmed page) and from there go back up whole or down and closed (user's request, 24 November). A handle on top shows it and is
  // also a button (shrink / expand) for who cannot drag.
  // No Back button on phones with three positions (user's request, 24 November: it closes by dragging, the handle, a tap above, the
  // system Back). `panel` (user's request, 24 November: Template, Scansiona acquisto, the date, Categoria and Fondo, Nuovo fondo and
  // the fund movements): the same three positions, but in peek the screen gets shorter instead of only moving down, so its scroll area
  // and its actions at the bottom fit the visible half; it opens in peek with `opensHalf`, otherwise whole and without a peek (26 December). A text field focused in peek opens
  // it whole. ("Apri a metà schermo" of Settings, 24 November, is gone the same day on request.)
  detents?: boolean | 'panel';
  // A panel that opens in peek on phones (user's request, 24 November: Categoria, Fondo and Template "di base non aprire tutto il
  // pannello"; then every ChoiceScreen).
  opensHalf?: boolean;
  // A panel whose peek shows all its content, higher than half if needed (`fittedPeek`; the date picker: the whole month stays in
  // view when lowered, user's request of 24 November). Measured at opening and again when the content changes height (a month
  // with six weeks).
  // `'shrink'`: also lower than half when the content is short (the choice panels).
  fitPeek?: boolean | 'shrink';
  children: ReactNode;
};


export type ScreenTone = { background: string; content: string; button: string; onButton: string };

export function ScreenLayer({ label, title, subtitle, headerActions, backLabel, onBack, backDisabled = false, onEscape, scroll = true, textEntry = false, tone, sheet = false, detents = false, opensHalf = false, fitPeek = false, footer, children }: ScreenLayerProps) {
  const { t } = useI18n();
  const theme = useTheme();
  const { colors } = theme;
  // A sheet stands above the dimmed page in the raised surface colour of the bottom sheets (BottomSheet in Overlay.tsx).
  const background = tone?.background ?? (sheet ? colors.elevation.level1 : colors.background);
  // With a tone, everything inside reads its colours from it (texts, icons, the notches of outlined fields); a sheet at least
  // its background, for the notches.
  const toned = useMemo(() => tone ? { ...theme, colors: { ...theme.colors, background: tone.background, surface: tone.background,
    onBackground: tone.content, onSurface: tone.content, onSurfaceVariant: tone.content } }
    : sheet ? { ...theme, colors: { ...theme.colors, background } } : theme, [theme, tone?.background, tone?.content, sheet, background]);
  // Back: a round tonal button in the secondary container (green in the default palette; 27 November, on request: the glass one went), or the tone's own colours on a coloured screen.
  const button = tone ? { background: tone.button, color: tone.onButton, border: tone.button } : { background: colors.secondaryContainer, color: colors.onSecondaryContainer, border: colors.secondaryContainer };
  const size = useSizeClass();
  const compact = size === 'compact';
  const insets = useInsets();
  const animate = useOverlayMotion();
  const beside = useContext(InSidePanel);
  const area = beside ? sidePanel : pagePanel;
  const [frame, setFrame] = useState(() => measureFrame(size, area));
  const root = useRef<ComponentRef<typeof View>>(null);
  const surface = useRef<ComponentRef<typeof View>>(null);
  const frameRadius = size === 'expanded' ? radius.dialog : 0;
  // Three positions on phones (details and panels: see `detents`); a panel may open in peek.
  const stops = Boolean(detents) && compact && !sheet;
  const fit = detents === 'panel';
  // Only a panel that opens in peek stops there: one that opens whole closes at a short drag (26 December, on request).
  const halfway = !fit || opensHalf;
  const [detent, setDetent] = useState<Detent>(() => stops && fit && opensHalf ? 'peek' : 'full');
  const detentRef = useRef(detent);
  detentRef.current = detent;
  // Where peek is: half the screen, or as high as the content needs (`fitPeek`, measured).
  const [fitted, setFitted] = useState<number | null>(null);
  const fittedRef = useRef<number | null>(null);
  // Opened while the keyboard closes: the height the screen is about to have, until it gets there (heightWithoutKeyboard).
  const awaited = useRef<number | null>(null);
  const settledHeight = (height: number) => Math.max(height, awaited.current ?? 0);
  const peekAt = (height: number) => fittedRef.current ?? peekOffset(settledHeight(height));
  // `rise`: only ever higher than now (a month with one week more raises it; one less leaves it, so it does not jump at every month).
  const fitTo = (node: HTMLElement | null, height: number, rise = false): number => {
    const full = settledHeight(height);
    const content = fitPeek && fit && stops && node ? contentNeed(parts(node).surface) : 0;
    const need = content > 0 && full > height ? content + coveredInset() : content;
    const found = need > 0 ? fittedPeek(full, need, fitPeek === 'shrink') : null;
    const now = fittedRef.current;
    const kept = rise && now !== null && (found === null || found > now) ? now : found;
    // Under a pixel apart is the same place: keep it (no re-render, no new settle).
    const next = kept !== null && now !== null && Math.abs(kept - now) < 1 ? now : kept;
    fittedRef.current = next;
    setFitted(next);
    return next ?? peekOffset(full);
  };
  const latest = useRef({ frame, beside, frameRadius, backdrop: colors.backdrop, animate, sheet, compact, onBack, backDisabled, fit });
  latest.current = { frame, beside, frameRadius, backdrop: colors.backdrop, animate, sheet, compact, onBack, backDisabled, fit };
  // A sheet slides by its own height (measured: it is as tall as its content).
  const settingsFor = (node: HTMLElement): Settings => {
    const { frame, beside: inSide, frameRadius: corner, backdrop, sheet: isSheet, compact: isCompact } = latest.current;
    const box = { ...(isCompact ? measureFrame('compact') : frame), height: node.clientHeight };
    if (!isSheet) return { frame: box, frameRadius: corner, backdrop, sheet: false, still: inSide };
    const height = parts(node).surface?.getBoundingClientRect().height ?? box.height;
    return { frame: { ...box, height }, frameRadius: radius.dialog, backdrop, sheet: true };
  };

  // The frame follows the window (rotation, a resized desktop window, the keyboard shrinking #root), and the size class:
  // the rail or drawer appears and the panel moves, after the shell has rendered.
  useLayoutEffect(() => {
    const next = measureFrame(size, area);
    setFrame((now) => (sameFrame(now, next) ? now : next)); // on opening it is the same: no second render
  }, [size, area]);
  useEffect(() => {
    // The clipping frame follows #root in CSS. Only compact detents need the current numerical height.
    if (!compact || !stops) return;
    // The window and the visual viewport report the same change: an unchanged frame keeps its object and renders nothing.
    const update = () => {
      const next = measureFrame(sizeClassOf(window.innerWidth));
      setFrame((now) => (sameFrame(now, next) ? now : next));
    };
    window.addEventListener('resize', update);
    globalThis.visualViewport?.addEventListener('resize', update);
    return () => { window.removeEventListener('resize', update); globalThis.visualViewport?.removeEventListener('resize', update); };
  }, [compact, stops]);
  // The panel also moves without the window changing: the desktop drawer collapses or opens ("Comprimi") and the panel grows or shrinks
  // (user's report, 27 November: the open screen kept the old place and covered half the list). The panel itself is observed.
  useEffect(() => {
    const panel = size === 'compact' ? null : document.querySelector(area);
    if (!panel || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => setFrame((now) => {
      const next = measureFrame(size, area);
      return next.left === now.left && next.top === now.top && next.width === now.width && next.bottom === now.bottom ? now : next;
    });
    const observer = new ResizeObserver(update);
    observer.observe(panel);
    // Nuova spesa beside the page slides in without changing size: a screen opened on it meanwhile takes its final place.
    const settled = (event: Event) => { if (event.target === panel) update(); };
    panel.addEventListener('transitionend', settled);
    return () => { observer.disconnect(); panel.removeEventListener('transitionend', settled); };
  }, [size, area]);

  // A coloured screen covering the whole phone screen colours the system bars too (bootTheme.ts), until it closes.
  useLayoutEffect(() => {
    if (!tone || !compact || sheet || typeof document === 'undefined') return undefined;
    return overrideDocumentChrome(document, tone.background, theme.dark);
  }, [tone?.background, compact, sheet, theme.dark]);

  useEscape(true, onEscape);
  // From medium the navigation and the top bar around the screen stay in use (see the render): only the panel is covered.
  useFocusHandoff(true, true, surface, textEntry, compact ? 'app' : beside ? 'side' : 'panel');
  // Closed together when the app goes to another page (closeAllScreens).
  const latestEscape = useRef(onEscape);
  latestEscape.current = onEscape;
  useEffect(() => {
    const close = () => latestEscape.current() !== false;
    openScreens.set(close, beside);
    return () => { openScreens.delete(close); };
  }, [beside]);

  const chrome = useRef<((delay: number) => void) | null>(null);
  const openingFinished = useRef<Promise<boolean> | null>(null);
  // Opening in the commit that inserts the layer, before the first paint; closing from the cleanup, on a copy.
  useLayoutEffect(() => {
    const node = dom(root.current);
    // A new screen owns the foreground even if a previous screen is still sliding away.
    const returning = [...retiringScreens.values()].reverse().find((copy) => copy.getAttribute('aria-label') === label);
    const previous = returning ? parts(returning) : null;
    const resume = previous?.surface ? captureSlidePose(previous.surface, previous.scrim) : undefined;
    for (const retire of retiringScreens.keys()) retire();
    // A panel opening in peek is put there before the first paint, then rises to it like a sheet (the page stays, dimmed).
    const half = detentRef.current === 'peek';
    const { surface: opened, scrim: dimmed } = node ? parts(node) : { surface: null, scrim: null };
    const whole = node?.clientHeight || latest.current.frame.height;
    if (half && !textEntry) {
      const full = heightWithoutKeyboard(whole, rootLength('--nummo-backdrop-height'));
      awaited.current = full > whole ? full : null;
    }
    // Measured whole, before it is put in peek.
    const peek = fitTo(node, whole);
    if (half && opened) pose(opened, dimmed, peek, whole, latest.current.backdrop, true, peek);
    if (!latest.current.animate || !node || typeof node.animate !== 'function') return undefined;
    const opening = settingsFor(node);
    const travel = (half ? settledHeight(whole) - peek : opening.frame.height) + (half || opening.sheet ? spacing.xxxl : 0);
    let run: Run | null = slide(parts(node), half ? { ...opening, sheet: true } : opening, travel, true, resume);
    openingFinished.current = run.finished;
    // Phones, a whole screen: the top bar and the navigation of the page under it go away with the opening (and come back while it is
    // in peek, see below).
    chrome.current = compact && !latest.current.sheet && !half ? holdChrome(run.duration * chromeFadeStart) : null;
    void run.finished.then((done) => { if (done && run) { run.cancel(); run = null; } });
    return () => {
      const { animate: moving } = latest.current;
      const live = parts(node);
      const settings = settingsFor(node);
      const pose = live.surface && captureSlidePose(live.surface, live.scrim);
      const lowered = live.surface?.dataset.dragged === 'true' || detentRef.current === 'peek';
      run?.cancel();
      const host = document.getElementById('root');
      if (!moving || !host || !pose || !node.isConnected) { chrome.current?.(0); chrome.current = null; return; }
      const copy = node.cloneNode(true) as HTMLElement;
      copy.setAttribute('inert', '');
      copy.setAttribute('aria-hidden', 'true');
      copy.dataset.screenExit = 'true';
      copy.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
      // cloneNode copies the canvas element but leaves its bitmap blank during the exit.
      const originals = node.querySelectorAll('canvas');
      copy.querySelectorAll('canvas').forEach((canvas, index) => {
        const original = originals[index];
        if (original?.width && original.height) canvas.getContext('2d')?.drawImage(original, 0, 0);
      });
      // Keep the same responsive clipping frame as the live layer, including while the IME is closing.
      Object.assign(copy.style, { zIndex: '1000', pointerEvents: 'none' });
      const scrollPositions = [...node.querySelectorAll<HTMLElement>('[data-screen-scroll]')].map((element) => element.scrollTop);
      host.appendChild(copy);
      copy.querySelectorAll<HTMLElement>('[data-screen-scroll]').forEach((element, index) => { element.scrollTop = scrollPositions[index] ?? 0; });
      const copied = parts(copy);
      if (copied.surface && latest.current.fit && pose.top !== 'auto') copied.surface.style.top = pose.top;
      // The end of the slide must clear the largest viewport that can be revealed by the closing keyboard.
      const fullHeight = parseFloat(getComputedStyle(host).getPropertyValue('--nummo-backdrop-height')) || 0;
      const unclipped = fullHeight - settings.frame.top - (latest.current.compact ? 0 : latest.current.frame.bottom);
      const back = slide(copied, lowered ? { ...settings, sheet: true } : settings, Math.max(travel, settings.frame.height, unclipped), false, pose);
      // The top bar and the navigation come back while it goes down.
      chrome.current?.(0);
      chrome.current = null;
      const end = () => {
        if (!retiringScreens.delete(end)) return;
        back.cancel();
        copy.remove();
      };
      retiringScreens.set(end, copy);
      void back.finished.then(end);
    };
  }, []);

  // A compact screen without detents covers the shell after it slides in. Resume the shell canvas on cleanup, as the exit reveals it.
  useLayoutEffect(() => {
    if (!compact || sheet || stops) return undefined;
    const opening = openingFinished.current;
    if (!opening) return coverPageBackground();
    let active = true;
    let uncover: (() => void) | undefined;
    void opening.then((finished) => {
      if (active && finished) uncover = coverPageBackground();
    });
    return () => {
      active = false;
      uncover?.();
    };
  }, [compact, sheet, stops]);

  // Sheet: dragged down it closes (as the selectors' bottom sheets: `sheetDragOutcome`), from anywhere on it with a finger (user's
  // request, 24 November: "in tutto il pannello", not only the handle; the content keeps scrolling when it is not at its top) and
  // from the handle with a mouse. The surface follows without transition and the scrim fades with the distance; let go far or fast
  // enough it closes, otherwise it settles back.
  const handle = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    const grip = dom(handle.current);
    const node = dom(root.current);
    const { surface: sheetNode, scrim } = node ? parts(node) : { surface: null, scrim: null };
    if (!sheet || !node || !sheetNode) return undefined;
    let drag: { y: number; samples: DragSample[]; base: number; offset: number } | null = null;
    return watchDrag(node, sheetNode, grip ? [grip] : [], {
      owner: (dx, dy, scrolled) => latest.current.backDisabled ? 'list' : sheetGestureOwner(dx, dy, scrolled ? 1 : 0),
      begin: (y, time) => {
        const base = Math.max(0, sheetNode.getBoundingClientRect().bottom - node.getBoundingClientRect().bottom);
        sheetNode.getAnimations().forEach((animation) => animation.cancel());
        scrim?.getAnimations().forEach((animation) => animation.cancel());
        drag = { y, samples: [{ t: time, y }], base, offset: base };
      },
      follow: (y, time) => {
        if (!drag) return;
        drag.offset = Math.max(0, drag.base + y - drag.y);
        drag.samples.push({ t: time, y });
        if (drag.samples.length > 32) drag.samples.shift();
        sheetNode.style.transform = `translateY(${drag.offset}px)`;
        if (scrim) scrim.style.opacity = String(scrimOpacity * Math.max(0, 1 - drag.offset / Math.max(1, sheetNode.offsetHeight)));
      },
      finish: (y, time, commit) => {
        if (!drag) return false;
        const { offset, samples } = drag;
        drag = null;
        if (offset === 0) return false;
        if (commit && sheetDragOutcome(offset, recentVelocity([...samples, { t: time, y }]), sheetNode.offsetHeight) === 'dismiss') {
          sheetNode.dataset.dragged = 'true';
          latest.current.onBack();
          return true;
        }
        if (latest.current.animate) {
          sheetNode.animate([{ transform: `translateY(${offset}px)` }, { transform: 'translateY(0px)' }], { duration: motion.medium, easing: bezier(motion.enter) });
          if (scrim) scrim.animate({ opacity: [Number(getComputedStyle(scrim).opacity), scrimOpacity] }, { duration: motion.medium });
        }
        sheetNode.style.transform = '';
        if (scrim) scrim.style.opacity = '';
        return true;
      },
    });
  }, [sheet]);

  // ——— Details on phones: whole, peek, closed ———
  const topBar = useRef<ComponentRef<typeof View>>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  // Moves the screen to a position (animated from where it is, on the opening's spring) and keeps it there with an inline transform.
  const settle = useCallback((target: Detent, from?: number) => {
    const node = dom(root.current);
    const { surface: moving, scrim } = node ? parts(node) : { surface: null, scrim: null };
    if (!node || !moving) return;
    const height = latest.current.frame.height;
    const peek = peekAt(height);
    const y = target === 'peek' ? peek : 0;
    const sizing = latest.current.fit;
    const start = from ?? Math.max(0, moving.getBoundingClientRect().top - node.getBoundingClientRect().top);
    moving.getAnimations().forEach((animation) => animation.cancel());
    scrim?.getAnimations().forEach((animation) => animation.cancel());
    const fade = (at: number) => String(detentScrim(at, height, peek));
    const room = insetPart(moving);
    room?.getAnimations().forEach((animation) => animation.cancel());
    pose(moving, null, y, height, latest.current.backdrop, sizing, peek);
    if (scrim) scrim.style.opacity = y ? fade(y) : '';
    if (latest.current.animate && start !== y) {
      const spring = springEasing(slideSpring, slideTimings.precision);
      const easing = CSS.supports?.('animation-timing-function', 'linear(0, 1)') ? spring.easing : bezier(motion.enter);
      // Corners and shadow travel with it: squared off only as it lands whole.
      const look = (at: number) => ({ ...(sizing ? { top: `${at}px` } : { transform: `translateY(${at}px)` }), borderTopLeftRadius: `${at > 0 ? slideTimings.corner : 0}px`,
        borderTopRightRadius: `${at > 0 ? slideTimings.corner : 0}px`, boxShadow: at > 0 ? liftShadow(latest.current.backdrop) : flatShadow(latest.current.backdrop) });
      moving.animate([look(start), look(y)], { duration: spring.duration, easing });
      room?.animate({ height: [`${insetAt(room, start)}px`, `${insetAt(room, y)}px`] }, { duration: spring.duration, easing });
      scrim?.animate({ opacity: [fade(start), y ? fade(y) : '0'] }, { duration: spring.duration, easing: 'linear' });
    }
    // In peek the page's top bar and navigation show again above the screen (dimmed); whole, they go away again.
    if (target === 'peek') { chrome.current?.(0); chrome.current = null; }
    else if (latest.current.animate && !chrome.current) chrome.current = holdChrome();
    detentRef.current = target;
    setDetent(target);
  }, []);
  // Measured panels may resize after the shell's viewport update. Reveal inside their own scrolling content again.
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const active = document.activeElement as HTMLElement | null;
    if (active && isTextEntry(active)) revealFocusedField(document, spacing.xl, dom(root.current));
  }, [frame.height]);
  // The height changes (rotation, the browser's bars): peek keeps its place (half, or fitted again to the content).
  useLayoutEffect(() => {
    if (!stops) return;
    const node = dom(root.current);
    const before = peekAt(frame.height);
    if (awaited.current !== null && frame.height >= awaited.current - 1) awaited.current = null;
    const peek = fitTo(node, frame.height);
    if (!node || detentRef.current !== 'peek') return;
    const { surface: moving, scrim } = parts(node);
    // Still moving towards another place: it goes on from where it is instead of jumping.
    if (moving && Math.abs(peek - before) > 1 && moving.getAnimations().length > 0) { settle('peek'); return; }
    if (moving) pose(moving, scrim, peek, frame.height, latest.current.backdrop, fit, peek);
  }, [frame.height, stops]); // eslint-disable-line react-hooks/exhaustive-deps
  // The keyboard did not close after all: peek goes where the real height wants it.
  useEffect(() => {
    if (awaited.current === null) return undefined;
    const timer = setTimeout(() => {
      if (awaited.current === null) return;
      awaited.current = null;
      fitTo(dom(root.current), latest.current.frame.height);
      if (detentRef.current === 'peek') settle('peek');
    }, keyboardWait);
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A fitted panel follows its content upwards: a month with one week more raises peek (never lowered while open).
  useEffect(() => {
    // First of all: finding the scroller reads the style of every element, wasted on the screens that are not fitted.
    if (!fitPeek || !fit || !stops || typeof ResizeObserver === 'undefined') return undefined;
    const node = dom(root.current);
    const surfaceNode = node ? parts(node).surface : null;
    const inner = surfaceNode ? findScroller(surfaceNode)?.firstElementChild : null;
    if (!node || !inner) return undefined;
    let gone = false;
    let waiting = false;
    const refit = () => {
      if (gone || waiting) return;
      // While the screen is moving (the spring to peek, or a drag) its own change of height makes the content resize: a settle
      // started then replaced the running animation and the screen jumped to its end (28 November, on a recording, measured in
      // headless Chromium: top 450 → 515 mid-spring). It waits for the movement to end, then looks again.
      const running = parts(node).surface?.getAnimations() ?? [];
      if (running.length > 0) {
        waiting = true;
        void Promise.allSettled(running.map((animation) => animation.finished)).then(() => { waiting = false; refit(); });
        return;
      }
      const before = peekAt(latest.current.frame.height);
      const next = fitTo(node, latest.current.frame.height, fitPeek !== 'shrink');
      // Up to a pixel it is rounding, not new content: no new settle (each one animates and is observed again).
      if (Math.abs(next - before) > 1 && detentRef.current === 'peek') settle('peek', before);
    };
    const observer = new ResizeObserver(refit);
    observer.observe(inner);
    return () => { gone = true; observer.disconnect(); };
  }, [fitPeek, fit, stops]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const node = dom(root.current);
    const bar = dom(topBar.current);
    const list = (scroller.current as { getScrollableNode?: () => unknown } | null)?.getScrollableNode?.();
    const content = list instanceof HTMLElement ? list : null;
    const moving = node ? parts(node).surface : null;
    const scrim = node ? parts(node).scrim : null;
    if (!stops || !node || !moving) return undefined;
    let drag: { start: number; base: number; samples: DragSample[]; y: number } | null = null;
    const height = () => latest.current.frame.height;
    const begin = (y: number, time: number) => {
      const base = Math.max(0, moving.getBoundingClientRect().top - node.getBoundingClientRect().top);
      moving.getAnimations().forEach((animation) => animation.cancel());
      scrim?.getAnimations().forEach((animation) => animation.cancel());
      drag = { start: y, base, samples: [{ t: time, y }], y: base };
    };
    const follow = (y: number, time: number) => {
      if (!drag) return;
      drag.y = Math.max(0, drag.base + y - drag.start);
      drag.samples.push({ t: time, y });
      if (drag.samples.length > 32) drag.samples.shift();
      pose(moving, scrim, drag.y, height(), latest.current.backdrop, latest.current.fit, peekAt(height()));
    };
    // Returns whether the screen moved, so the click that may follow is not taken by what is under the finger.
    const finish = (y: number, time: number, commit: boolean): boolean => {
      if (!drag) return false;
      const { y: at, base, samples } = drag;
      drag = null;
      if (at === base && at === (detentRef.current === 'peek' ? peekAt(height()) : 0)) return false;
      const outcome = commit ? detentOutcome(at, recentVelocity([...samples, { t: time, y }]), height(), detentRef.current, peekAt(height()), halfway) : detentRef.current;
      if (outcome === 'dismiss') {
        if (latest.current.backDisabled) { settle(detentRef.current, at); return true; }
        moving.dataset.dragged = 'true';
        latest.current.onBack();
        return true;
      }
      settle(outcome, at);
      return true;
    };
    if (content) content.style.overscrollBehaviorY = 'contain'; // no pull-to-refresh or scroll chaining to the page behind
    // A panel in peek opens whole when a text field takes the focus: the keyboard would leave almost nothing of it.
    const typing = (event: FocusEvent) => {
      const target = event.target;
      if (detentRef.current === 'peek' && target instanceof HTMLElement && isTextEntry(target)) settle('full');
    };
    moving.addEventListener('focusin', typing);
    // From anywhere on the screen with a finger (user's request, 24 November), from the top bar with a mouse.
    const stop = watchDrag(node, moving, bar ? [bar] : [], {
      owner: (dx, dy, scrolled) => detailGestureOwner(dx, dy, scrolled ? 1 : 0, detentRef.current),
      begin, follow, finish,
    });
    return () => { stop(); moving.removeEventListener('focusin', typing); if (content) content.style.overscrollBehaviorY = ''; };
  }, [stops, settle, halfway]);

  // Details use the page's margins; editors keep the 24 of their blocks (Paper's Content/Actions), and the top bar lines up with them.
  const padding = !scroll ? spacing.xl : compact ? spacing.md : size === 'medium' ? spacing.xl : spacing.xxl;
  const side = compact ? Math.max(insets.left, insets.right) : 0;
  return (<>
    {/* From medium the screen covers only the content panel: the navigation, the top bar and the account menu around it stay
        usable, and going to another page closes the open screens first (closeAllScreens), so the new page shows at once (user's
        request, 25 November; a transparent layer kept them from being pressed from 24 November). */}
    {/* A sheet rides on the Android keyboard while it moves (data-ime-lift, theme/imeTransition.ts), scrim included: the strip it
        leaves at the bottom is under the keyboard. */}
    <View ref={root} role="dialog" aria-modal={compact} aria-label={label} {...{ dataSet: { screenPart: 'root', ...(sheet ? { imeLift: 'true' } : {}) } }}
      style={[styles.root, compact ? styles.rootFull : { left: frame.left, top: frame.top, width: frame.width, bottom: frame.bottom }]}>
      {sheet ? <Pressable {...part('scrim')} accessibilityRole="button" accessibilityLabel={backLabel} focusable={false} disabled={backDisabled} onPress={onBack}
        style={[StyleSheet.absoluteFill, styles.sheetScrim, { backgroundColor: colors.backdrop, opacity: scrimOpacity, borderRadius: frameRadius }]} />
        : <View {...part('scrim')} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.backdrop, opacity: 0, borderRadius: frameRadius }]} />}
      {/* In peek the dimmed page above the screen closes it at a tap, like the scrim of a sheet. */}
      {stops && detent === 'peek' && <Pressable accessibilityRole="button" accessibilityLabel={backLabel} focusable={false} disabled={backDisabled} onPress={onBack}
        style={[styles.catcher, { height: fitted ?? peekOffset(settledHeight(frame.height)) }]} />}
      <View ref={surface} {...part('surface')} style={sheet
        ? [styles.sheet, styles.surface, { backgroundColor: background, maxHeight: `max(0px, 100% - ${insets.top + spacing.xxxl}px)` as unknown as number }]
        : [StyleSheet.absoluteFill, styles.surface, { borderRadius: frameRadius, backgroundColor: background }]}>
        {/* No animated background behind a screen, a sheet or a panel (29 November, on request: it distracted from forms and lists); the page under it is covered. */}
        <View {...part('content')} style={sheet ? styles.sheetContent : styles.content}>
          {sheet ? <View style={[styles.sheetTop, { paddingLeft: padding + side, paddingRight: padding + side }]}>
            {/* The drag handle (user's request, 23 November: "per buttare giù la scheda"); a wide hit area around the small bar. */}
            <View ref={handle} {...part('handle')} aria-hidden style={styles.handleArea}><View style={[styles.handle, { backgroundColor: colors.onSurfaceVariant }]} /></View>
            {title !== undefined && <Text variant="titleLarge" accessibilityRole="header" aria-level={1} numberOfLines={2} style={[styles.sheetTitle, tone && { color: tone.content }]}>{title}</Text>}
          </View> : <>
          {/* The status bar's room, only where the screen reaches it: in peek there is none (27 December). */}
          {compact && <View {...{ dataSet: { screenPart: 'inset', inset: String(insets.top) } }} aria-hidden style={{ height: stops && detent === 'peek' ? 0 : insets.top, flexShrink: 0 }} />}
          <View ref={topBar} style={[styles.topBar, { paddingTop: (stops ? handleClearance : spacing.lg), paddingLeft: padding + side, paddingRight: padding + side }]}>
            {/* The handle of a detail on phones: shows that it can be pulled down, and shrinks or expands it at a tap (closes it when it has no half). */}
            {stops && <Pressable accessibilityRole="button" accessibilityLabel={!halfway ? backLabel : detent === 'peek' ? t("Espandi i dettagli") : t("Riduci i dettagli")} disabled={!halfway && backDisabled}
              onPress={() => { if (halfway) settle(detent === 'peek' ? 'full' : 'peek'); else onBack(); }} style={styles.detentHandle}>
              <View style={[styles.handle, { backgroundColor: colors.onSurfaceVariant }]} />
            </Pressable>}
            {/* Tonal round button, larger than a bare icon (user's request, 23 November), a little below the edge. */}
            {!stops && <StateLayerPressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} disabled={backDisabled}
              layerColor={button.color} radius={radius.pill} style={[styles.back, { backgroundColor: button.background, borderColor: button.border }]}>
              <SvgIcon shape={iconShapes.chevronLeft} size={28} color={button.color} />
            </StateLayerPressable>}
            {title !== undefined && subtitle === undefined && <Text variant="titleLarge" accessibilityRole="header" aria-level={1} numberOfLines={2} style={[styles.title, tone && { color: tone.content }]}>{title}</Text>}
            {title !== undefined && subtitle !== undefined && <View style={styles.titleBlock}>
              <Text variant="titleLarge" accessibilityRole="header" aria-level={1} numberOfLines={2} style={tone && { color: tone.content }}>{title}</Text>
              <Text variant="bodySmall" aria-live="polite" style={{ color: tone?.content ?? colors.onSurfaceVariant }}>{subtitle}</Text>
            </View>}
            {headerActions !== undefined && <View style={styles.headerActions}>{headerActions}</View>}
          </View></>}
          {scroll ? <>
          <ScrollView ref={scroller} style={styles.grow} keyboardShouldPersistTaps="handled" {...{ dataSet: { screenScroll: 'true', panelScroll: size === 'expanded' ? 'true' : undefined } }}
            contentContainerStyle={[styles.scroll, { paddingHorizontal: padding + side, paddingBottom: footer ? spacing.md : bottomInsetSpace(insets.bottom, padding) }]}>
            <ThemeProvider theme={toned}>{children}</ThemeProvider>
          </ScrollView>
          {!stops && <ThemeProvider theme={toned}><FastScrollbar scroller={scroller} bottomInset={footer ? 0 : insets.bottom} /></ThemeProvider>}
          {footer ? <View {...{ dataSet: { formActions: 'true' } }}
            style={{ paddingHorizontal: padding + side, paddingTop: spacing.sm, paddingBottom: bottomInsetSpace(insets.bottom, padding) }}>
            <ThemeProvider theme={toned}>{footer}</ThemeProvider>
          </View> : null}
          </> : <View style={[sheet ? styles.sheetBody : styles.grow, { paddingLeft: side, paddingRight: side, paddingBottom: bottomInsetSpace(insets.bottom) }]}><ThemeProvider theme={toned}>{children}</ThemeProvider></View>}
        </View>
      </View>
    </View>
  </>
  );
}

// Drag of a screen or a sheet. Touch: from anywhere on `surface`; the gesture goes to the screen only when `owner` says so
// (decided once, past the slop; `scrolled`: the content under the finger is not at its top), otherwise it stays a native scroll.
// Mouse and pen: from the `handles` (a sheet's handle, a detail's top bar), past the slop, so a click on Back stays a click. A
// click that follows a drag at once (the browser may send it to what was under the finger) is dropped. Returns the cleanup.
type DragOps = {
  owner: (dx: number, dy: number, scrolled: boolean) => 'pending' | 'sheet' | 'list';
  begin: (y: number, time: number) => void;
  follow: (y: number, time: number) => void;
  // Whether the screen moved.
  finish: (y: number, time: number, commit: boolean) => boolean;
};
function watchDrag(root: HTMLElement, surface: HTMLElement, handles: HTMLElement[], { owner, begin, follow, finish }: DragOps): () => void {
  const cleanups: (() => void)[] = [];
  const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, handler: (event: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions) => {
    target.addEventListener(type, handler, options);
    cleanups.push(() => target.removeEventListener(type, handler, options));
  };
  let swallowUntil = 0;
  // A new press is a tap of its own: only the click of the drag itself is dropped (26 December: a tap within half a second was lost).
  listen(root, 'pointerdown', () => { swallowUntil = 0; }, { capture: true });
  const done = (moved: boolean) => { if (moved) swallowUntil = performance.now() + 500; };
  for (const grip of handles) {
    const previous = grip.style.touchAction;
    // Not 'none': Chromium then takes the drag for a fling and swallows the next tap on the page (26 December, measured: no click up to
    // 300 ms later). Nothing scrolls here anyway: the touchmove of a drag is prevented below.
    grip.style.touchAction = 'pan-y';
    cleanups.push(() => { grip.style.touchAction = previous; });
    let press: { id: number; y: number; dragging: boolean } | null = null;
    listen(grip, 'pointerdown', (event) => {
      if (event.pointerType === 'touch' || event.button !== 0 || !event.isPrimary) return; // fingers: the touch events below
      press = { id: event.pointerId, y: event.clientY, dragging: false };
    });
    listen(grip, 'pointermove', (event) => {
      if (!press || event.pointerId !== press.id) return;
      if (!press.dragging) {
        if (event.clientY - press.y < sheetDragSlop && press.y - event.clientY < sheetDragSlop) return;
        press.dragging = true;
        begin(event.clientY, event.timeStamp);
        try { grip.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
      }
      follow(event.clientY, event.timeStamp);
    });
    const end = (event: PointerEvent, commit: boolean) => {
      if (!press || event.pointerId !== press.id) return;
      const dragging = press.dragging;
      press = null;
      if (dragging) done(finish(event.clientY, event.timeStamp, commit));
    };
    listen(grip, 'pointerup', (event) => end(event, true));
    listen(grip, 'pointercancel', (event) => end(event, false));
  }
  let touch: { id: number; x: number; y: number; scrolled: boolean; owner: 'pending' | 'sheet' | 'list' } | null = null;
  const find = (touches: TouchList) => touch ? Array.from(touches).find((item) => item.identifier === touch?.id) : undefined;
  listen(surface, 'touchstart', (event) => {
    const first = event.touches[0];
    if (event.touches.length !== 1 || !first) {
      if (touch?.owner === 'sheet') finish(touch.y, event.timeStamp, false);
      touch = null;
      return;
    }
    touch = { id: first.identifier, x: first.clientX, y: first.clientY, scrolled: scrolledBetween(event.target, surface), owner: 'pending' };
  }, { passive: true });
  listen(surface, 'touchmove', (event) => {
    const point = find(event.changedTouches);
    if (!touch || !point || touch.owner === 'list') return;
    if (touch.owner === 'pending') {
      touch.owner = owner(point.clientX - touch.x, point.clientY - touch.y, touch.scrolled);
      if (touch.owner !== 'sheet') return;
      begin(point.clientY, event.timeStamp); // from here, so the screen does not jump by the slop
    }
    if (event.cancelable) event.preventDefault(); // nothing scrolls or overscrolls under a drag of the screen
    follow(point.clientY, event.timeStamp);
  }, { passive: false });
  const end = (event: TouchEvent, commit: boolean) => {
    const point = find(event.changedTouches);
    if (!touch || !point) return;
    const was = touch.owner;
    touch = null;
    if (was === 'sheet') done(finish(point.clientY, event.timeStamp, commit));
  };
  listen(surface, 'touchend', (event) => end(event, true));
  listen(surface, 'touchcancel', (event) => end(event, false));
  listen(root, 'click', (event) => {
    if (performance.now() > swallowUntil) return;
    swallowUntil = 0;
    event.stopPropagation();
    event.preventDefault();
  }, { capture: true });
  return () => cleanups.forEach((cleanup) => cleanup());
}

// Whether some scroll container between the touched element and the surface is scrolled away from its top.
function scrolledBetween(target: EventTarget | null, surface: HTMLElement): boolean {
  for (let node = target instanceof Element ? target : null; node && node !== surface; node = node.parentElement) {
    if (node.scrollTop > 0) return true;
  }
  return false;
}

// No shadow above a lifted edge (28 November, on request, after two recordings: it smeared a dark band over the page above the panels).
// The scrim alone separates the panel from the page; the constant stays so the animations keep one shape (corners, shadow).
const noShadow = '0px 0px 0px #00000000';
const liftShadow = (_backdrop: string) => noShadow;
const flatShadow = (_backdrop: string) => noShadow;

// A detail moved down by `y` (dragged, or in peek): the screen's edge shows as during the slide, with round top corners and a
// shadow above it, and the page above is dimmed as under a sheet, fading only past the peek position on the way to closing.
function detentScrim(y: number, height: number, peek = peekOffset(height)): number {
  return y <= peek ? scrimOpacity * Math.min(1, y / Math.max(1, peek)) : scrimOpacity * Math.max(0, 1 - (y - peek) / Math.max(1, height - peek));
}
// The room of the status bar at the top of a screen lowered by `y`: only what the bar still covers.
const insetPart = (surface: HTMLElement) => surface.querySelector<HTMLElement>('[data-screen-part="inset"]');
const insetAt = (room: HTMLElement, y: number) => Math.max(0, (Number(room.dataset.inset) || 0) - y);
// `sizing` (a panel): the top edge moves and the screen gets shorter, instead of a transform of the whole screen.
function pose(surface: HTMLElement, scrim: HTMLElement | null, y: number, height: number, backdrop: string, sizing = false, peek = peekOffset(height)): void {
  const lifted = y > 0;
  const room = insetPart(surface);
  if (room) room.style.height = `${insetAt(room, y)}px`;
  if (sizing) surface.style.top = lifted ? `${y}px` : '';
  else surface.style.transform = lifted ? `translateY(${y}px)` : '';
  surface.style.borderTopLeftRadius = lifted ? `${slideTimings.corner}px` : '';
  surface.style.borderTopRightRadius = lifted ? `${slideTimings.corner}px` : '';
  surface.style.boxShadow = lifted ? liftShadow(backdrop) : '';
  if (scrim) scrim.style.opacity = lifted ? String(detentScrim(y, height, peek)) : '';
}

// How long a panel waits for the keyboard to go before it takes the page's height as it is.
const keyboardWait = 800;
// A length GlobalStyle keeps on the root element, in px (0 when it is not set).
function rootLength(name: string): number {
  return parseFloat(document.documentElement.style.getPropertyValue(name)) || 0;
}
// The part of the navigation bar's inset the keyboard covers: the panel's bottom padding gets it back when the keyboard goes.
const coveredInset = () => Math.min(rootLength('--nummo-navigation-inset'), rootLength('--nummo-ime-offset'));

// The scroller of a panel: its first descendant that scrolls vertically (the ScrollView inside the dialog's scroll area).
function findScroller(surface: HTMLElement): HTMLElement | null {
  return [...surface.querySelectorAll<HTMLElement>('*')].find((node) => /^(auto|scroll)$/.test(getComputedStyle(node).overflowY)) ?? null;
}
// The height a panel takes to show all its content: its own height, less what its scroller shows, plus what its scroller holds.
// The same whether the panel is whole (spare room in the scroller) or in peek (content cut): the rest (bars, actions) is fixed.
// The scroll content grows to fill the screen (flexGrow), so its own box depends on the panel's height: measured from it, a panel
// fitted to its content fed its own size back (user's video, 26 November: the "Modello" panel bobbed up and down by a few pixels
// for ever, each settle animation re-measuring a height in between). The content's natural height is the span of its children
// plus its padding, which does not depend on the panel.
function contentNeed(surface: HTMLElement | null): number {
  const scroller = surface ? findScroller(surface) : null;
  const inner = scroller?.firstElementChild;
  if (!surface || !scroller || !(inner instanceof HTMLElement)) return 0;
  // Without the status bar's room, which is not there in peek.
  return surface.getBoundingClientRect().height - (insetPart(surface)?.offsetHeight ?? 0) - scroller.clientHeight + naturalHeight(inner);
}
function naturalHeight(inner: HTMLElement): number {
  const children = [...inner.children].filter((child) => child.getClientRects().length > 0);
  const style = getComputedStyle(inner);
  const padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
  if (children.length === 0) return padding;
  const top = Math.min(...children.map((child) => child.getBoundingClientRect().top));
  const bottom = Math.max(...children.map((child) => child.getBoundingClientRect().bottom));
  return bottom - top + padding;
}

// Every open screen, newest last. Going to another page (a destination, a page of the account menu, "Fatto") closes them all
// first (user's report, 23 November: the date picker stayed above Settings opened from the account menu on desktop). Each
// closes as its own Back/Escape would; one that refuses (an operation running) stays, and then the navigation does not happen
// (false): the page would change unseen under the screen (user's report, 25 November).
// Each with whether it is in the panel beside the page: `where` closes just those, or just the others.
const openScreens = new Map<() => boolean, boolean>();
const retiringScreens = new Map<() => void, HTMLElement>();
let screensClosedForNavigation = -Infinity;
export function closeAllScreens(where: 'all' | 'side' | 'page' = 'all'): boolean {
  if (openScreens.size) screensClosedForNavigation = performance.now();
  let closed = true;
  for (const [close, inSide] of [...openScreens].reverse()) {
    if (where !== 'all' && inSide !== (where === 'side')) continue;
    if (!close()) { closed = false; break; }
  }
  return closed;
}

// ——— the app's chrome on phones ———

// On phones a screen covers the whole app, top bar and floating navigation included, but it covers them only at the end of
// its growth and uncovers them at once when it starts shrinking: they showed over the growing screen and over its Back button
// (user's report, 24 November). While at least one whole screen is open they fade out (marked `data-app-chrome` in AppShell),
// with the opening, and come back with the closing of the last one, after its content has gone. Web Animations only, so the
// shell renders nothing and keeps its own opacity (the navigation hidden for the keyboard).
// The fade waits for the rising screen to cover the top (27 November, on request): started at once, it uncovered the page content
// scrolled under the glass bar (the "Totale" card) over the status bar for a few frames. `chromeFadeStart` = share of the slide.
const chromeFadeStart = 0.6;
let chromeHolders = 0;
const chromeFades = new Map<HTMLElement, Animation>();
function fadeChrome(element: HTMLElement, to: number, duration: number, delay: number) {
  const from = Number(getComputedStyle(element).opacity);
  chromeFades.get(element)?.cancel();
  const fade = element.animate([{ opacity: from }, { opacity: to }], { duration, delay, easing: 'linear', fill: 'both' });
  chromeFades.set(element, fade);
  if (to === 1) void fade.finished.then(() => {
    if (chromeFades.get(element) !== fade) return;
    chromeFades.delete(element);
    fade.cancel();
  }, () => undefined);
}

function holdChrome(delay = 0): (delay: number) => void {
  chromeHolders += 1;
  if (chromeHolders === 1) {
    document.querySelectorAll<HTMLElement>('[data-app-chrome]').forEach((element) => fadeChrome(element, 0, motion.short, delay));
  }
  let released = false;
  return (delay) => {
    if (released) return;
    released = true;
    chromeHolders = Math.max(0, chromeHolders - 1);
    if (chromeHolders > 0) return;
    for (const [element, fade] of chromeFades) {
      if (element.isConnected) fadeChrome(element, 1, motion.medium, delay);
      else { fade.cancel(); chromeFades.delete(element); }
    }
  };
}

// ——— the slide ———

type Parts = { surface: HTMLElement | null; scrim: HTMLElement | null };
// `duration`: the whole run in ms.
type Run = { finished: Promise<boolean>; cancel: () => void; duration: number };
// `still`: a screen of the side panel, which leaves the page as it is. `frame`: the area the screen covers (a sheet: its own height); `frameRadius`: its corners once open (the rounded desktop panel).
type Settings = { frame: Box; frameRadius: number; backdrop: string; sheet: boolean; still?: boolean };
type SlidePose = {
  transform: string;
  top: string;
  scrim: number;
  page: string | undefined;
  borderTopLeftRadius: string;
  borderTopRightRadius: string;
};
const pageSlides = new WeakMap<HTMLElement, Animation>();

const part = (name: string) => ({ dataSet: { screenPart: name } }) as object;
function parts(node: HTMLElement): Parts {
  const find = (name: string) => node.querySelector<HTMLElement>(`[data-screen-part="${name}"]`);
  return { surface: find('surface'), scrim: find('scrim') };
}

function captureSlidePose(surface: HTMLElement, scrim: HTMLElement | null): SlidePose {
  const { transform, top, borderTopLeftRadius, borderTopRightRadius } = getComputedStyle(surface);
  const page = document.querySelector<HTMLElement>('[role="main"]');
  return { transform, top, borderTopLeftRadius, borderTopRightRadius, scrim: scrim ? Number(getComputedStyle(scrim).opacity) : 0,
    page: page && pageSlides.has(page) ? getComputedStyle(page).transform : undefined };
}

// The surface moves on the existing spring and accelerating exit. The clipping frame and its content can resize
// independently; the endpoints of this run are fixed in pixels, and an interrupted entrance exits from its painted pose.
function slide({ surface, scrim }: Parts, { frame, frameRadius, backdrop, sheet, still }: Settings, travel: number, opening: boolean, pose?: SlidePose): Run {
  const animations: Animation[] = [];
  const both = 'both' as const;
  const { close, pageScale, corner, precision } = slideTimings;
  let duration = 0;
  if (surface && scrim) {
    const spring = springEasing(slideSpring, precision);
    const view = surface.ownerDocument.defaultView;
    const rising = view?.CSS?.supports?.('animation-timing-function', 'linear(0, 1)') ? spring.easing : bezier(motion.enter);
    duration = opening ? spring.duration : close;
    const curve = opening ? rising : bezier(motion.exitEasing);
    const away = `translateY(${travel}px)`;
    const startTransform = pose?.transform ?? (opening ? away : 'translateY(0px)');
    animations.push(surface.animate({ transform: [startTransform, opening ? 'translateY(0px)' : away] }, { duration, easing: curve, fill: both }));
    // Shadow (and, for a whole screen, round top corners: a sheet always has them) while it moves; radius, not a clip, so the shadow shows.
    const lifted = { boxShadow: liftShadow(backdrop), ...(sheet ? null : { borderTopLeftRadius: `${corner}px`, borderTopRightRadius: `${corner}px` }) };
    const flat = { boxShadow: flatShadow(backdrop), ...(sheet ? null : { borderTopLeftRadius: `${frameRadius}px`, borderTopRightRadius: `${frameRadius}px` }) };
    if (opening || !sheet) {
      const start = pose ? { ...flat, borderTopLeftRadius: pose.borderTopLeftRadius, borderTopRightRadius: pose.borderTopRightRadius } : lifted;
      animations.push(surface.animate(opening ? [start, { ...lifted, offset: 0.6 }, flat] : [start, { ...lifted, offset: 0.3 }, lifted],
        { duration, easing: 'linear', fill: both }));
    }
    // The page under a whole screen steps back a little (around the centre of what is in view) and comes forward on the way down;
    // not under a sheet (it stays in view above it), nor when the screens close because the app goes to another page (that page
    // makes its own entrance).
    const page = sheet || still || (!opening && performance.now() - screensClosedForNavigation < 1000) ? null : pageUnder(frame);
    if (page) {
      const previous = pageSlides.get(page.node);
      const from = pose?.page ?? (previous ? getComputedStyle(page.node).transform : opening ? 'scale(1)' : `scale(${pageScale})`);
      previous?.cancel();
      page.node.style.transformOrigin = page.origin;
      const behind = page.node.animate({ transform: [from, opening ? `scale(${pageScale})` : 'scale(1)'] },
        { duration, easing: opening ? curve : bezier(motion.easing), fill: both });
      pageSlides.set(page.node, behind);
      animations.push(behind);
      // Let go as soon as it ends: opening, the page is covered by then (its scale back to 1 is never seen); closing it ends at 1.
      // A finished animation left filling would keep a transform on the page for good.
      const release = () => {
        if (pageSlides.get(page.node) !== behind) return;
        pageSlides.delete(page.node);
        behind.cancel();
        page.node.style.transformOrigin = '';
      };
      void behind.finished.then(release, release);
    }
    // The scrim: a whole screen covers it once open; a sheet keeps it (its own style), and takes it away as it goes down.
    animations.push(scrim.animate({ opacity: [pose?.scrim ?? (opening ? 0 : scrimOpacity), opening ? scrimOpacity : 0] },
      { duration, easing: 'linear', fill: both }));
  }
  const cancel = () => {
    animations.forEach((animation) => animation.cancel());
  };
  const finished = Promise.all(animations.map((animation) => animation.finished)).then(() => true, () => false);
  return { finished, cancel, duration };
}

// The page (AppShell's main) under a screen, with the centre of its part in view as the origin of a scale.
function pageUnder(frame: Box): { node: HTMLElement; origin: string } | null {
  const node = document.querySelector<HTMLElement>('[role="main"]');
  const root = rootBox();
  if (!node || !root) return null;
  const rect = node.getBoundingClientRect();
  const x = root.left + frame.left + frame.width / 2 - rect.left;
  const y = root.top + frame.top + frame.height / 2 - rect.top;
  return { node, origin: `${Math.round(x)}px ${Math.round(y)}px` };
}

// ——— frame ———

const bezier = (curve: readonly number[]) => `cubic-bezier(${curve.join(', ')})`;

function dom(node: unknown): HTMLElement | null {
  return typeof HTMLElement !== 'undefined' && node instanceof HTMLElement ? node : null;
}

// Coordinates of the portal layer: #root, which is fixed on the visible area (and moved down by iOS's keyboard pan).
function rootBox(): DOMRect | null {
  return typeof document === 'undefined' ? null : document.getElementById('root')?.getBoundingClientRect() ?? null;
}

// Phones: the whole app. From medium up: the content panel (AppShell marks it `data-app-panel`), or the one beside it (`area`).
const sameFrame = (a: Box & { bottom: number }, b: Box & { bottom: number }): boolean =>
  a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height && a.bottom === b.bottom;

function measureFrame(size: SizeClass, area: string = pagePanel): Box & { bottom: number } {
  const root = rootBox();
  if (!root) return { left: 0, top: 0, width: 0, height: 0, bottom: 0 };
  const panel = size === 'compact' ? null : document.querySelector(area)?.getBoundingClientRect();
  if (!panel || !(panel.width > 0)) return { left: 0, top: 0, width: root.width, height: root.height, bottom: 0 };
  return { left: panel.left - root.left, top: panel.top - root.top, width: panel.width, height: panel.height, bottom: root.bottom - panel.bottom };
}

// With the handle on top (details and panels on phones), what follows starts below it, not beside it (user's report, 24 November:
// the title touched the handle): the handle's 24-high target at 4 from the top, then 12.
const handleClearance = spacing.xs + 24 + spacing.md;

const styles = StyleSheet.create({
  root: { position: 'absolute' },
  // On phones the frame is the whole of #root: sized by CSS, so it follows the keyboard in the very frame of #root's new height. The measured
  // frame (state) arrives a React render later, and with the keyboard animating the screen lagged and then jumped (28 November, recording).
  rootFull: { left: 0, top: 0, width: '100%', height: '100%' },
  surface: { overflow: 'hidden' },
  content: { flex: 1 },
  grow: { flex: 1, minHeight: 0 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingBottom: spacing.sm },
  back: { width: 52, height: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', flexShrink: 0, borderWidth: 1 },
  title: { flex: 1, minWidth: 0 },
  titleBlock: { flex: 1, minWidth: 0 },
  headerActions: { flexDirection: 'row', gap: spacing.sm, marginLeft: 'auto' },
  scroll: { flexGrow: 1, gap: spacing.xl, paddingTop: spacing.sm },
  sheetScrim: { cursor: 'auto' } as object,
  catcher: { position: 'absolute', top: 0, left: 0, right: 0, cursor: 'auto' } as object,
  // Centred on the top edge of a detail, a wide target around the small bar.
  detentHandle: { position: 'absolute', top: spacing.xs, left: '50%', marginLeft: -48, width: 96, height: 24, alignItems: 'center', justifyContent: 'center', cursor: 'grab' } as object,
  // Bottom of the frame, centred, at most 640 wide (Material 3 bottom sheet on large screens).
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxWidth: 640, marginHorizontal: 'auto',
    borderTopLeftRadius: radius.dialog, borderTopRightRadius: radius.dialog },
  sheetContent: { flexShrink: 1, minHeight: 0 },
  sheetBody: { flexShrink: 1, minHeight: 0 },
  sheetTop: { alignItems: 'stretch', paddingTop: spacing.xs },
  handleArea: { alignSelf: 'center', width: 96, height: 32, alignItems: 'center', justifyContent: 'center', cursor: 'grab' } as object,
  handle: { width: 32, height: 4, borderRadius: 2, opacity: 0.4 },
  sheetTitle: { marginTop: spacing.xs },
});
