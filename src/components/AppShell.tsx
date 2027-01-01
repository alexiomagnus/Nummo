import { useI18n } from '../i18n/I18nProvider';
import { Logo } from './Logo';
import { createContext, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useOptimistic, useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Animated, Easing, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { FAB, Text, ThemeProvider, useTheme } from 'react-native-paper';
import { bottomInsetSpace, useInsets } from '../theme/insets';
import { layerTransition, transitions } from '../theme/motion';
import { detailSpring } from '../theme/containerTransform';
import { springEasing } from '../theme/themeTransition';
import { pauseBackground } from '../theme/background';
import { graphicsWarm } from '../theme/pageWarmup';
import { layout, motion, radius, spacing, spatialSpring, stateOpacity } from '../theme/tokens';
import { floatingBarBottomSpace, floatingBarSideSpace, indicatorShift, indicatorWidth, isHorizontalDrag, isIPhone, pillGeometry, slotAt, slotWithHysteresis } from './navIndicator';
import { glassOf, glassSurface, panelColor } from '../theme/theme';
import { observeTextSize } from '../theme/textSize';
import { useReducedMotion, useSizeClass } from '../theme/useSizeClass';
import { batchKeyboardReports, observeViewportShrink, revealFocusedField, observeVirtualKeyboard, type KeyboardState } from '../theme/viewport';
import { readDrawerFolded, writeDrawerFolded } from '../services/drawerState';
import { useHaptics } from './Haptics';
import { Disclosure } from './Disclosure';
import { usePresence } from './Overlay';
import { SnackbarProvider } from './SnackbarHost';
import { FastScrollbar } from './FastScrollbar';
import { scrollToRendered } from './scrollToRendered';
import { StateLayerPressable } from './StateLayerPressable';
import { iconShapes, SvgIcon } from './SvgIcon';
import { Orbs } from './Orbs';
import { tourMark } from './tourMark';
import { SnowPile } from './SnowPile';
import { sideWidth } from './sidePanel';
import { currentAndroidWindowHeight, subscribeTopInset } from '../services/androidApp';

export type Destination<T extends string = string> = { value: T; label: string; icon: string };

// A destination that goes away (the "Liste" toggle, 28 November, on request) does not vanish: it stays in the navigation for the length of its
// exit and shrinks away (`NavPresence`), and one that comes back or is new grows in. What is there at the start simply is there.
type NavEntry<T extends string> = { item: Destination<T>; present: boolean; visible: number; enter: boolean };
function useNavEntries<T extends string>(destinations: readonly Destination<T>[] | undefined): NavEntry<T>[] {
  const list = destinations ?? [];
  const key = list.map((item) => item.value).join('|');
  // Derived in the render (not in an effect): the entry that goes must never be missing from a single render, or it would unmount
  // and lose its exit.
  const [seen, setSeen] = useState<{ key: string; list: readonly Destination<T>[]; leaving: { item: Destination<T>; at: number }[] }>({ key, list, leaving: [] });
  let leaving = seen.leaving;
  if (seen.key !== key) {
    const gone = seen.list.map((item, at) => ({ item, at })).filter(({ item }) => !list.some((now) => now.value === item.value));
    leaving = [...seen.leaving.filter(({ item }) => !list.some((now) => now.value === item.value)), ...gone.filter(({ item }) => !seen.leaving.some((entry) => entry.item.value === item.value))];
    setSeen({ key, list, leaving });
  }
  useEffect(() => {
    if (leaving.length === 0) return undefined;
    const timer = setTimeout(() => setSeen((old) => ({ ...old, leaving: [] })), motion.medium + 80);
    return () => clearTimeout(timer);
  }, [leaving.length, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const started = useRef(false);
  useEffect(() => { started.current = true; }, []);
  const entries: NavEntry<T>[] = list.map((item) => ({ item, present: true, visible: 0, enter: started.current }));
  for (const { item, at } of leaving) if (!list.some((now) => now.value === item.value)) entries.splice(Math.min(at, entries.length), 0, { item, present: false, visible: 0, enter: false });
  let count = 0;
  return entries.map((entry) => ({ ...entry, visible: entry.present ? count++ : -1 }));
}

// One entry of the navigation that appears and disappears: the pill (a row) grows its share and fades, the rail and the drawer (a
// column) their height (`Disclosure grow`). Left out of the tab order and inert while it goes.
function NavPresence({ present, enter, row, children }: { present: boolean; enter: boolean; row?: boolean; children: ReactNode }) {
  const animate = !useReducedMotion();
  const presence = usePresence(present, motion.fade, animate);
  if (!row) return <Disclosure grow open={present} appear={enter}>{children}</Disclosure>;
  if (!presence.mounted) return null;
  const on = presence.shown || (!enter && present);
  return (
    <View {...{ inert: present ? undefined : true }} aria-hidden={present ? undefined : true}
      style={[{ flexGrow: on ? 1 : 0, flexShrink: 1, flexBasis: 0, minWidth: 0, flexDirection: 'row', opacity: on ? 1 : 0 }, animate && transitions([['flex-grow', motion.medium, motion.enter], ['opacity', motion.fade]])]}>
      {children}
    </View>
  );
}

type Props<T extends string> = {
  destinations?: readonly Destination<T>[];
  selected?: T;
  onSelect?: (value: T) => void;
  // Right side of the top app bar (sync chip, theme toggle, account).
  actions?: ReactNode;
  // Primary action (new expense): extended FAB on compact, FAB in the rail, under the destinations in the drawer.
  // Hidden on compact while its own screen is open. It is not part of `destinations`.
  // `extra`: a second way in, joined to it in the drawer only (the AI chat).
  fab?: Fab<T>;
  // Desktop drawer: offer the button that folds it (default). Off, the drawer is always open, whatever was saved.
  drawerToggle?: boolean;
  // Makes the brand a button: Info inside the app (31 December, on request), back to the start before the access.
  brand?: { label: string; onPress: () => void };
  // A panel beside the page, on wide windows (Nuova spesa). Closed it stays mounted: the form keeps what was written.
  side?: { open: boolean; title: string; closeLabel: string; onClose: () => void; content: ReactNode };
  children: ReactNode;
};

// Fixed for the session: only the iPhone lowers the floating bar into its home-indicator area.
const iPhone = typeof navigator !== 'undefined' && isIPhone(navigator.userAgent);
const barSide = floatingBarSideSpace(iPhone, spacing.md, spacing.xs);
// The shared page scroller back to its top. `selected` already does it between pages; a page that swaps its own content in place
// (the guide opened from Info, from the mode choice or the sign-in) uses `useScrollToTopOn` so the new view opens at its top
// (28 November, on report: the guide opened where Info had been scrolled, mid-text).
const ScrollTopContext = createContext<() => void>(() => undefined);
export function useScrollToTopOn(key: unknown) {
  const toTop = useContext(ScrollTopContext);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    toTop();
  }, [key, toTop]);
}

// A view that needs the whole phone screen (Campo minato, 24 December, on request) puts the floating navigation away while it is
// mounted; the page gets its room back. The rail and the drawer of larger windows stay.
const HideNavigationContext = createContext<(hidden: boolean) => void>(() => undefined);
export function useHiddenNavigation() {
  const setHidden = useContext(HideNavigationContext);
  useLayoutEffect(() => { setHidden(true); return () => setHidden(false); }, [setHidden]);
}

function useVirtualKeyboard() {
  const [state, setState] = useState<KeyboardState>({ open: false, confirmed: false, short: false });
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    // Commit in the same frame as the viewport change. The keyboard resizes the viewport in the browser's resize step
    // and the page's new height is painted in that frame (GlobalStyle sets --nummo-viewport-height from the same
    // event), but React renders an update from a native `resize` listener in a later task, one frame late: the shrunken
    // page would still reserve the hidden bar's room for a frame (content jumping twice), and on closing it would show
    // an empty strip before the bar returns. The reports are gathered in a microtask (still before the paint) into one
    // synchronous render, which also runs the shell's layout effect (focused field scrolled into view). Only DOM events
    // and timers call back here, never a render.
    const reports = batchKeyboardReports((value) => flushSync(() => setState((previous) =>
      (previous.open === value.open && previous.confirmed === value.confirmed && previous.short === value.short ? previous : value))));
    const stop = observeVirtualKeyboard(window, reports.open, reports.confirmed);
    return () => { reports.cancel(); stop(); };
  }, []);
  return state;
}

