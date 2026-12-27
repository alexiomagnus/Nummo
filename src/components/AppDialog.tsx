import { useI18n } from '../i18n/I18nProvider';
import { Children, cloneElement, isValidElement, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef, type ReactElement, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type DimensionValue, type LayoutChangeEvent, type ScrollViewInstance, type StyleProp, type ViewStyle } from 'react-native';
import { Dialog, Surface, Text, ThemeProvider, useTheme } from 'react-native-paper';
import { Portal } from './Portal';
import { bottomInsetCss, bottomInsetSpace, useInsets } from '../theme/insets';
import { transitions } from '../theme/motion';
import { dialogColor } from '../theme/theme';
import { layout, motion, radius, spacing } from '../theme/tokens';
import { Scrim, useEscape, useFocusHandoff, useOverlayMotion, usePresence } from './Overlay';
import { FastScrollbar } from './FastScrollbar';
import { ScreenLayer, type ScreenTone } from './ScreenLayer';
import { useSizeClass, useWindowWidth } from '../theme/useSizeClass';
import { CancelButton, ConfirmButton, dialogActionPair, useDangerColors } from './Button';
import { ScreenActionsContext } from './screenActions';
import { flushSync } from 'react-dom';
import { androidImeTransitionsOn, currentImeTarget, subscribeAndroidIme } from '../services/androidApp';
import { isTextEntry, nextFormFloor, visibleViewportHeight, type FormFloor } from '../theme/viewport';

type Props = Pick<ComponentProps<typeof Dialog>, 'visible' | 'onDismiss' | 'dismissable' | 'testID'> & {
  style?: StyleProp<ViewStyle>;
  // Focus the first text field on opening also on touch-first devices, bringing up the keyboard. Only for creation
  // dialogs that start from typing a name (Nuova lista, Nuovo fondo): every other dialog keeps the keyboard closed.
  focusTextEntry?: boolean | 'touch';
  // `screen` (default since 23 November, on request): a full screen of the app on the shared screen layer (ScreenLayer),
  // with the container transform from the element that opened it. `alert`: the small centred dialog, kept only for short
  // confirmations and compact editors (delete, change of mode, PIN, product).
  // `sheet`: the same, as a bottom sheet as tall as its content with a drag handle (short forms; ScreenLayer `sheet`).
  variant?: 'screen' | 'sheet' | 'alert';
  // Accessible name of a screen without Title (the date picker, whose headline is the date).
  label?: string;
  // Buttons at the end of the top bar of a screen (ScreenLayer).
  headerActions?: ReactNode;
  // Colours of a screen opened from a coloured element (the payment history, from its accent row): see ScreenLayer.
  tone?: ScreenTone;
  // On phones: a panel with three positions (whole, peek, closed), dragged from anywhere, no Back button (ScreenLayer `detents`
  // `panel`; user's requests, 24 November: Template, Scansiona acquisto, the date picker, the fund movements, then the read-only
  // screens: the transactions of Analisi, Prodotti acquistati, Storico dei pagamenti). Opens whole, without a peek, unless `opensHalf`.
  detents?: boolean;
  // With `detents`: always open in peek (Template), or a peek that shows all the content (the date picker). See ScreenLayer.
  opensHalf?: boolean;
  fitPeek?: boolean | 'shrink';
  // The form differs from what it opened with: every way out of a full screen (Back, Escape, the system Back) asks before losing it
  // (audit of 24 December). Not for sheets and panels, already dragged away when they ask to close.
  unsaved?: boolean;
  // False: a form without the bar of "Scorrimento rapido" (26 December, on request: Nuovo fondo, Nuova lista, the fund movements, the templates, Compila con AI).
  fastScroll?: boolean;
  // A form laid out to fit the screen (26 December, on request: Modifica categoria): its block takes the room left, and the page does
  // not move under the keyboard either, so its text fields must be at the top. It still scrolls if the window is too short for it.
  fits?: boolean;
  children: ReactNode;
};

