import { useEffect, useLayoutEffect, useRef } from 'react';
import { useTheme } from 'react-native-paper';
import { applyDocumentTheme, bootThemeKey, makeBootTheme, type BootTheme } from './bootTheme';
import type { Accent, ColorMode } from './palette';
import { afterReveal, nightModeDelay, themeBarClass, themeFade, themePanelLayer, themeRevealAttribute, themeRowClass, themeSwitchAttribute, eggCard, eggOpeningAttribute } from './themeTransition';
import { handleControlKey } from '../components/controlKeys';
import { gentle } from '../components/Disclosure';
import { backgroundIdleAttribute, backgroundPausedAttribute } from './background';
import { glassOf } from './theme';
import { breakpoints, groupGap, layout, radius, spacing } from './tokens';
import { androidTextEntryInset, androidViewportHeight, isTextEntry, markViewportMoving, observeScrolling, observeViewportHeight, observeViewportTop, publishAndroidIme, revealFocusedField, scrollingAttribute, viewportMovingAttribute, visibleViewportHeight } from './viewport';
import { androidImeAnticipation, currentAndroidWindowHeight, currentImeTarget, currentNavigationInset, enableAndroidImeTransitions, setAndroidThemeMode, subscribeAndroidIme, subscribeTopInset } from '../services/androidApp';
import { createImeAnticipation, createImeLift, imeEasing, imeLiftingAttribute, imeSettleLimit, imeTravelAttribute, planImeLift } from './imeTransition';

// Web-only rules RN Web cannot express: the font family (the @font-face rules live in public/index.html, so the font
// is available from the first render), visible keyboard focus, dynamic
// viewport height (virtual keyboard friendly), reduced motion and the browser/system bar colour
// (`theme-color` follows `colors.background`, the colour of the top bar and navigation bar).
type Props = { mode: BootTheme['mode']; accent: Accent; colorMode: ColorMode; amoled?: boolean };