// Room left between the focused field and the virtual keyboard when the field is brought into view.
const keyboardFieldMargin = spacing.xl;

// Entrance of a page visited for the first time: a gap between frames longer than `pauseMs` is the pause it waits for.
const pauseMs = 40, firstVisitMs = 100;

// Adaptive Material 3 shell: top app bar + navigation bar (compact), rail (medium) or
// standing drawer (expanded). The content scrolls inside the shell, nothing is position: fixed.
export function AppShell<T extends string>({ destinations, selected, onSelect, actions, fab, brand, drawerToggle = true, side, children }: Props<T>) {
  const theme = useTheme();
  const { colors } = theme;
  const size = useSizeClass();
  const reduceMotion = useReducedMotion();
  const { open: keyboard, confirmed: keyboardConfirmed, short: barAway } = useVirtualKeyboard();
  // Once the keyboard changes the layout, bring the focused field back into view. The confirmation is committed with
  // flushSync inside the viewport's resize event (see useVirtualKeyboard), so the layout is final here: scrolling now
  // lands in the same frame as the new height (a frame later the field would show cut by the keyboard for a frame).
  // The confirmation comes at the first step past the threshold, but iOS shrinks its visual viewport in steps during the
  // keyboard animation: while the keyboard is open every further shrinking brings the field back into view too
  // (observeViewportShrink; DOM only, no render per step). `nearest` honours the scroll padding reserved by sticky bars.
  // A margin under the field, only for this scroll: without it the field ended flush on the keyboard (360×640 with a
  // 300 px keyboard) and what is right under it (the counter of "Descrizione") stayed covered.
  useLayoutEffect(() => {
    if (!keyboardConfirmed || typeof document === 'undefined') return undefined;
    const reveal = () => revealFocusedField(document, keyboardFieldMargin);
    reveal();
    const stop = observeViewportShrink(window, reveal);
    document.addEventListener('focusin', reveal);
    return () => { stop(); document.removeEventListener('focusin', reveal); };
  }, [keyboardConfirmed]);
  const page = useRef<ComponentRef<typeof View>>(null);
  const previousSection = useRef(selected);
  const visited = useRef(new Set([selected]));
  // Animate the existing DOM container: no per-frame React/JS updates or remount of drafts.
  useLayoutEffect(() => {
    const changed = previousSection.current !== selected;
    previousSection.current = selected;
    const first = !visited.current.has(selected);
    visited.current.add(selected);
    // Every page opens at its top, however it was reached (navigation, a page of the account menu, "Fatto", Back): the
    // page scroller is shared, and it was reset only by a tap on the navigation, so a page opened from the account menu or with
    // "Fatto" started where the previous one had been scrolled (user's report, 26 November). Before the paint, in the same commit.
    if (changed) scroller.current?.scrollTo({ y: 0, animated: false });
    const node = page.current as unknown as HTMLElement | null;
    if (!changed || reduceMotion || theme.animation.scale === 0 || !node?.animate) return;
    // Every page enters fully: first the account menu's pages (Impostazioni, Notifiche, Categorie…, user's request, 23
    // November), then also the destinations and Nuova spesa (user's request, 24 November): from slightly smaller and lower on
    // the screens' spring. The old page is already gone, so the new one starts well visible and is solid at once: from 0 over
    // 300 ms the screen went nearly empty at every change, and blinked with quick taps (25 December, on request).
    const spring = springEasing(detailSpring);
    const easing = typeof CSS !== 'undefined' && CSS.supports?.('animation-timing-function', 'linear(0, 1)') ? spring.easing : `cubic-bezier(${motion.enter.join(',')})`;
    // The animated background holds still until the page is in place (theme/background.ts, pauseBackground).
    const resume = pauseBackground();
    const moves = [
      node.animate([{ transform: `translateY(${spacing.xl}px) scale(0.97)` }, { transform: 'translateY(0) scale(1)' }], { duration: spring.duration, easing, fill: 'both' }),
      node.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: motion.short, easing: 'linear', fill: 'both' }),
    ];
    // First visit on a phone: the graphics stop for up to 150 ms a few frames after the page appears (shaders compiled on the spot), and the
    // page jumped to where the animation had got meanwhile (29 December, user's video; docs/avvio-prestazioni.md, "Cambio pagina").
    // It starts when that pause is over, or after `firstVisitMs` without one. Only for a tap that comes before the shaders are ready
    // (theme/pageWarmup.ts): afterwards there is no such pause.
    let frame = 0;
    if (size === 'compact' && first && !graphicsWarm()) {
      moves.forEach((animation) => animation.pause());
      const start = performance.now();
      let last = start;
      const wait = () => {
        const now = performance.now();
        if (now - last > pauseMs || now - start > firstVisitMs) { moves.forEach((animation) => animation.play()); return; }
        last = now;
        frame = requestAnimationFrame(wait);
      };
      frame = requestAnimationFrame(() => { last = performance.now(); frame = requestAnimationFrame(wait); });
    }
    void Promise.all(moves.map((animation) => animation.finished)).then(() => moves.forEach((animation) => animation.cancel()), () => undefined)
      .finally(resume);
    return () => { cancelAnimationFrame(frame); moves.forEach((animation) => animation.cancel()); resume(); };
  }, [selected, reduceMotion, theme.animation.scale]);
  const insets = useInsets();
  const scroller = useRef<ScrollViewInstance>(null);
  // The page goes back to its top when `selected` changes (layout effect above), whoever changed it; a tap on the destination
  // already shown takes it back to its top too, as before.
  const select = useCallback((value: T) => {
    if (value === previousSection.current) {
      const node: unknown = scroller.current?.getScrollableNode();
      if (node instanceof HTMLElement) scrollToRendered(node, 'start');
    }
    onSelect?.(value);
  }, [onSelect]);
  const scrollToTop = useCallback(() => scroller.current?.scrollTo({ y: 0, animated: false }), []);
  const navEntries = useNavEntries(destinations);
  const hasNav = Boolean(destinations?.length);
  // Desktop: the drawer folds to icons only (user's request, 27 November), giving the panel the room. Remembered in this browser (services/drawerState.ts).
  const [drawerFolded, setDrawerFolded] = useState(readDrawerFolded);
  const toggleDrawer = useCallback(() => setDrawerFolded((value) => { writeDrawerFolded(!value); return !value; }), []);
  // Hide on touch, but keep its space until the viewport confirms the keyboard. Removing it on pointerdown would
  // clamp scrollTop near the bottom, shifting another control under the finger before pointerup/click.
  const navMounted = hasNav && size === 'compact';
  const [navAway, setNavAway] = useState(false);
  const bottomBar = navMounted && !keyboard && !navAway;
  const nativeIme = useSyncExternalStore(subscribeTopInset, currentAndroidWindowHeight, () => 0) > 0;
  // Compact: floating toolbar (destinations pill + round primary action) in the layout flow, above the bottom inset.
  const barBottom = floatingBarBottomSpace(insets.bottom, spacing.md, iPhone);
  const barHeight = layout.floatingBar + spacing.md + barBottom;
  const nativeBarBottom = `calc(${spacing.md}px + var(--nummo-navigation-inset, 0px))` as unknown as number;
  // Phones: the top bar and the navigation float over the page, which scrolls under them; the page keeps their room as padding.
  // Opaque everywhere: the blurred glass of the Android app (26 November, on request) is gone (20 December): with the animated
  // background behind it, the blur was recomputed at every frame and took most of a 120 Hz frame on a Pixel 8
  // (docs/avvio-prestazioni.md, "Cambio pagina"). The navigation keeps its room while it is visible and, as before, while the
  // keyboard is not yet confirmed (the target under the finger must not move between press and release).
  const overlayBars = size === 'compact';
  const navRoom = navMounted && !navAway && (bottomBar || (keyboard && !keyboardConfirmed));
  const animatedNavRoom = nativeIme && navMounted && !navAway
    ? `max(0px, ${layout.floatingBar + 2 * spacing.md}px + var(--nummo-navigation-inset, 0px) - var(--nummo-ime-offset, 0) * 1px)` : null;
  // On a phone on its side the keyboard leaves a strip: the top bar gives its room to the field until the keyboard closes.
  const topRoom = (barAway ? 0 : layout.topBarHeight) + insets.top;
  const padding = size === 'compact' ? spacing.md : size === 'medium' ? spacing.xl : spacing.xxl;
  const compact = size === 'compact';
  const expanded = size === 'expanded';
  const showPanel = expanded && hasNav; // no panel on the sign-in and guide screens
  // Inside the panel, `background` is the panel colour so outlined-field label notches and sticky bars blend in.
  // On phones and tablets there is no lighter panel (desktop only): the page sits on the plain background.
  const panelBg = !showPanel ? colors.background : panelColor(colors);
  const glass = glassOf(colors);
  const panelTheme = useMemo(() => ({ ...theme, colors: { ...colors, background: panelBg } }), [theme, colors, panelBg]);
  // 16 around the panel on the right and below (32 until 24 November: a larger panel, user's request).
  // The desktop panel is opaque (28 November, on request): the background animation never shows behind the text.
  const panel = !showPanel ? { borderRadius: 0 } : { borderRadius: radius.dialog, borderWidth: 1, borderColor: glass.glassBorder };
  // The margins are on a box around it, where the snow can lie on its top edge: the panel clips its own content.
  const panelBox = showPanel && { marginTop: spacing.md, marginRight: spacing.lg, marginBottom: spacing.lg };
  // The scroller fills the rounded panel, which clips it: content scrolls out of view at the panel's own edge, never at
  // a line inside it. The scrollbar would run straight through the corners (browsers do not bend it to the radius):
  // `data-panel-scroll` lets GlobalStyle stop its track a corner radius short of both ends.
  // A row cut by the bottom edge stays as it is, plain and usable: the fade that hinted at more below (21 November)
  // was removed on 26 November, on request, on every size.
  // `pageScroll` names the page scroller: for WindowedList, also while its overflow is locked below, and for scripts/check-keyboard.mjs.
  // Fields and focus brought into view (keyboard, Tab) stop below the floating top bar and above the floating navigation.
  useLayoutEffect(() => {
    const node = (scroller.current as unknown as { getScrollableNode?: () => HTMLElement } | null)?.getScrollableNode?.();
    if (!node?.style) return;
    node.style.scrollPaddingTop = overlayBars ? `${topRoom}px` : '';
    node.style.scrollPaddingBottom = animatedNavRoom ?? (overlayBars && navRoom ? `${barHeight}px` : '');
  }, [overlayBars, topRoom, navRoom, barHeight, animatedNavRoom]);
  // The scrollbar only when the page really needs it (28 November, on request): the page's own bottom padding does not count. A page that
  // fits but for that padding (Nuova spesa on a window a few pixels short) showed a nearly full thumb for nothing; it appears as soon as the
  // content is taller (Ricorrente opened). Desktop panel only: the phone shows no scrollbar.
  useLayoutEffect(() => {
    const node = (scroller.current as unknown as { getScrollableNode?: () => HTMLElement } | null)?.getScrollableNode?.();
    const content = node?.firstElementChild as HTMLElement | null | undefined;
    if (!node || !content || !showPanel || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => {
      const bottom = parseFloat(getComputedStyle(content).paddingBottom) || 0;
      node.style.overflowY = content.getBoundingClientRect().height - bottom <= node.clientHeight + 0.5 ? 'hidden' : '';
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    observer.observe(content);
    return () => { observer.disconnect(); node.style.overflowY = ''; };
  }, [showPanel]);
  const scrollMarks = hasNav ? { dataSet: showPanel ? { panelScroll: 'true', pageScroll: 'true' } : { pageScroll: 'true' } } : { dataSet: { pageScroll: 'true' } };

  return (
    <View {...{ dataSet: { appShell: 'true' } }} style={[styles.root, { backgroundColor: colors.background, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <Orbs page stableViewport color={glass.orb} />
      <SnackbarProvider bottomOffset={bottomBar ? barHeight : insets.bottom + spacing.lg}>
      {/* `appChrome`: faded out on phones while a whole screen is open (ScreenLayer, holdChrome). On phones a blurred glass bar
          over the page; elsewhere in the flow, on the background. */}
      <View role="banner" {...{ dataSet: { appChrome: 'true' } }}
        style={[styles.topBar, overlayBars ? [styles.overlayTop, { backgroundColor: colors.background, left: insets.left, right: insets.right }] : null,
          { paddingTop: insets.top, paddingHorizontal: padding, height: topRoom }, barAway && styles.barAway]}
        {...(barAway ? { inert: true } : null)}>
        {brand ? (
          <StateLayerPressable layerColor="transparent" accessibilityRole="button" accessibilityLabel={`Nummo, ${brand.label}`}
            onPress={brand.onPress} style={[styles.brand, styles.noRing]}>
            <Logo size={32} color={colors.primary} />
            <Text variant="titleLarge" style={[styles.brandName, { color: colors.primary }]}>Nummo</Text>
          </StateLayerPressable>
        ) : (
          <View style={styles.brand}>
            <Logo size={32} color={colors.primary} />
            <Text variant="titleLarge" style={[styles.brandName, { color: colors.primary }]}>Nummo</Text>
          </View>
        )}
        <View style={styles.actions}>{actions}</View>
      </View>
        <View style={styles.body}>
          {hasNav && size === 'medium' && <Rail destinations={destinations!} entries={navEntries} selected={selected} onSelect={select} fab={fab} />}
          {hasNav && size === 'expanded' && <Drawer destinations={destinations!} entries={navEntries} selected={selected} onSelect={select} fab={fab} fabOpen={side?.open} folded={drawerToggle && drawerFolded} onToggle={drawerToggle ? toggleDrawer : undefined} />}
          {/* `appPanel`: the area a page-level layer covers from medium up (the expense detail, ExpenseDetail.tsx). */}
          <View style={[styles.scroll, panelBox]}>
          <View {...{ dataSet: { appPanel: 'true' } }} style={[styles.scroll, panel, styles.panelClip, { backgroundColor: showPanel ? panelBg : 'transparent' }]}>
          <ScrollView ref={scroller} style={styles.scroll} {...scrollMarks} keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ flexGrow: 1, padding, paddingTop: padding + (overlayBars ? topRoom : 0),
              paddingBottom: animatedNavRoom ? `calc(${padding}px + ${animatedNavRoom})` as unknown as number
                : nativeIme ? bottomInsetSpace(insets.bottom, padding)
                  : padding + (overlayBars ? (navRoom ? barHeight : insets.bottom) : bottomBar ? 0 : insets.bottom) }}>
            <ThemeProvider theme={panelTheme}>
              <ScrollTopContext.Provider value={scrollToTop}><HideNavigationContext.Provider value={setNavAway}>
              <View ref={page} role="main" style={[styles.content, size === 'compact' && { gap: spacing.lg }, compact && fab && selected === fab.target && { justifyContent: 'center' }]}>{children}</View>
              </HideNavigationContext.Provider></ScrollTopContext.Provider>
            </ThemeProvider>
          </ScrollView>
          {/* On every page but Nuova spesa (24 December, on request), between the top bar and the navigation: the scroll padding above gives it their room. */}
          {!navAway && !keyboard && !(fab && selected === fab.target) && <ThemeProvider theme={panelTheme}>
            <FastScrollbar scroller={scroller} bottomInset={bottomBar ? 0 : insets.bottom} />
          </ThemeProvider>}
          </View>
          {showPanel && <SnowPile panel radius={radius.dialog} />}
          </View>
          {showPanel && side && <ThemeProvider theme={panelTheme}><SidePanel {...side} /></ThemeProvider>}
        </View>
        {navMounted && <NavigationBar destinations={destinations!} entries={navEntries} selected={selected} onSelect={select} bottomSpace={nativeIme ? nativeBarBottom : barBottom} fab={fab} hidden={keyboard} away={navAway} reserveSpace={keyboard && !keyboardConfirmed} nativeIme={nativeIme} />}
      </SnackbarProvider>
    </View>
  );
}

// Beside the page and as tall, not over it: both stay in use. Closed it waits past the right edge of the window, taking no room. Its
// margins move, so that it slides in and out while the page narrows and widens with it, as one piece (31 December, on request: the page
// used to jump to its new width, and the panel to vanish). A press halfway turns it back from where it is.
const sideMotion = { transitionProperty: 'margin-left, margin-right, visibility', transitionDuration: '480ms', transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)' } as object;
function SidePanel({ open, title, closeLabel, onClose, content }: NonNullable<Props<string>['side']>) {
  const { colors } = useTheme();
  return (
    <View role="region" aria-label={title} {...{ dataSet: { sidePanel: 'true' } }} {...(open ? null : { inert: true })}
      style={[styles.side, { backgroundColor: colors.background, borderColor: glassOf(colors).glassBorder }, !open && styles.sideAway, sideMotion]}>
      <View style={styles.sideTop}>
        <Text variant="headlineSmall" accessibilityRole="header" aria-level={2} style={styles.sideTitle}>{title}</Text>
        <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onClose} style={styles.sideClose}>
          <SvgIcon shape={iconShapes.close} size={24} color={colors.onSurfaceVariant} />
        </StateLayerPressable>
      </View>
      <ScrollView style={styles.scroll} {...{ dataSet: { panelScroll: 'true' } }} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sideContent}>{content}</ScrollView>
    </View>
  );
}