// Entering, the surface is opaque within `motion.fade` while it settles from 92% scale; leaving, it stays solid and then
// vanishes within `motion.fade` on the accelerating curve, before the scrim. Paper's Modal instead faded both for 220 ms
// on a decelerating curve: the surface stayed half transparent over the page, and its content outlived the scrim.
const surfaceEnter = transitions([['opacity', motion.fade], ['transform', motion.long, motion.enter]]);
const surfaceExit = transitions([['opacity', motion.fade, motion.exitEasing], ['transform', motion.fade, motion.exitEasing]]);

// Shared surface and viewport bounds for settings, editors, dates and confirmations.
// Matching `background` also makes outlined-field label notches blend with the modal.
// Layout of Paper's Dialog (Title/Content/ScrollArea/Actions keep working), animated by the shared overlay layer.
function AppDialogRoot(props: Props) {
  if ((props.variant ?? 'screen') !== 'alert') return props.visible ? <ScreenDialog {...props} /> : null;
  return <AlertDialog {...props} />;
}

// Editors and content panels as screens: Title goes into the top bar beside Back, the other blocks (Content, ScrollArea)
// fill the screen. Form actions follow the fields in the same scroller, filling the screen when content is short.
// Back, Escape and the system Back dismiss it, unless `dismissable` is false (an operation running).
function ScreenDialog({ onDismiss, dismissable = true, testID, focusTextEntry = false, label, headerActions, tone, variant, detents = false, opensHalf = false, fitPeek = false, unsaved = false, fastScroll = true, fits = false, children }: Props) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  // A sheet only on phones; from medium every screen fills the content panel (user's request, 24 November: Nuova lista and the
  // "from when?" of a subscription as a sheet in the middle of a desktop page did not please).
  const compact = useSizeClass() === 'compact';
  const sheet = variant === 'sheet' && compact;
  let title: ReactNode;
  const blocks: ReactNode[] = [];
  const footers: ReactNode[] = [];
  Children.toArray(children).forEach((child) => {
    if (child == null || typeof child === 'boolean') return;
    if (isValidElement<{ children?: ReactNode; style?: StyleProp<ViewStyle> }>(child) && child.type === Dialog.Title) { title = child.props.children; return; }
    if (isValidElement<{ style?: StyleProp<ViewStyle>; children?: ReactNode }>(child) && child.type === Dialog.Actions) {
      // From medium, two or more actions share one row in equal parts, Elimina first and the confirmation last (user's request,
      // 24 November: "per risparmiare spazio, almeno su desktop, bottone elimina e salva sulla stessa riga"); on phones, two actions too (27 November), more a column.
      // On phones too, but only for two (27 November, on request: a column of two pills left the fields of "Modifica fondo" a few
      // lines tall on a 411×914 screen); three or more stay a column.
      const count = screenActions(child.props.children, dismissable, false).length;
      const inRow = !compact || count === 2;
      const actions = screenActions(child.props.children, dismissable, inRow);
      if (actions.length === 0) return;
      footers.push(cloneElement(child as ReactElement<{ style?: StyleProp<ViewStyle>; children?: ReactNode; dataSet?: Record<string, string> }>,
        { dataSet: { formActions: 'true' }, style: [child.props.style, screenStyles.actions, fitPeek && { marginTop: 0 }, inRow && actions.length > 1 && screenStyles.actionsRow],
          children: <ScreenActionsContext.Provider value>{actions}</ScreenActionsContext.Provider> }));
      return;
    }
    blocks.push(child);
  });
  // Forms use one scroll surface for fields and actions. Dedicated list/read-only scroll areas keep their own layout.
  const formScroll = !blocks.some((block) => isValidElement(block) && block.type === ScrollArea);
  // False when it stays open, so Back keeps its layer.
  const dismiss = (): boolean => {
    if (!dismissable || !onDismiss) return false;
    if (unsaved) { setAsking(true); return false; }
    onDismiss();
    return true;
  };
  const scroller = useRef<ScrollViewInstance>(null);
  const floor = useFormFloor(formScroll && !sheet);
  return <ScreenLayer label={label ?? (typeof title === 'string' ? title : t("Indietro"))} title={title} headerActions={headerActions} backLabel={t("Indietro")} onBack={() => { dismiss(); }} backDisabled={!dismissable}
    onEscape={dismiss} scroll={false} textEntry={focusTextEntry} tone={tone} sheet={sheet} detents={detents && !sheet ? 'panel' : false} opensHalf={opensHalf} fitPeek={fitPeek}>
    <View testID={testID} style={sheet ? screenStyles.sheetBody : screenStyles.body}>
      {formScroll ? <><ScrollView ref={scroller} keyboardShouldPersistTaps="handled" style={screenStyles.form} onLayout={floor.onLayout}
        scrollEnabled={!fits || floor.minHeight === undefined}
        {...{ dataSet: { screenScroll: 'true' } }} contentContainerStyle={[screenStyles.formContent, floor.minHeight !== undefined && { minHeight: floor.minHeight }]}>
        {blocks}
        {footers}
      </ScrollView>
      {/* Panels and sheets are dragged from anywhere: no bar there. */}
      {!sheet && !detents && fastScroll && !fits && <FastScrollbar scroller={scroller} />}</> : <>{blocks}{footers}</>}
      <DiscardDialog visible={asking} onKeep={() => setAsking(false)} onDiscard={() => { setAsking(false); onDismiss?.(); }} />
    </View>
  </ScreenLayer>;
}

