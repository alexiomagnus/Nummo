import { useI18n } from '../i18n/I18nProvider';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { transitions } from '../theme/motion';
import { dialogColor } from '../theme/theme';
import { motion, radius, spacing } from '../theme/tokens';
import { useSizeClass } from '../theme/useSizeClass';
import { useOverlayMotion, usePresence } from './Overlay';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

// `success`: something was done; `info`: something to know; `error`: it was not done.
export type NoticeTone = 'success' | 'info' | 'error';
// One action beside the message ("Annulla" after hiding a tip); its label is already in the language of the interface.
export type NoticeAction = { label: string; onPress: () => void };
export type Notify = (message: string, tone?: NoticeTone, action?: NoticeAction) => void;
const SnackbarContext = createContext<Notify>(() => {});
export const useSnackbar = (): Notify => useContext(SnackbarContext);

// 5 s (user's request, 22 November: 3 s since 17 November, then 4 s the same day; still within the 4–10 s of Material 3);
// the cross dismisses earlier.
const noticeDuration = 5000;

const enter = transitions([['opacity', motion.short], ['transform', motion.long, motion.enter]]);
const leave = transitions([['opacity', motion.short], ['transform', motion.short, motion.exitEasing]]);

// Transient notifications. `bottomOffset` keeps them above the navigation bar. A small centred card in the colours of the app's
// panels (on desktop in the bottom corner: in the centre it covered the middle of the full-width buttons, 25 December), as wide as its text, with an icon for its tone and a cross (24 December, on request: Paper's white bar matched nothing).
export function SnackbarProvider({ bottomOffset, children }: { bottomOffset: number; children: ReactNode }) {
  const [notice, setNotice] = useState<{ message: string; tone: NoticeTone; action?: NoticeAction; id: number } | null>(null);
  const [visible, setVisible] = useState(false);
  const notify = useCallback<Notify>((message, tone = 'success', action) => {
    setNotice((previous) => ({ message, tone, action, id: (previous?.id ?? 0) + 1 }));
    setVisible(true);
  }, []);
  const id = notice?.id;
  useEffect(() => {
    if (!visible) return undefined;
    const timer = setTimeout(() => setVisible(false), noticeDuration);
    return () => clearTimeout(timer);
  }, [visible, id]);
  const corner = useSizeClass() === 'expanded';
  const root = typeof document === 'undefined' ? null : document.getElementById('root');
  return (
    <SnackbarContext.Provider value={notify}>
      {children}
      {/* Screens and their exit copies can open after a message is shown. Keep the notification above both. */}
      {root && notice && createPortal(
        <View pointerEvents="box-none" style={[styles.layer, corner && styles.corner, { paddingBottom: bottomOffset + spacing.lg }]}>
          <Notice key={notice.id} message={notice.message} tone={notice.tone} action={notice.action} visible={visible} onClose={() => setVisible(false)} />
        </View>,
        root,
      )}
    </SnackbarContext.Provider>
  );
}

function Notice({ message, tone, action, visible, onClose }: { message: string; tone: NoticeTone; action?: NoticeAction; visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { mounted, shown } = usePresence(visible, motion.short, useOverlayMotion());
  if (!mounted) return null;
  const [fill, ink, shape] = tone === 'error' ? [colors.errorContainer, colors.onErrorContainer, iconShapes.alert]
    : tone === 'info' ? [colors.secondaryContainer, colors.onSecondaryContainer, iconShapes.info]
      : [colors.primaryContainer, colors.onPrimaryContainer, iconShapes.check];
  return (
    <View role={tone === 'error' ? 'alert' : 'status'} {...{ dataSet: { notice: tone } }} pointerEvents={visible ? 'auto' : 'none'}
      style={[styles.card, { backgroundColor: dialogColor(colors), borderColor: colors.outlineVariant },
        { opacity: shown ? 1 : 0, transform: [{ translateY: shown ? 0 : 16 }, { scale: shown ? 1 : 0.96 }] }, shown ? enter : leave]}>
      <View style={[styles.icon, { backgroundColor: fill }]}><SvgIcon shape={shape} size={20} color={ink} /></View>
      <Text variant="bodyMedium" style={[styles.text, { color: colors.onSurface }]}>{t(message)}</Text>
      {action && <StateLayerPressable layerColor={colors.primary} radius={radius.pill} accessibilityRole="button" accessibilityLabel={action.label}
        onPress={() => { onClose(); action.onPress(); }} style={styles.action}>
        <Text variant="labelLarge" style={{ color: colors.primary, fontWeight: '700' }}>{action.label}</Text>
      </StateLayerPressable>}
      <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} accessibilityRole="button" accessibilityLabel={t("Chiudi")} onPress={onClose} style={styles.close}>
        <SvgIcon shape={iconShapes.close} size={20} color={colors.onSurfaceVariant} />
      </StateLayerPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 1100, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: spacing.lg },
  corner: { alignItems: 'flex-end', paddingHorizontal: spacing.xl },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, maxWidth: 480, minHeight: 56, borderRadius: radius.group, borderWidth: 1,
    paddingVertical: spacing.xs, paddingLeft: spacing.md, paddingRight: spacing.xs, boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)' } as ViewStyle,
  icon: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  text: { flexShrink: 1, minWidth: 0, paddingVertical: spacing.sm, fontWeight: '500' },
  action: { minHeight: 44, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});