// Hover/pressed layer drawn on the coloured pill itself, so the highlight is exactly the pill's size.
function HoverLayer({ state, color }: { state: { pressed: boolean; hovered?: boolean }; color: string }) {
  const opacity = state.pressed ? stateOpacity.pressed : state.hovered ? stateOpacity.hover : 0;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity }, layerTransition]} />;
}

type Fab<T extends string> = { label: string; icon: string; target: T; extra?: { label: string; icon: string; onPress: () => void } };
// The destination just pressed is marked at once, while its page is still being drawn. The state lives here and not in the shell: only the
// navigation renders for it. React drops it when the page is in place, or if the page did not change (a screen that cannot close).
function useMarked<T extends string>(selected: T | undefined, onSelect: (value: T) => void): [T | undefined, (value: T) => void] {
  const [marked, mark] = useOptimistic(selected);
  // `onSelect` stays outside: it also closes the open screens, which cannot wait. Transitions of one event share a lane, so the mark
  // lasts exactly until the page change commits.
  const press = useCallback((value: T) => { startTransition(() => mark(value)); onSelect(value); }, [mark, onSelect]);
  return [marked, press];
}
// Styles that follow `Animated` values, written on the node at each frame. `Animated.View` on the web draws every frame with a synchronous
// React render, and the page being opened, a transition, waited until the navigation had stopped moving (docs/avvio-prestazioni.md,
// "Cambio pagina"). `values` and `draw` are read once; the styles written here must not appear in the element's `style`.
function useFrameStyle(values: readonly Animated.Value[], initial: readonly number[], draw: (style: CSSStyleDeclaration, now: readonly number[]) => void) {
  const fixed = useRef({ values, draw }).current;
  const now = useRef([...initial]).current;
  const node = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const ids = fixed.values.map((value, at) => value.addListener((next) => {
      now[at] = next.value;
      if (node.current) fixed.draw(node.current.style, now);
    }));
    return () => fixed.values.forEach((value, at) => value.removeListener(ids[at]!));
  }, [fixed, now]);
  return useCallback((next: ComponentRef<typeof View> | null) => {
    node.current = next as unknown as HTMLElement | null;
    if (node.current) fixed.draw(node.current.style, now);
  }, [fixed, now]);
}
type NavProps<T extends string> = { destinations: readonly Destination<T>[]; entries: NavEntry<T>[]; selected?: T; onSelect: (value: T) => void; fab?: Fab<T> };