// "Continua" first: it takes the focus, and Back or Escape here return to the form.
function DiscardDialog({ visible, onKeep, onDiscard }: { visible: boolean; onKeep: () => void; onDiscard: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const danger = useDangerColors();
  const title = t("Scartare le modifiche?");
  return <Portal><AlertDialog visible={visible} onDismiss={onKeep} label={title} style={{ maxWidth: 400 }}>
    <View style={discardStyles.body}>
      <Text variant="titleLarge" accessibilityRole="header">{title}</Text>
      <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Le modifiche non salvate andranno perse.")}</Text>
      <View style={discardStyles.actions}>
        <CancelButton onPress={onKeep} style={discardStyles.pill}>{t("Continua a modificare")}</CancelButton>
        <ConfirmButton buttonColor={danger.fill} textColor={danger.ink} onPress={onDiscard} style={discardStyles.pill}>{t("Scarta")}</ConfirmButton>
      </View>
    </View>
  </AlertDialog></Portal>;
}
const discardStyles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.md },
  actions: { gap: spacing.md, paddingTop: spacing.sm },
  pill: { borderRadius: radius.pill },
});

// While the virtual keyboard shortens a full-screen form, its content keeps the height it had before (nextFormFloor): the
// actions anchored at the bottom stay where they were, under the keyboard and reachable by scrolling, instead of rising
// half visible above it. The viewport's resize event decides, committed before the paint (as AppShell's keyboard state):
// RN Web reports the scroller's new layout a frame later, and the actions showed above the keyboard for that frame.
// The layout only measures the height to keep. Touch devices only: on desktop a shorter window with a focused field is a
// real resize. Not for sheets, which are as tall as their content and rise with the keyboard as a whole.
function useFormFloor(enabled: boolean) {
  const measured = useRef<number | null>(null);
  const floor = useRef<FormFloor | null>(null);
  const [minHeight, setMinHeight] = useState<number>();
  const committed = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;
    const visual = window.visualViewport;
    const touch = window.matchMedia?.('(any-pointer: coarse)');
    // `initial`: the first measure only sets the reference (flushSync is not allowed inside an effect, nothing is held yet).
    const resize = (initial = false) => {
      if (document.visibilityState === 'hidden') return;
      const height = visibleViewportHeight(window.innerHeight, visual);
      if (height === null) return; // pinch zoom
      const width = Math.round(visual?.width ?? window.innerWidth);
      const editing = touch?.matches === true && isTextEntry(document.activeElement as HTMLElement | null);
      floor.current = nextFormFloor(floor.current, width, height, editing);
      if (initial) return;
      const value = floor.current.held && measured.current !== null ? measured.current : undefined;
      // The window and the visual viewport report the same change, and the Android keyboard resizes at every frame of
      // its animation: render synchronously only when the floor itself changes, never twice or once per frame for nothing.
      if (value === committed.current) return;
      committed.current = value;
      flushSync(() => setMinHeight(value));
    };
    resize(true);
    const onResize = () => resize();
    window.addEventListener('resize', onResize);
    visual?.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); visual?.removeEventListener('resize', onResize); };
  }, [enabled]);
  const onLayout = (event: LayoutChangeEvent) => {
    if (!floor.current?.held) measured.current = event.nativeEvent.layout.height;
  };
  return { onLayout: enabled ? onLayout : undefined, minHeight };
}

