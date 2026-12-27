import { useCallback, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { IconButton, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { ToggleRow } from '../../components/ActionList';
import { Button } from '../../components/Button';
import { Logo } from '../../components/Logo';
import { useEscape, useFocusHandoff, useOverlayMotion, usePresence } from '../../components/Overlay';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { androidNotifications } from '../../services/androidApp';
import { useInsets } from '../../theme/insets';
import { fadeTransition } from '../../theme/motion';
import { glassOf } from '../../theme/theme';
import { layout, motion, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { pushBlocked, pushFailed } from '../notifications/pushMessage';
import type { PushState } from '../notifications/usePushNotifications';
import { placeAtBottom, placeBeside, type Box, type Size } from './tourGeometry';
import { nextStep, tourSteps, type TourStep } from './tourSteps';

const welcome = -1;
const panelWidth = { welcome: 440, step: 340 } as const;
// Room between the target and its outline, and between the outline and the panel.
const outline = 4;
// More at the sides of the amount on phones: its figures reach the edges of their box, and the round ends of the pill would cut them.
const amountSides = 24;

// The element a step points at: marked with `data-tour` (components/tourMark.ts) and on screen. `aria-hidden` leaves out the startup
// cover, which draws a second navigation, and a bar that is going away.
function findTarget(step: TourStep): HTMLElement | null {
  for (const name of step.targets) {
    for (const node of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
      const { width, height } = node.getBoundingClientRect();
      if (width === 0 || height === 0 || node.closest('[aria-hidden="true"]')) continue;
      if (typeof node.checkVisibility === 'function' && !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      return node;
    }
  }
  return null;
}
const onScreen = (rect: DOMRect) => rect.top >= 0 && rect.left >= 0 && rect.bottom <= window.innerHeight + 0.5 && rect.right <= window.innerWidth + 0.5;

// "Attiva notifiche" of the welcome slide. The permission is asked only by the press; whatever the answer, the tour goes on.
function NotificationChoice({ push }: { push: PushState }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [asked, setAsked] = useState(false);
  const { support, status, failure, busy } = push;
  const muted = { color: colors.onSurfaceVariant };
  if (status === 'active') return (
    <View role="status" style={styles.active}>
      <SvgIcon shape={iconShapes.check} size={20} color={colors.primary} />
      <Text variant="bodyMedium" style={styles.flexible}>{t("Notifiche attive su questo dispositivo.")}</Text>
    </View>
  );
  const blocked = pushBlocked(support, status, androidNotifications() !== undefined);
  if (blocked) return <Text role="status" variant="bodyMedium" style={muted}>{t(blocked)}</Text>;
  const problem = pushFailed(failure) ?? (asked && !busy ? 'Permesso non concesso. Puoi attivarle quando vuoi dalle Impostazioni.' : null);
  return (
    <View style={styles.choice}>
      <Button mode="contained-tonal" style={styles.enable} loading={busy} disabled={busy || status === null} icon={({ size, color }) => <SvgIcon shape={iconShapes.bell} size={size} color={color} />}
        onPress={() => { void push.enable().then(() => setAsked(true)); }}>{t("Attiva notifiche")}</Button>
      <Text role="status" variant="bodySmall" style={muted}>{t(problem ?? 'Promemoria, riepiloghi e rinnovi. Puoi cambiare idea dalle Impostazioni.')}</Text>
    </View>
  );
}

// The welcome tour: a first slide with two choices, then a few steps that outline a part of the interface. On phones the panel sits at the
// bottom, or right above the outlined element when that is at the bottom; from medium up it goes beside it. It opens by itself only at the
// first start and again from Impostazioni. `onClose`: skipped or finished, the same for who keeps the memory of it.
export function WelcomeTour({ visible, onClose, push, showTips, onShowTips }: { visible: boolean; onClose: () => void; push: PushState; showTips: boolean; onShowTips: (show: boolean) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  const insets = useInsets();
  const { mounted, shown } = usePresence(visible, motion.short, useOverlayMotion());
  const container = useRef<ComponentRef<typeof View>>(null);
  // Paper's Portal mounts its children in a later commit: the measures wait for the real node.
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const layerRef = useCallback((node: unknown) => setLayer(node instanceof HTMLElement ? node : null), []);
  const [index, setIndex] = useState(welcome);
  const [view, setView] = useState<{ screen: Size; target: Box | null; present: readonly boolean[] } | null>(null);
  // Natural heights of the scrolling text and of the buttons: the panel's own height may be limited.
  const [body, setBody] = useState(0);
  const [footer, setFooter] = useState(0);
  const latest = useRef(onClose);
  latest.current = onClose;

  useLayoutEffect(() => { if (visible) setIndex(welcome); }, [visible]);
  useEscape(visible, onClose);
  useFocusHandoff(visible, shown, container);

  useLayoutEffect(() => {
    if (!visible || !layer) return undefined;
    const measure = () => {
      const present = tourSteps.map((step) => findTarget(step) !== null);
      const origin = layer.getBoundingClientRect();
      let target: Box | null = null;
      if (index !== welcome) {
        const node = findTarget(tourSteps[index]!);
        if (node && !onScreen(node.getBoundingClientRect())) node.scrollIntoView({ block: 'center' });
        const rect = node?.getBoundingClientRect();
        if (!rect || !onScreen(rect)) {
          // Nothing to point at (any more): on to the next one.
          const next = nextStep(index, 1, present);
          if (next === null) latest.current(); else setIndex(next);
          return;
        }
        const sides = compact && node?.dataset.tour === 'amount' ? amountSides : outline;
        const left = Math.max(0, rect.left - origin.left - sides), right = Math.min(origin.width, rect.right - origin.left + sides);
        target = { x: left, y: rect.top - origin.top - outline, width: right - left, height: rect.height + outline * 2 };
      }
      const next = { screen: { width: origin.width, height: origin.height }, target, present };
      setView((old) => JSON.stringify(old) === JSON.stringify(next) ? old : next);
    };
    measure();
    // Again once a page or the drawer has finished moving.
    const timer = setTimeout(measure, motion.long + 100);
    window.addEventListener('resize', measure);
    document.addEventListener('scroll', measure, true);
    return () => { clearTimeout(timer); window.removeEventListener('resize', measure); document.removeEventListener('scroll', measure, true); };
  }, [visible, layer, index, compact]);

  if (!mounted) return null;
  const step = index === welcome ? null : tourSteps[index]!;
  const present = view?.present ?? [];
  const move = (direction: 1 | -1) => {
    // What has the focus may go away with the slide (its two choices, "Indietro" on the first step): "Avanti" always stays.
    (container.current as unknown as HTMLElement | null)?.querySelector<HTMLElement>('[data-tour-next] button')?.focus({ preventScroll: true });
    const next = nextStep(index, direction, tourSteps.map((entry) => findTarget(entry) !== null));
    if (next === null) onClose(); else setIndex(next);
  };
  const last = nextStep(index, 1, present) === null;
  const screen = view?.screen ?? { width: 0, height: 0 };
  const margin = compact ? spacing.md : spacing.lg;
  const edges = { top: insets.top + margin, bottom: insets.bottom + margin, left: insets.left + margin, right: insets.right + margin };
  const available = Math.max(0, screen.width - edges.left - edges.right);
  const width = compact ? available : Math.min(step ? panelWidth.step : panelWidth.welcome, available);
  const target = step ? view?.target ?? null : null;
  const place = (compact ? placeAtBottom : placeBeside)(target, { width, height: body + footer + 2 }, screen, edges, spacing.md);
  const ready = shown && view !== null && body > 0 && footer > 0;
  const measured = (set: (height: number) => void) => ({ nativeEvent }: LayoutChangeEvent) => set(nativeEvent.layout.height);
  const title = step ? t(step.title) : t("Ti diamo il benvenuto in Nummo");
  return (
    <Portal>
      <View ref={layerRef as never} pointerEvents={visible ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, styles.layer, fadeTransition, { opacity: ready ? 1 : 0 }]}>
        {/* The outline's own shadow darkens the rest, so the element stays as it is. */}
        {target ? <View {...{ dataSet: { tourOutline: 'true' } }} pointerEvents="none" style={[styles.outline, compact && styles.outlineCompact, { left: target.x, top: target.y, width: target.width, height: target.height,
          borderColor: colors.primary, boxShadow: `0 0 0 9999px ${colors.backdrop}` } as ViewStyle]} />
          : <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.backdrop }]} />}
        <View ref={container} role="dialog" aria-modal aria-label={title} {...{ dataSet: { tourPanel: 'true' } }}
          style={[styles.panel, { left: place.left, top: place.top, width, maxHeight: place.maxHeight, backgroundColor: colors.elevation.level2, borderColor: glassOf(colors).glassBorder }]}>
          <ScrollView style={styles.scroll}>
            <View onLayout={measured(setBody)} style={styles.body} aria-live="polite">
              {!step && <Logo size={40} color={colors.primary} />}
              {step && <Text variant="labelMedium" style={{ color: colors.primary }}>
                {t("{p0} di {p1}", { p0: present.slice(0, index + 1).filter(Boolean).length, p1: present.filter(Boolean).length })}</Text>}
              <Text variant={step ? 'titleMedium' : 'headlineSmall'} accessibilityRole="header" aria-level={2} style={styles.title}>{title}</Text>
              <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>
                {step ? t(step.text) : t("Registra le spese di ogni giorno e scopri dove vanno i tuoi soldi.")}</Text>
              {!step && <>
                <NotificationChoice push={push} />
                <View style={[styles.tips, { borderColor: colors.outlineVariant }]}>
                  <ToggleRow icon={iconShapes.info} title={t("Suggerimenti nell’app")} subtitle={t("I riquadri informativi nelle pagine.")} value={showTips} onChange={onShowTips} />
                </View>
              </>}
            </View>
          </ScrollView>
          {/* Outside the scrolling text: "Salta" is always in sight. */}
          <View onLayout={measured(setFooter)} style={styles.footer}>
            <Button mode="text" compact onPress={onClose}>{t("Salta")}</Button>
            <View style={styles.flexible} />
            {step && <IconButton size={24} style={styles.back} accessibilityLabel={t("Indietro")} onPress={() => move(-1)}
              icon={({ size, color }) => <SvgIcon shape={iconShapes.chevronLeft} size={size} color={color} />} />}
            <View {...{ dataSet: { tourNext: 'true' } }}>
              <Button mode="contained" style={styles.next} onPress={() => move(1)}>{!step ? t("Inizia il tour") : last ? t("Fine") : t("Avanti")}</Button>
            </View>
          </View>
        </View>
      </View>
    </Portal>
  );
}

const styles = StyleSheet.create({
  layer: { overflow: 'hidden' },
  outline: { position: 'absolute', borderWidth: 2, borderRadius: radius.control },
  // Phones: a pill (a circle on the round buttons), like the navigation bar it mostly points at (27 December, on request).
  outlineCompact: { borderRadius: radius.pill },
  panel: { position: 'absolute', borderWidth: 1, borderRadius: radius.dialog, overflow: 'hidden' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { gap: spacing.sm, padding: spacing.xl, paddingBottom: spacing.sm },
  title: { fontWeight: '700' },
  choice: { gap: spacing.sm, marginTop: spacing.sm },
  enable: { borderRadius: radius.pill },
  active: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  flexible: { flex: 1, minWidth: 0 },
  tips: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden', marginTop: spacing.sm },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 0, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg },
  back: { margin: 0, width: layout.minTouch, height: layout.minTouch },
  next: { borderRadius: radius.pill },
});