function NavigationBar<T extends string>({ destinations, entries, selected: shownPage, onSelect: openPage, bottomSpace, fab, hidden, away, reserveSpace, nativeIme }: NavProps<T> & { bottomSpace: number; hidden: boolean; away: boolean; reserveSpace: boolean; nativeIme: boolean }) {
  const { t } = useI18n();
  const [selected, onSelect] = useMarked(shownPage, openPage);
  const { colors, fonts } = useTheme();
  const glass = glassOf(colors);
  const reduceMotion = useReducedMotion();
  // Phone only (this bar), in the Android app: a short vibration on every press of a destination or of the round action, and
  // the same one while a finger dragged along the pill enters another destination (see useSlidingIndicator). "Vibrazione" in Settings.
  const haptic = useHaptics();
  // The round action enters/leaves with width, opacity and scale; the pill is flex: 1, so it widens/narrows with it.
  // The action stays mounted until its exit animation has finished (an interrupted one must not unmount it).
  const visible = Boolean(fab) && selected !== fab?.target;
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const actionSlot = useFrameStyle([progress], [visible ? 1 : 0], drawAction);
  useEffect(() => {
    if (visible) setMounted(true);
    Animated.timing(progress, {
      toValue: visible ? 1 : 0, duration: reduceMotion ? 0 : motion.medium, easing: Easing.bezier(...motion.easing), useNativeDriver: false,
    }).start(({ finished }) => { if (finished && !visible) setMounted(false); });
  }, [visible, progress, reduceMotion]);
  const action = fab;
  const [barWidth, setBarWidth] = useState(0);
  // Size for the narrowest pill (with the primary action), even on New expense. This keeps typography stable throughout
  // the action's width animation. onLayout includes the shell's safe-area constraints, unlike window dimensions.
  const labelSlot = pillGeometry(barWidth - barSide * 2 - (fab ? layout.floatingBar + spacing.xs : 0), destinations.length, pillPadding, pillGap)?.slot ?? 0;
  const [labelWidth, setLabelWidth] = useState<number | null>(null);
  const labels = JSON.stringify(destinations.map(({ label }) => label));
  const { fontFamily, fontSize, letterSpacing } = fonts.labelMedium;
  const smallSize = fonts.labelSmall.fontSize;
  const [smallWidth, setSmallWidth] = useState(0);
  useLayoutEffect(() => {
    // Measure with the browser's font metrics, including the selected system fallback and the active (bold) weight.
    const probe = document.createElement('span');
    // Pinned to the top left corner: left at the end of <body> it would make the page 15 px taller than the window, so the
    // document could scroll and sheets and dialogs would leave a strip uncovered at the bottom.
    Object.assign(probe.style, { position: 'absolute', top: '0', left: '0', pointerEvents: 'none', visibility: 'hidden', whiteSpace: 'nowrap', fontFamily,
      fontSize: `${fontSize}px`, fontWeight: '700', letterSpacing: `${letterSpacing}px` });
    probe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(probe);
    const measure = () => {
      const widest = (size: number, spacingPx: number) => {
        Object.assign(probe.style, { fontSize: `${size}px`, letterSpacing: `${spacingPx}px` });
        return Math.max(0, ...(JSON.parse(labels) as string[]).map((label) => { probe.textContent = label; return probe.getBoundingClientRect().width; }));
      };
      setLabelWidth(widest(fontSize, letterSpacing));
      setSmallWidth(widest(smallSize, 0));
    };
    measure();
    document.fonts.addEventListener('loadingdone', measure);
    const stopTextSize = observeTextSize(measure);
    return () => { stopTextSize(); document.fonts.removeEventListener('loadingdone', measure); probe.remove(); };
  }, [labels, fontFamily, fontSize, letterSpacing, smallSize]);
  const tight = labelWidth === null || labelWidth + spacing.xs > labelSlot;
  // With a large system text not even the small label fits: all of them shrink together to the slot instead of being cut.
  const shrunk = labelSlot > 0 && smallWidth > labelSlot - 2 ? smallSize * (labelSlot - 2) / smallWidth : undefined;
  const index = destinations.findIndex((item) => item.value === selected);
  const { pill, indicator, focus, suppressPressed } = useSlidingIndicator(destinations, index, onSelect, reduceMotion, haptic);
  const shownIndex = focus ?? index;
  return (
    // A screen opening and the IME may fade at the same time. Separate elements let their opacities compose.
    <View pointerEvents="box-none" {...{ dataSet: { appChrome: 'true' } }} style={styles.floatingChrome}>
      <View pointerEvents="box-none" style={[awayTransition, away && styles.away]}>
      <View aria-hidden={hidden || away} {...{ inert: hidden || away ? true : undefined, dataSet: { imeNavigation: nativeIme ? 'true' : undefined } }} pointerEvents={hidden || away ? 'none' : 'auto'}
        onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
        style={[styles.floating, { paddingBottom: bottomSpace, paddingHorizontal: barSide }, !nativeIme && hidden && (reserveSpace ? { opacity: 0 } : styles.hidden)]}>
        {/* Opaque pill over the page, which scrolls under it (26 November, on request, after Morphe; without blur since 20 December). */}
        <View ref={pill} role="navigation" aria-label={t("Sezioni")}
          style={[styles.pill, { backgroundColor: glass.glassSolid }]}>
          {/* Hairline outline drawn as an overlay, so the border does not change the geometry the indicator is measured on. */}
          <View pointerEvents="none" style={[styles.pillOutline, { borderColor: glass.glassBorder }]} />
          {/* One active indicator for the whole pill: it slides between destinations (and follows a finger dragged along
              the pill) instead of each item switching its own fill. */}
          <View ref={indicator} pointerEvents="none" style={[styles.indicator, { width: indicatorWidth(destinations.length, pillPadding) as unknown as number }, { backgroundColor: colors.primaryContainer, borderColor: colors.primary }]} />
          {entries.map(({ item, present, enter, visible: i }) => {
            const active = present && i === shownIndex;
            const color = active ? colors.onPrimaryContainer : colors.onSurfaceVariant;
            return (
              <NavPresence key={item.value} present={present} enter={enter} row>
              <StateLayerPressable {...tourMark(item.value)} layerColor={focus === null ? color : 'transparent'} radius={radius.pill} accessibilityRole="button"
                suppressPressed={suppressPressed}
                aria-current={item.value === selected ? 'page' : undefined} accessibilityLabel={item.label} onPress={() => { haptic(); onSelect(item.value); }}
                style={styles.pillItem}>
                <SvgIcon shape={item.icon} size={24} color={color} />
                <Text variant={tight ? 'labelSmall' : 'labelMedium'} numberOfLines={1} style={{ maxWidth: '100%', textAlign: 'center', color, fontWeight: active ? '700' : '500', ...(tight ? { letterSpacing: 0, ...(shrunk ? { fontSize: shrunk } : null) } : null) }}>{item.label}</Text>
              </StateLayerPressable>
              </NavPresence>
            );
          })}
        </View>
        {mounted && action && (
          // `inert`, not aria-hidden: the button usually still has focus when it hides (it was just pressed to open "Nuova"),
          // and aria-hidden on a focused element is blocked by the browser. inert also drops the focus and the a11y node.
          <View ref={actionSlot} pointerEvents={visible ? 'auto' : 'none'} {...{ inert: visible ? undefined : true }} style={styles.actionSlot}>
            <StateLayerPressable {...tourMark(action.target)} layerColor={colors.onPrimary} radius={radius.pill} accessibilityRole="button" accessibilityLabel={action.label}
              tabIndex={visible ? 0 : -1}
              onPress={() => { haptic(); onSelect(action.target); }} style={[styles.roundAction, { backgroundColor: colors.primary }]}>
              <SvgIcon shape={action.icon} size={28} color={colors.onPrimary} />
            </StateLayerPressable>
          </View>
        )}
      </View>
      </View>
    </View>
  );
}