// On a screen or sheet the actions are a column of full-width pills (user's requests, 23 November): Elimina above, the
// confirmation (Salva, Crea, OK…) below. "Annulla" (CancelButton) is left out when the screen can be dismissed: Back, the
// handle, a tap outside or the system Back do the same (user's choice, same day). It stays only while dismissing is refused
// (a receipt being read: then it is the only way to stop it).
type Styled = ReactElement<{ style?: StyleProp<ViewStyle>; children?: ReactNode }>;
const isPair = (element: Styled): boolean => {
  const has = (style: unknown): boolean => style === dialogActionPair || (Array.isArray(style) && style.some(has));
  return has(element.props.style);
};
function screenActions(children: ReactNode, dropCancel: boolean, inRow = false): Styled[] {
  const items: Styled[] = [];
  const visit = (node: ReactNode) => Children.forEach(node, (child) => {
    if (!isValidElement(child)) return;
    if (dropCancel && child.type === CancelButton) return;
    if (isPair(child as Styled)) { visit((child as Styled).props.children); return; }
    items.push(child as Styled);
  });
  visit(children);
  const place = inRow && items.length > 1 ? screenStyles.share : screenStyles.full;
  return items.map((item, index) => cloneElement(item, { key: item.key ?? index, style: [item.props.style, place] }));
}

// Android app: a dialog that opens with the keyboard waits for it, invisible but already focused, so the two rise together instead
// of one after the other (24 December, on report). Without a keyboard (a physical one, a refusal) it shows after a short wait.
const keyboardWait = 250;
function useKeyboardReveal(shown: boolean, keyboard: boolean): boolean {
  const [ready, setReady] = useState(false);
  const waits = keyboard && androidImeTransitionsOn();
  useEffect(() => {
    if (!shown || !waits) { setReady(false); return undefined; }
    const reveal = () => setReady(true);
    if (currentImeTarget() > 0) { reveal(); return undefined; }
    const stop = subscribeAndroidIme(reveal, () => {});
    const timer = setTimeout(reveal, keyboardWait);
    return () => { stop(); clearTimeout(timer); };
  }, [shown, waits]);
  return shown && (!waits || ready);
}