const navigationKeys: ReadonlySet<string> = new Set(['Tab', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

export function GlobalStyle({ mode, accent, colorMode, amoled = false }: Props) {
  const { colors, dark, fonts } = useTheme();
  const family = fonts.bodyMedium.fontFamily;
  const glass = glassOf(colors);
  useLayoutEffect(() => {
    const style = document.createElement('style');
    style.id = 'nummo-global';
    style.textContent = `
      body { overflow: hidden; margin: 0; font-family: ${family}; background: ${colors.background}; color-scheme: ${dark ? 'dark' : 'light'}; }
      /* Slim scrollbars (no scrollbar-gutter: on RN Web views, which clip with overflow hidden, it shrinks their content). */
      * { scrollbar-width: thin; scrollbar-color: ${colors.outline} transparent; }
      /* Dialogs and sheets: the scrollbar shows only while the content scrolls, then disappears (observeScrolling).
         No transition here: a rule on every element would override RN Web's own transitions. */
      /* Light ↔ dark switch (themeTransition.ts): the picture of the old page fades out over the new one, which is live and opaque.
         While the new page is drawn, colour transitions are off so it already has its final colours. Everything runs on the same clock:
         the row shown in the dark look only is cut from below at the speed at which the rows under it slide. */
      ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation-duration: ${themeFade.duration}ms; animation-timing-function: ${themeFade.easing}; }
      ::view-transition-new(root) { animation: none; mix-blend-mode: normal; }
      ::view-transition-old(root) { z-index: 1; mix-blend-mode: normal; animation: nummo-theme-fade ${themeFade.duration}ms ${themeFade.easing} both; }
      ::view-transition-group(*.${themeBarClass}) { z-index: 2; }
      ::view-transition-image-pair(*.${themeRowClass}-out) { animation: nummo-theme-row-out ${themeFade.duration}ms ${themeFade.easing} both; }
      ::view-transition-image-pair(*.${themeRowClass}-in) { animation: nummo-theme-row-in ${themeFade.duration}ms ${themeFade.easing} both; }
      ::view-transition-group-children(${themePanelLayer}) { overflow: clip; border-radius: ${radius.dialog}px; }
      [data-theme-row='out'] { position: absolute !important; left: 0; right: 0; visibility: hidden; }
      /* From the opened Nummo card to its easter eggs (openEggs): the page fades, the icons travel to their strips. */
      ${['minesweeper', 'snake', 'spectrum'].map((egg) => `[${eggOpeningAttribute}] [data-egg-chip='${egg}'] { view-transition-name: egg-${egg}; }`).join(' ')}
      [${eggOpeningAttribute}]::view-transition-group(*), [${eggOpeningAttribute}]::view-transition-old(*), [${eggOpeningAttribute}]::view-transition-new(*) { animation-duration: 420ms; animation-timing-function: cubic-bezier(0.3, 0, 0.2, 1); }
      [${eggOpeningAttribute}]::view-transition-old(root) { animation-duration: 200ms; }
      [${eggOpeningAttribute}] [data-egg-words] { animation: nummo-egg-words 160ms cubic-bezier(0.2, 0, 0.4, 1) 260ms both; }
      @keyframes nummo-egg-words { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: none; } }
      /* Before that, while the card opens (EggInk): the title and what is below the card leave. */
      [data-egg-open] ~ *, [data-page-scroll]:has([data-egg-open]) h1 { animation: nummo-theme-fade 320ms linear ${eggCard.duration - 400}ms both !important; }
      [data-egg-open='late'] ~ *, [data-page-scroll]:has([data-egg-open='late']) h1 { animation-delay: ${eggCard.pause + eggCard.duration - 400}ms !important; }
      @keyframes nummo-theme-fade { from { opacity: 1; } to { opacity: 0; } }
      /* Two keyframes, not one reversed: the pictures inside inherit the direction, and their colours would run backwards. */
      @keyframes nummo-theme-row-out { from { clip-path: inset(0 0 0 0); } to { clip-path: inset(0 0 100% 0); } }
      @keyframes nummo-theme-row-in { from { clip-path: inset(0 0 100% 0); } to { clip-path: inset(0 0 0 0); } }
      [${themeSwitchAttribute}] *, [${themeSwitchAttribute}] *::before, [${themeSwitchAttribute}] *::after { transition: none !important; }
      [role='dialog'] * { scrollbar-color: transparent transparent; }
      [role='dialog'] [${scrollingAttribute}] { scrollbar-color: ${colors.outline} transparent; }
      [data-screen-part='root'] { overflow: hidden; overflow: clip; }
      /* clip, not hidden: with the keyboard open the navigation waits below the shell, and a scrollIntoView (a screen reader, the
         browser) could scroll the whole shell by that much, its top bar over the status bar. */
      [data-app-shell] { overflow: hidden; overflow: clip; }
      /* Desktop panel (AppShell): the track stops a corner radius short of both ends, so the bar runs only along the
         straight edge of the rounded panel. Track margins exist only for WebKit scrollbars, which Chromium ignores while
         scrollbar-width/color are set: reset them here. Firefox keeps the thin standard bar, clipped by the corners. */
      /* With a mouse or touchpad (any pointer but a coarse one), Chromium draws the standard bar (scrollbar-width/color) with arrow buttons at both ends: the WebKit
         bar below has none (user's request, 21 November: a cleaner bar), the same thin thumb, transparent track, and in
         dialogs the same "only while scrolling". Touch screens keep the overlay bar; Firefox keeps the standard thin one. */
      @supports selector(::-webkit-scrollbar) {
        @media not (pointer: coarse) {
          *, [role='dialog'] *, [role='dialog'] [${scrollingAttribute}] { scrollbar-width: auto; scrollbar-color: auto; }
          ::-webkit-scrollbar { width: 10px; height: 10px; }
          ::-webkit-scrollbar-button { display: none; }
          ::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; }
          ::-webkit-scrollbar-thumb { background: ${colors.outline}; background-clip: padding-box; border: 2px solid transparent; border-radius: 5px; }
          [role='dialog'] ::-webkit-scrollbar-thumb { background: transparent; }
          [role='dialog'] [${scrollingAttribute}]::-webkit-scrollbar-thumb { background: ${colors.outline}; background-clip: padding-box; }
        }
        [data-panel-scroll] { scrollbar-width: auto; scrollbar-color: auto; }
        [data-panel-scroll]::-webkit-scrollbar { width: 10px; }
        [data-panel-scroll]::-webkit-scrollbar-button { display: none; }
        [data-panel-scroll]::-webkit-scrollbar-track { background: transparent; margin-block: ${radius.dialog}px; }
        [data-panel-scroll]::-webkit-scrollbar-thumb { background: ${colors.outline}; background-clip: padding-box; border: 2px solid transparent; border-radius: 5px; }
        /* Anchored menus (Overlay.tsx): same bar, a menu corner radius (radius.group) short of both ends. */
        [data-menu-scroll] { scrollbar-width: auto; scrollbar-color: auto; }
        [data-menu-scroll]::-webkit-scrollbar { width: 10px; }
        [data-menu-scroll]::-webkit-scrollbar-button { display: none; }
        [data-menu-scroll]::-webkit-scrollbar-track { background: transparent; margin-block: ${radius.group}px; }
        [data-menu-scroll]::-webkit-scrollbar-thumb { background: ${colors.outline}; background-clip: padding-box; border: 2px solid transparent; border-radius: 5px; }
      }
      /* The narrow page and list scrollers use the app's fast scrollbar. Hide the browser's own indicator. */
      @media (width < ${breakpoints.expanded}px) {
        :is([data-page-scroll], [data-screen-scroll]) { scrollbar-width: none; }
        :is([data-page-scroll], [data-screen-scroll])::-webkit-scrollbar { display: none; }
      }
      :focus { outline: none; }
      :focus-visible { outline: 3px solid ${colors.primary}; outline-offset: 2px; }
      /* Keep focus within the actual control: outer rings are clipped by pills, menus and scroll containers. */
      [data-focus-ring='control']:focus-visible { outline-offset: -3px; }
      /* Paper puts keyboard focus on an inner ripple, while its outer Surface owns the rounded shape. */
      [data-testid$='-container'] > [role='button']:focus-visible { border-radius: inherit; outline-offset: -3px; }
      input:focus-visible, textarea:focus-visible { outline: none; }
      /* Colour the edge of the field's own box (FieldBox). */
      [data-focus-ring='field']:focus-visible { outline: none; }
      html[data-input='key'] [data-focus-ring='field']:focus-visible [data-testid='text-input-outline'] {
        border-color: ${colors.primary} !important; border-width: 2px !important;
      }
      html[data-input='key'] [data-focus-ring='field'][aria-invalid='true']:focus-visible [data-testid='text-input-outline'] {
        border-color: ${colors.error} !important;
      }
      /* Menu items sit flush with the menu edge: draw the ring inside, rounded, so it is not clipped or square. */
      [role='menuitem']:focus-visible { outline-offset: -3px; border-radius: 12px; }
      /* Programmatic focus on load (Paper Menu anchors) must not draw a ring: only after a real key press. */
      html:not([data-input='key']) :focus-visible { outline: none; }
      /* Touch-first devices: a double tap or long press on a label must not select it (and open the browser's search
         sheet or callout, as Chrome Android's Touch to Search does). Fields and the values meant to be copied
         (Text with \`selectable\`, which sets user-select: text on itself) stay selectable. Desktop unchanged. */
      @media (hover: none) and (pointer: coarse) {
        body { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
        input, textarea, [contenteditable='true'] { -webkit-user-select: text; user-select: text; -webkit-touch-callout: default; }
        /* Every icon is an <img> (SvgIcon). A long press on it opened Chrome
           Android's image menu ("svg>.bin", Copia/Scarica immagine: 22 November, user's request). The touch goes to the
           container instead (the pressable around it still gets it); no image is ever meant to be saved from the page. */
        img { pointer-events: none; -webkit-user-drag: none; }
        /* No pinch zoom on the page (user's request, 17 November): only panning. Element rules (touch-action: none
           of drag handles) are more specific and win; the viewport meta and the gesture guard below do the rest. */
        * { touch-action: pan-x pan-y; }
      }
      /* Glass language (26 November, on request, after Morphe). Grouped rows (ListGroup, data-glass-group): every direct child
         of the group, and every item of a list inside it, is a translucent card of its own, a little apart from the next; the
         outer corners of the group are large and the corners where two cards meet small. Radii win over the inline corners
         of the pressable rows (StateLayerPressable sets them inline); an inline background (a selected row) still wins.
         The spacers of a WindowedList (rows not drawn) are not cards. */
      [data-glass-group] > :not([role='list']), [data-glass-group] > [role='list'] > :not([data-list-spacer]) {
        background-color: ${glass.glass}; border: 1px solid ${glass.glassBorder}; border-radius: ${radius.groupInner}px !important; overflow: hidden;
      }
      [data-glass-group] > [role='list'] { gap: ${groupGap}px; }
      [data-glass-group] > :not([role='list']):first-child, [data-glass-group] > [role='list']:first-child > :first-child {
        border-top-left-radius: ${radius.group}px !important; border-top-right-radius: ${radius.group}px !important;
      }
      [data-glass-group] > :not([role='list']):last-child, [data-glass-group] > [role='list']:last-child > :last-child {
        border-bottom-left-radius: ${radius.group}px !important; border-bottom-right-radius: ${radius.group}px !important;
      }
      /* Two groups that read as one (ListGroup, join). */
      [data-glass-join] > * { transition: border-radius ${gentle.enter}ms cubic-bezier(${gentle.easing.join(', ')}); }
      [data-glass-group][data-glass-join='below'] > :not([role='list']):last-child { border-bottom-left-radius: ${radius.groupInner}px !important; border-bottom-right-radius: ${radius.groupInner}px !important; }
      [data-glass-group][data-glass-join='above'] > :not([role='list']):first-child { border-top-left-radius: ${radius.groupInner}px !important; border-top-right-radius: ${radius.groupInner}px !important; }
      @media (prefers-reduced-motion: reduce) { [data-glass-join] > * { transition: none; } }
      /* Outlined fields are opaque (28 November, on request: the background animation must never show inside a field; they were
         see-through from 26 November). Paper paints their box with the theme's background, which is also the patch behind the
         floating label: the page colour on the page, the card's colour in a card (ListGroup), the panel's or the sheet's
         colour there, so the notch always matches. */
      /* The floating label rises over the outline by half its height: with a large system text (WebView text zoom) that is more than
         the room Paper leaves, and its box cut the top of the letters. The sides stay clipped. */
      :has(> * > * > [data-testid$='-label-active']) { overflow-x: clip !important; overflow-y: visible !important; }
      /* Cards of a list (ListRow outlined, data-glass-item: Spese, Abbonamenti): consecutive cards form one group, broken by
         anything else (a month heading, "Carica altre"), so the outer corners of each run are large and the inner ones small.
         The spacers of a WindowedList stand for rows not drawn: they never break a run. */
      [data-glass-item] { border-radius: ${radius.groupInner}px !important; }
      [data-glass-item]:first-child, :not([data-glass-item]):not([data-list-spacer]) + [data-glass-item] {
        border-top-left-radius: ${radius.group}px !important; border-top-right-radius: ${radius.group}px !important;
      }
      [data-glass-item]:last-child, [data-glass-item]:has(+ :not([data-glass-item]):not([data-list-spacer])) {
        border-bottom-left-radius: ${radius.group}px !important; border-bottom-right-radius: ${radius.group}px !important;
      }
      /* "Scala dell'interfaccia" (ScaleSlider): a pill bar filled up to the handle, a vertical handle on a real range input. */
      input[data-scale-slider] { -webkit-appearance: none; appearance: none; width: 100%; height: 40px; margin: 0; background: transparent; outline: none; cursor: pointer; }
      input[data-scale-slider]::-webkit-slider-runnable-track { height: 20px; border-radius: 10px;
        background: linear-gradient(to right, var(--on) 0, var(--on) var(--fill), var(--off) var(--fill), var(--off) 100%); }
      input[data-scale-slider]::-webkit-slider-thumb { -webkit-appearance: none; width: 4px; height: 36px; margin-top: -8px; border-radius: 2px; border: 0;
        background: var(--on); box-shadow: 0 0 0 4px transparent; }
      input[data-scale-slider]::-moz-range-track { height: 20px; border-radius: 10px; background: var(--off); }
      input[data-scale-slider]::-moz-range-progress { height: 20px; border-radius: 10px; background: var(--on); }
      input[data-scale-slider]::-moz-range-thumb { width: 4px; height: 36px; border-radius: 2px; border: 0; background: var(--on); }
      input[data-scale-slider]:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 4px var(--off); }
      @media (prefers-reduced-motion: no-preference) {
        [data-info-document] {
          animation: nummo-info-document 280ms cubic-bezier(0.2, 0, 0, 1);
        }
      }
      @media (hover: hover) {
        [data-kind='closed']:hover { filter: brightness(1.15); }
      }
      @keyframes nummo-info-document {
        from { opacity: 0; transform: translateY(10px); }
        to { opacity: 1; transform: translateY(0); }
      }
      /* The circles behind the pages drift very slowly; still with reduced motion (the rule below stops them). */
      @keyframes nummo-orb-drift {
        0% { transform: translate(0, 0) scale(1); }
        50% { transform: translate(var(--orb-dx, 24px), var(--orb-dy, -32px)) scale(1.08); }
        100% { transform: translate(0, 0) scale(1); }
      }
      /* Android app 1.0.0 (imeTransition.ts): layers anchored to the bottom ride on the keyboard, composited. */
      [${imeLiftingAttribute}] [data-ime-lift] { transform: translate3d(0, calc(-1 * var(--nummo-ime-lift, 0px)), 0); }
      [${imeTravelAttribute}] [data-ime-lift] { transition: transform var(--nummo-ime-duration, 0ms) var(--nummo-ime-easing, linear); }
      /* Centred dialogs: half of the lift, because the smaller page centres them again. The system bar leaves the page as the keyboard
         covers it, and a dialog never goes past the top. The WebView's single resize then changes nothing on screen. */
      [${imeLiftingAttribute}] [data-ime-center] { translate: 0 calc(-1 * min(max(0px, var(--nummo-ime-lift, 0px) - var(--nummo-bottom-inset, 0px)) / 2, max(0px, var(--nummo-viewport-height, 100dvh) / 2 - 50%))); }
      [${imeTravelAttribute}] [data-ime-center] { transition: translate var(--nummo-ime-duration, 0ms) var(--nummo-ime-easing, linear); }
      [data-ime-navigation='true'] {
        transform: translateY(calc(var(--nummo-ime-offset, 0) * 1px));
        opacity: clamp(0, calc(1 - var(--nummo-ime-offset, 0) / ${layout.floatingBar}), 1);
      }
      [data-orb] { animation: nummo-orb-drift 17s ease-in-out infinite; will-change: transform; }
      [${themeRevealAttribute}] [data-orb], [${viewportMovingAttribute}] [data-orb], [${backgroundPausedAttribute}] [data-orb], [${backgroundIdleAttribute}] [data-orb] { animation-play-state: paused; }
      [data-orb='1'] { --orb-dx: -28px; --orb-dy: 36px; animation-duration: 21s; }
      [data-orb='2'] { --orb-dx: 32px; --orb-dy: 20px; animation-duration: 24s; animation-delay: -6s; }
      [data-orb='3'] { --orb-dx: -20px; --orb-dy: -28px; animation-duration: 19s; animation-delay: -9s; }
      @media (prefers-reduced-motion: reduce) {
        [data-ime-navigation='true'][inert] { opacity: 0; }
        *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
      }`;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, [colors.background, colors.primary, colors.error, colors.outline, glass.glass, glass.glassBorder, dark, family]);
  // The next start paints this scheme's background before the bundle runs (boot script in index.html).
  useEffect(() => {
    try { localStorage.setItem(bootThemeKey, JSON.stringify(makeBootTheme({ theme: mode, accent, colorMode, amoled }))); } catch { /* storage denied */ }
  }, [mode, accent, colorMode, amoled]);
  // Android answers with a change of configuration that blocks the page for 170 ms (Pixel 8, 24 December): after the fade, once no other
  // choice has followed.
  const sentMode = useRef(false);
  useEffect(() => {
    if (!sentMode.current) { sentMode.current = true; setAndroidThemeMode(mode); return undefined; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = afterReveal(document, () => { timer = setTimeout(() => setAndroidThemeMode(mode), nightModeDelay); });
    return () => { cancel(); clearTimeout(timer); };
  }, [mode]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    // Height and top of the visible part of the page: #root (index.html) and the lock screen cover exactly that area.
    const touchFirst = window.matchMedia('(pointer: coarse)');
    let lastWidth = 0;
    let backdropHeight = 0;
    let clipped = false;
    let imeOffset = 0;
    // App 1.0.0: the app says where the keyboard is going and the page animates it (imeTransition.ts); the app is then the only
    // source of the keyboard's state. Older apps and browsers keep inferring it from the viewport.
    const transitions = enableAndroidImeTransitions();
    const lift = transitions ? createImeLift(root, () => { void root.offsetHeight; }) : null;
    const updateIme = (height: number) => {
      const windowDp = currentAndroidWindowHeight();
      const offset = androidTextEntryInset(windowDp, height, window.visualViewport?.scale, document.activeElement as HTMLInputElement | null, imeOffset > 0);
      if (offset !== imeOffset) {
        imeOffset = offset;
        root.style.setProperty('--nummo-ime-offset', String(offset));
        if (!transitions) publishAndroidIme(offset);
      }
      if (transitions) publishAndroidIme(currentImeTarget() > 0 ? 1 : 0);
      if (windowDp > 0) {
        // Ignore the pixel rounding tolerance used for keyboard detection when sizing the bitmap.
        const scale = window.visualViewport?.scale ?? 1;
        backdropHeight = androidViewportHeight(windowDp, scale);
        const navigationInset = `${currentNavigationInset() / scale}px`;
        if (root.style.getPropertyValue('--nummo-navigation-inset') !== navigationInset) {
          root.style.setProperty('--nummo-navigation-inset', navigationInset);
          root.style.setProperty('--nummo-bottom-inset', 'max(0px, var(--nummo-navigation-inset) - var(--nummo-ime-offset, 0) * 1px)');
        }
      } else if (touchFirst.matches) {
        const width = window.innerWidth;
        const editing = isTextEntry(document.activeElement as HTMLInputElement | null);
        clipped = width === lastWidth && height < backdropHeight
          && (editing || (clipped && height < backdropHeight * 0.95));
        if (!clipped) backdropHeight = height;
        lastWidth = width;
      } else {
        root.style.removeProperty('--nummo-backdrop-height');
        return;
      }
      const backdrop = `${backdropHeight}px`;
      if (root.style.getPropertyValue('--nummo-backdrop-height') !== backdrop) root.style.setProperty('--nummo-backdrop-height', backdrop);
    };
    // The first report is the starting height, not a change.
    const moving = markViewportMoving(root);
    let measuredOnce = false;
    const stopHeight = observeViewportHeight(window, (height) => {
      if (measuredOnce) moving.mark(); else measuredOnce = true;
      root.style.setProperty('--nummo-viewport-height', `${height}px`);
      // The bottom inset first: the lift starts from the page as it is laid out now.
      updateIme(height);
      lift?.resized(height);
    });
    const refreshIme = () => {
      if (document.visibilityState === 'hidden') return;
      const height = visibleViewportHeight(window.innerHeight, window.visualViewport);
      if (height !== null) updateIme(height);
    };
    const stopInsets = subscribeTopInset(refreshIme);
    const supports = (value: string) => CSS.supports('transition-timing-function', value);
    let revealFrame = 0;
    // The scroll room lent to the field's form while the keyboard rises (revealFocusedField), returned once the page is shorter.
    let returnRoom: (() => void) | undefined;
    let roomTimer: ReturnType<typeof setTimeout> | undefined;
    const settleRoom = () => { clearTimeout(roomTimer); returnRoom?.(); returnRoom = undefined; };
    const stopIme = lift ? subscribeAndroidIme((move) => {
      const plan = planImeLift(move.current, move.target, move.padding, window.visualViewport?.scale ?? 1);
      lift.start(plan, move.duration, imeEasing(move.easing, supports));
      // Opening: the field goes above where the keyboard will end, while it rises (the page keeps its size until then).
      // Two frames later: on a short screen the top bar has just given its room away, and an editor over the page follows its panel
      // a frame after that. Measured before, the field went too far and came back.
      cancelAnimationFrame(revealFrame);
      settleRoom();
      if (plan.to > plan.from) revealFrame = requestAnimationFrame(() => { revealFrame = requestAnimationFrame(() => {
        if (currentImeTarget() > 0) returnRoom = revealFocusedField(document, spacing.xl, null, 'smooth', plan.to);
      }); });
    }, () => { lift.end(); clearTimeout(roomTimer); roomTimer = setTimeout(settleRoom, imeSettleLimit); }) : () => {};
    let focusTimer: ReturnType<typeof setTimeout>;
    const refreshAfterFocus = () => {
      if (currentAndroidWindowHeight() <= 0) return;
      clearTimeout(focusTimer);
      focusTimer = setTimeout(refreshIme, 0);
    };
    document.addEventListener('focusin', refreshAfterFocus, true);
    document.addEventListener('focusout', refreshAfterFocus, true);
    const anticipation = transitions ? createImeAnticipation(androidImeAnticipation(), () => document.querySelector('[data-ime-lift], [data-ime-center]') !== null) : null;
    const editing = (target: EventTarget | null) => isTextEntry(target as HTMLInputElement | null);
    const onFieldIn = (event: FocusEvent) => { if (editing(event.target)) anticipation?.entered(); };
    const onFieldOut = (event: FocusEvent) => {
      if (!anticipation || !editing(event.target) || editing(event.relatedTarget)) return;
      // Without a new target, the next focus (or the window losing it, which keeps the active field) is known after the event.
      if (event.relatedTarget) anticipation.left();
      else queueMicrotask(() => { if (!editing(document.activeElement)) anticipation.left(); });
    };
    document.addEventListener('focusin', onFieldIn, true);
    document.addEventListener('focusout', onFieldOut, true);
    const stopTop = observeViewportTop(window, (top) => root.style.setProperty('--nummo-viewport-top', `${top}px`));
    return () => {
      stopHeight(); stopTop(); stopInsets(); stopIme(); cancelAnimationFrame(revealFrame); settleRoom(); moving.cancel(); lift?.cancel();
      clearTimeout(focusTimer);
      document.removeEventListener('focusin', onFieldIn, true);
      document.removeEventListener('focusout', onFieldOut, true);
      document.removeEventListener('focusin', refreshAfterFocus, true);
      document.removeEventListener('focusout', refreshAfterFocus, true);
      root.style.removeProperty('--nummo-viewport-height');
      root.style.removeProperty('--nummo-viewport-top');
      root.style.removeProperty('--nummo-ime-offset');
      root.style.removeProperty('--nummo-backdrop-height');
      root.style.removeProperty('--nummo-navigation-inset');
      root.style.removeProperty('--nummo-bottom-inset');
      publishAndroidIme(0);
    };
  }, []);
  useEffect(() => observeScrolling(document), []);
  // Safari on iOS ignores user-scalable=no in the viewport meta: its own gesture events are the only way to stop a
  // pinch zoom there (other browsers never fire them).
  useEffect(() => {
    const stop = (event: Event) => event.preventDefault();
    const names = ['gesturestart', 'gesturechange'] as const;
    for (const name of names) document.addEventListener(name, stop, { passive: false });
    return () => { for (const name of names) document.removeEventListener(name, stop); };
  }, []);
  useEffect(() => {
    document.addEventListener('keydown', handleControlKey);
    return () => document.removeEventListener('keydown', handleControlKey);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    // Only the keys that move around or press a control: typing, or the key of a screenshot, must not draw the ring (25 December, on report).
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || !navigationKeys.has(event.key)) return;
      if (event.key === ' ' && (event.target as Element | null)?.matches?.('input, textarea')) return;
      root.dataset.input = 'key';
    };
    const onPointer = () => { root.dataset.input = 'pointer'; };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onPointer, true); };
  }, []);
  useLayoutEffect(() => {
    applyDocumentTheme(document, colors.background, dark);
  }, [colors.background, dark]);
  return null;
}