const awayTransition = transitions([['transform', motion.long], ['opacity', motion.medium]]);
const pillPadding = spacing.xs;
const pillGap = 0;
const drawIndicator = (style: CSSStyleDeclaration, [position = 0, shown = 0, lift = 0]: readonly number[]) => {
  style.opacity = String(shown);
  style.transform = `translateX(${indicatorShift(position)}) scale(${1 + lift * 0.06}, ${1 + lift * 0.1})`;
};
const drawAction = (style: CSSStyleDeclaration, [progress = 0]: readonly number[]) => {
  style.width = `${progress * layout.floatingBar}px`;
  style.marginLeft = `${progress * spacing.xs}px`;
  style.opacity = String(progress);
  style.transform = `scale(${0.6 + progress * 0.4})`;
};

// Sliding active indicator of the compact pill, with drag-to-switch: press anywhere on the pill and slide horizontally,
// the indicator follows the finger (slightly lifted), the destination under it is highlighted, and releasing opens it.
// Taps, keyboard and screen readers keep using the item buttons; the drag is only a shortcut. Moves use the M3 Expressive
// spatial spring; with reduced motion the indicator jumps. Web only: native pointer events on the pill's DOM node.
function useSlidingIndicator<T extends string>(destinations: readonly Destination<T>[], index: number, onSelect: (value: T) => void, reduceMotion: boolean,
  haptic: () => void) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [focus, setFocus] = useState<number | null>(null);
  // Keep a completed/cancelled drag suppressed until the next press: restoring the colour at pointerup can otherwise
  // reveal the origin's still-pressed layer for a frame, followed by its 100 ms fade. Hover feedback stays independent.
  const [suppressPressed, setSuppressPressed] = useState(false);
  const position = useRef(new Animated.Value(Math.max(index, 0))).current;
  const shown = useRef(new Animated.Value(index >= 0 ? 1 : 0)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const indicator = useFrameStyle([position, shown, lift], [Math.max(index, 0), index >= 0 ? 1 : 0, 0], drawIndicator);
  const dragging = useRef(false);
  const goal = useRef<number | null>(index >= 0 ? index : null);
  // Latest values for the native listeners, which are attached once.
  const latest = useRef({ destinations, index, onSelect, reduceMotion, haptic });
  latest.current = { destinations, index, onSelect, reduceMotion, haptic };

  const moveTo = useCallback((target: number) => {
    goal.current = target;
    position.stopAnimation();
    if (latest.current.reduceMotion) position.setValue(target);
    else Animated.spring(position, { toValue: target, ...spatialSpring, useNativeDriver: false }).start();
  }, [position]);
  const fade = useCallback((value: 0 | 1) => {
    Animated.timing(shown, { toValue: value, duration: latest.current.reduceMotion ? 0 : motion.short, easing: Easing.bezier(...motion.easing), useNativeDriver: false }).start();
  }, [shown]);
  const setLift = useCallback((value: 0 | 1) => {
    if (latest.current.reduceMotion) lift.setValue(value);
    else Animated.spring(lift, { toValue: value, ...spatialSpring, useNativeDriver: false }).start();
  }, [lift]);

  // Selection changed from outside (tap, primary action): slide there. Coming back from a screen without an active
  // destination (new expense) the indicator appears in place instead of travelling from the old one.
  const wasShown = useRef(index >= 0);
  useEffect(() => {
    if (dragging.current) return;
    if (index < 0) { goal.current = null; wasShown.current = false; fade(0); return; }
    if (!wasShown.current) { position.stopAnimation(); position.setValue(index); goal.current = index; }
    else if (goal.current !== index) moveTo(index);
    wasShown.current = true;
    fade(1);
  }, [index, moveTo, fade, position]);

  useEffect(() => {
    const node = ref.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;
    node.style.touchAction = 'none'; // the browser must not scroll or navigate back while the finger slides on the pill
    node.style.userSelect = 'none';
    let start: { id: number; x: number; y: number } | null = null;
    let active = false;
    let swallowClick = false;
    let slot: number | null = null; // destination under the finger during a drag: a vibration each time it changes
    const at = (clientX: number) => {
      const rect = node.getBoundingClientRect();
      return slotAt(clientX - rect.left, rect.width, latest.current.destinations.length, pillPadding, pillGap);
    };
    const down = (event: PointerEvent) => {
      swallowClick = false;
      if (event.button !== 0 || !event.isPrimary) return;
      setSuppressPressed(false);
      start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      if (!active) {
        if (!isHorizontalDrag(event.clientX - start.x, event.clientY - start.y)) return;
        active = true;
        dragging.current = true;
        setSuppressPressed(true);
        try { node.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
        position.stopAnimation();
        fade(1);
        setLift(1);
        slot = latest.current.index;
      }
      event.preventDefault();
      const value = at(event.clientX);
      position.setValue(value);
      const next = slotWithHysteresis(value, slot);
      if (next !== slot) { slot = next; latest.current.haptic(); }
      setFocus(next);
    };
    const end = (event: PointerEvent, commit: boolean) => {
      if (!start || event.pointerId !== start.id) return;
      start = null;
      if (!active) return;
      active = false;
      dragging.current = false;
      swallowClick = commit; // the click that follows a drag must not also press the button under the finger
      setFocus(null);
      setLift(0);
      const { destinations: items, index: current, onSelect: select } = latest.current;
      // The destination opened is the one highlighted (and vibrated) under the finger, dead band included.
      const target = commit ? slot ?? Math.round(at(event.clientX)) : current;
      if (target < 0) { fade(0); return; }
      moveTo(target);
      const item = items[target];
      if (commit && item && target !== current) { latest.current.haptic(); select(item.value); }
    };
    const up = (event: PointerEvent) => end(event, true);
    const cancel = (event: PointerEvent) => end(event, false);
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        // A keyboard activation is a new gesture, not the synthetic click left over from the drag.
        swallowClick = false;
        setSuppressPressed(false);
      }
    };
    const click = (event: MouseEvent) => {
      if (!swallowClick) return;
      swallowClick = false;
      event.stopPropagation();
      event.preventDefault();
    };
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', cancel);
    node.addEventListener('keydown', keydown);
    node.addEventListener('click', click, true);
    return () => {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
      node.removeEventListener('keydown', keydown);
      node.removeEventListener('click', click, true);
    };
  }, [position, moveTo, fade, setLift]);

  return {
    pill: ref,
    indicator,
    focus,
    suppressPressed,
  };
}