function AlertDialog({ visible = false, onDismiss, dismissable = true, testID, style, focusTextEntry = false, label, children }: Props) {
  const { t } = useI18n();
  const theme = useTheme();
  const width = useWindowWidth();
  const insets = useInsets();
  const background = dialogColor(theme.colors);
  const modalTheme = useMemo(() => ({ ...theme, colors: { ...theme.colors, background } }), [theme, background]);
  const animate = useOverlayMotion();
  const { mounted, shown } = usePresence(visible, motion.short, animate);
  const container = useRef<ComponentRef<typeof View>>(null);
  useEscape(visible, () => {
    if (!dismissable || !onDismiss) return false;
    onDismiss();
  });
  useFocusHandoff(visible, shown, container, focusTextEntry);
  const revealed = useKeyboardReveal(shown, Boolean(focusTextEntry));
  if (!mounted) return null;
  const maxHeight = `calc(var(--nummo-viewport-height, 100dvh) - ${insets.top + spacing.lg * 2}px - ${bottomInsetCss(insets.bottom)})` as DimensionValue;
  // As in Paper's Material 3 dialog, the first block (title or content) keeps 24 dp from the top edge.
  const items = Children.toArray(children).filter((child) => child != null && typeof child !== 'boolean').map((child, index) =>
    index === 0 && isValidElement<{ style?: StyleProp<ViewStyle> }>(child)
      ? cloneElement(child as ReactElement<{ style?: StyleProp<ViewStyle> }>, { style: [{ marginTop: 24 }, child.props.style] })
      : child);
  return <ThemeProvider theme={modalTheme}>
    <View role="dialog" aria-label={label} aria-modal accessibilityLiveRegion="polite" pointerEvents={visible ? 'auto' : 'none'} style={StyleSheet.absoluteFill} testID={testID}>
      <Scrim visible={visible} shown={shown} color={theme.colors.backdrop} label={t('Chiudi')} onPress={dismissable ? onDismiss : undefined} />
      <View ref={container} pointerEvents="box-none" style={[styles.wrapper, { marginTop: insets.top, marginBottom: bottomInsetSpace(insets.bottom) }]}>
        {/* `imeCenter`: rides on the Android keyboard to its new centre (GlobalStyle). */}
        <View pointerEvents="box-none" {...{ dataSet: { imeCenter: 'true' } }}><Surface style={[{
          maxWidth: layout.maxForm, borderRadius: radius.dialog,
          backgroundColor: background, borderWidth: 1, borderColor: theme.colors.outline,
        }, style, {
          width: Math.max(0, width - insets.left - insets.right - spacing.lg * 2),
          alignSelf: 'center', marginHorizontal: 0, marginVertical: spacing.lg, maxHeight, justifyContent: 'flex-start',
          opacity: revealed ? 1 : 0, transform: [{ scale: revealed ? 1 : 0.92 }],
        }, shown ? surfaceEnter : surfaceExit]}>{items}</Surface></View>
      </View>
    </View>
  </ThemeProvider>;
}

// Scroll area of every dialog (replaces Paper's Dialog.ScrollArea, same layout: 24 dp sides, grows and shrinks, 24 dp
// below). No dividers at the edges (28 November, on request: cleaner GUI); the scrollbar only shows while scrolling.
function ScrollArea({ style, children, ...rest }: ComponentProps<typeof View>) {
  return <View {...rest} style={[scrollAreaStyles.container, style]}>{children}</View>;
}

const scrollAreaStyles = StyleSheet.create({
  container: { paddingHorizontal: 24, flexGrow: 1, flexShrink: 1, marginBottom: 24 },
});

const screenStyles = StyleSheet.create({
  body: { flex: 1, minHeight: 0, paddingTop: spacing.sm },
  sheetBody: { flexShrink: 1, minHeight: 0, paddingTop: spacing.sm },
  form: { flexShrink: 1, minHeight: 0 },
  formContent: { flexGrow: 1, gap: spacing.md },
  // Auto margin fills spare room when the content is short. Longer forms scroll through their final actions.
  // A column: each action as wide as the screen, Elimina above the confirmation.
  actions: { marginTop: 'auto', flexGrow: 0, flexWrap: 'nowrap', flexDirection: 'column', alignItems: 'stretch', gap: spacing.md },
  // Natural height whatever the dialog passed for its row layout: a `flex: 1` (equal halves in a row) in this column would mean
  // basis 0 and shrinkable, a zero-height box with the button spilling below the screen ("Scansiona", 24 November).
  full: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', alignSelf: 'stretch', alignItems: 'stretch', marginRight: 0, marginLeft: 0 },
  // From medium: the actions in one row, equal parts.
  actionsRow: { flexDirection: 'row', alignItems: 'stretch' },
  share: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, alignSelf: 'auto', alignItems: 'stretch', marginRight: 0, marginLeft: 0 },
});

const styles = StyleSheet.create({
  wrapper: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'center' },
});

export const AppDialog = Object.assign(AppDialogRoot, {
  Title: Dialog.Title, Content: Dialog.Content, ScrollArea,
  Actions: Dialog.Actions, Icon: Dialog.Icon,
});