// Icon of Paper's FAB. Paper cross-fades and rotates the icon (200 ms, a JS animation that ignores reduced motion) whenever
// the `icon` prop changes identity: an inline function restarted it on every render of the shell (each page change).
function useIconSource(shape: string | undefined) {
  return useCallback(({ size, color }: { size: number; color: string }) => <SvgIcon shape={shape ?? ''} size={size} color={color} />, [shape]);
}

function Rail<T extends string>({ entries, selected: shownPage, onSelect: openPage, fab }: NavProps<T>) {
  const [selected, onSelect] = useMarked(shownPage, openPage);
  const { t } = useI18n();
  const { colors } = useTheme();
  const fabIcon = useIconSource(fab?.icon);
  return (
    <ScrollView role="navigation" aria-label={t("Sezioni")} style={styles.rail}
      contentContainerStyle={styles.railContent} keyboardShouldPersistTaps="handled">
      {fab && (
        <View {...tourMark(fab.target)} style={styles.railFabBox}>
          <FAB mode="flat" icon={fabIcon} accessibilityLabel={fab.label}
            onPress={() => onSelect(fab.target)} color={colors.onPrimaryContainer}
            style={[styles.railFab, { backgroundColor: colors.primaryContainer }]} />
        </View>
      )}
      {entries.map(({ item, present, enter }) => {
        const active = item.value === selected;
        return (
          <NavPresence key={item.value} present={present} enter={enter}>
          <StateLayerPressable {...tourMark(item.value)} layerColor="transparent" accessibilityRole="button"
            aria-current={active ? 'page' : undefined} accessibilityLabel={item.label} onPress={() => onSelect(item.value)} style={styles.railItem}>
            {(state) => <>
            <View style={[styles.railIndicator, active && { backgroundColor: colors.primaryContainer, borderColor: colors.primary }]}>
              <HoverLayer state={state} color={colors.onSurface} />
              <SvgIcon shape={item.icon} size={24} color={active ? colors.onPrimaryContainer : colors.onSurfaceVariant} />
            </View>
            <Text variant="labelMedium" numberOfLines={1} style={{ color: active ? colors.onSurface : colors.onSurfaceVariant, fontWeight: active ? '700' : '500' }}>{item.label}</Text>
            </>}
          </StateLayerPressable>
          </NavPresence>
        );
      })}
    </ScrollView>
  );
}

const drawerMotion = transitions([['width', motion.long]]);
const labelMotion = transitions([['opacity', motion.short]]);
const drawerChevronMotion = transitions([['transform', motion.long]]);
// Like `drawerMotion`, for the joined pair: side by side, one over the other in the folded drawer.
const pairMotion = transitions([...['width', 'height', 'top', 'left', 'border-radius'].map((property) => [property, motion.long] as const), ['background-color', motion.short]]);
const pairSize = 56, pairGap = spacing.xs;
const pairCorners = (topLeft: boolean, topRight: boolean, bottomRight: boolean, bottomLeft: boolean) => {
  const corner = (outer: boolean) => (outer ? pairSize / 2 : radius.groupInner);
  return { borderTopLeftRadius: corner(topLeft), borderTopRightRadius: corner(topRight), borderBottomRightRadius: corner(bottomRight), borderBottomLeftRadius: corner(bottomLeft) };
};

// Nuova spesa under the destinations, with the AI chat joined to it (1 January, on request, chosen among six drawings). At the top of the
// drawer, in the colour of the page selected, it read as one more page. While its panel is open the plus turns into the cross that closes it.
function DrawerAction<T extends string>({ fab, open, folded, onPress }: { fab: Fab<T>; open?: boolean; folded: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const { extra } = fab;
  const whole = layout.drawerWidth - spacing.md * 2;
  const ink = open ? colors.onSurface : colors.onSecondaryContainer;
  return (
    <View style={[pairMotion, { width: folded ? pairSize : whole, height: folded && extra ? pairSize * 2 + pairGap : pairSize }]}>
      <StateLayerPressable {...tourMark(fab.target)} layerColor={ink} accessibilityRole="button" accessibilityLabel={fab.label} aria-expanded={open} onPress={onPress}
        style={[styles.drawerAction, pairMotion, { left: 0, top: 0, width: folded ? pairSize : extra ? whole - pairSize - pairGap : whole, backgroundColor: open ? colors.elevation.level5 : colors.secondaryContainer },
          extra ? pairCorners(true, folded, false, !folded) : pairCorners(true, true, true, true)]}>
        <View style={[drawerChevronMotion, { transform: [{ rotate: open ? '45deg' : '0deg' }] }]}><SvgIcon shape={fab.icon} size={24} color={ink} /></View>
        <Text variant="labelLarge" numberOfLines={1} aria-hidden style={[styles.drawerLabel, labelMotion, { color: ink, opacity: folded ? 0 : 1 }]}>{fab.label}</Text>
      </StateLayerPressable>
      {extra && <StateLayerPressable layerColor={colors.onTertiaryContainer} accessibilityRole="button" accessibilityLabel={extra.label} aria-haspopup="dialog" onPress={extra.onPress}
        style={[styles.drawerAction, pairMotion, { left: folded ? 0 : whole - pairSize, top: folded ? pairSize + pairGap : 0, width: pairSize, paddingHorizontal: spacing.lg, backgroundColor: colors.tertiaryContainer }, pairCorners(false, !folded, true, folded)]}>
        <SvgIcon shape={extra.icon} size={24} color={colors.onTertiaryContainer} />
      </StateLayerPressable>}
    </View>
  );
}

function Drawer<T extends string>({ entries, selected: shownPage, onSelect: openPage, fab, fabOpen, folded, onToggle }: NavProps<T> & { fabOpen?: boolean; folded: boolean; onToggle?: () => void }) {
  const [selected, onSelect] = useMarked(shownPage, openPage);
  const { t } = useI18n();
  const { colors } = useTheme();
  const toggleLabel = folded ? t('Espandi il menu') : t('Comprimi il menu');
  return (
    <View role="navigation" aria-label={t("Sezioni")} style={[styles.drawer, folded && styles.drawerFolded, drawerMotion]}>
      {entries.map(({ item, present, enter }) => {
        const active = item.value === selected;
        const color = active ? colors.onPrimaryContainer : colors.onSurfaceVariant;
        return (
          <NavPresence key={item.value} present={present} enter={enter}>
          <StateLayerPressable {...tourMark(item.value)} layerColor={color} accessibilityRole="button" radius={radius.pill}
            aria-current={active ? 'page' : undefined} accessibilityLabel={item.label} onPress={() => onSelect(item.value)}
            style={[styles.drawerItem, { borderColor: active ? colors.primary : 'transparent' }, active && { backgroundColor: colors.primaryContainer }]}>
            <SvgIcon shape={item.icon} size={24} color={color} />
            <Text variant="titleSmall" numberOfLines={1} aria-hidden={folded} style={[styles.drawerLabel, labelMotion, { color, fontWeight: active ? '700' : '500', opacity: folded ? 0 : 1 }]}>{item.label}</Text>
          </StateLayerPressable>
          </NavPresence>
        );
      })}
      {fab && <DrawerAction fab={fab} open={fabOpen} folded={folded} onPress={() => onSelect(fab.target)} />}
      {/* At the foot, only its icon, in the same place open and folded (1 January, on request, chosen among six drawings): as a row with its name
          it read as one more page. */}
      {onToggle && <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" accessibilityLabel={toggleLabel} aria-expanded={!folded}
        radius={radius.pill} onPress={onToggle} style={[styles.drawerToggle, glassSurface(colors)]}>
        <SvgIcon shape={folded ? iconShapes.sidebar : iconShapes.sidebarOpen} size={24} color={colors.onSurface} />
        {/* Its name for the mouse. */}
        <div title={toggleLabel} style={{ position: 'absolute', inset: 0 }} />
      </StateLayerPressable>}
    </View>
  );
}

const styles = StyleSheet.create({
  // Clipped by GlobalStyle (`appShell`).
  root: { flex: 1, minWidth: 0, width: '100%' },
  overlayTop: { position: 'absolute', top: 0, zIndex: 2 },
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm,
  },
  // Only the status bar's room is left: the contents start under it and are clipped.
  barAway: { alignItems: 'flex-start', overflow: 'hidden' },
  // The logo shows no hover/pressed layer and no focus ring (clicking it must leave no highlight).
  noRing: { outlineStyle: 'none' } as object,
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexShrink: 1, minHeight: layout.minTouch, paddingHorizontal: spacing.sm, marginLeft: -spacing.sm },
  brandName: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  body: { flex: 1, flexDirection: 'row', minHeight: 0 },
  scroll: { flex: 1, minWidth: 0 },
  panelClip: { overflow: 'hidden' },
  side: { width: sideWidth as unknown as number, flexShrink: 0, marginTop: spacing.md, marginRight: spacing.lg, marginBottom: spacing.lg, marginLeft: -spacing.xs, borderRadius: radius.dialog, borderWidth: 1, overflow: 'hidden' },
  // Out of sight, and out of the Tab order and the accessibility tree, only once it has left.
  sideAway: { marginLeft: 0, marginRight: `calc(-1 * ${sideWidth})` as unknown as number, visibility: 'hidden' } as object,
  sideTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.xl, paddingLeft: spacing.xxl, paddingRight: spacing.xl },
  sideTitle: { fontWeight: '700', flexShrink: 1 },
  sideClose: { width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  sideContent: { flexGrow: 1, paddingHorizontal: spacing.xxl, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  // The page always fills the panel, on any monitor: no width cap or centred column.
  content: { width: '100%', flexGrow: 1, gap: spacing.xl },
  // Over the bottom of the page (which keeps its room as padding, see AppShell).
  floatingChrome: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 2 },
  floating: { flexDirection: 'row', alignItems: 'center', paddingTop: spacing.md, paddingHorizontal: spacing.xs },
  // display: none also removes it from the accessibility tree and the Tab order while the keyboard is open.
  hidden: { display: 'none' },
  away: { opacity: 0, transform: [{ translateY: layout.floatingBar }] },
  pill: { flex: 1, flexDirection: 'row', alignItems: 'center', height: layout.floatingBar, borderRadius: radius.pill, padding: pillPadding, gap: pillGap },
  pillOutline: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderWidth: 1, borderRadius: radius.pill },
  indicator: { position: 'absolute', left: pillPadding, top: pillPadding, height: layout.floatingBar - pillPadding * 2, borderRadius: radius.pill, borderWidth: 1 },
  // The rounded state layer clips itself; clipping the entire button would cut label glyphs at the bottom corners.
  pillItem: { flex: 1, minWidth: 0, height: layout.floatingBar - spacing.xs * 2, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: radius.pill, overflow: 'visible' },
  actionSlot: { height: layout.floatingBar, overflow: 'hidden' },
  roundAction: { width: layout.floatingBar, height: layout.floatingBar, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  rail: { width: layout.railWidth, flexGrow: 0, flexShrink: 0 },
  railContent: { paddingTop: spacing.lg, paddingBottom: spacing.lg, alignItems: 'center', gap: spacing.lg + 4 },
  railFabBox: { marginTop: spacing.lg, marginBottom: spacing.md },
  railFab: { borderRadius: radius.button },
  railItem: { width: layout.railWidth - spacing.sm, alignItems: 'center', gap: spacing.xs, paddingVertical: 4 },
  railIndicator: { overflow: 'hidden', width: 56, height: 32, borderRadius: radius.pill, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  drawer: { width: layout.drawerWidth, padding: spacing.md, paddingTop: spacing.lg, gap: spacing.lg + 4, overflow: 'hidden' },
  drawerLabel: { flexShrink: 0, whiteSpace: 'nowrap' } as object,
  // One more than the rows, which have a border: icons and names line up.
  drawerAction: { position: 'absolute', height: pairSize, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg + 1, overflow: 'hidden' },
  drawerFolded: { width: layout.railWidth },
  drawerToggle: { marginTop: 'auto', width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  drawerItem: { height: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, overflow: 'hidden', borderWidth: 1 },
});
