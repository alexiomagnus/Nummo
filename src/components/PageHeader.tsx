import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useI18n } from '../i18n/I18nProvider';
import { layout, radius, spacing } from '../theme/tokens';
import { useSizeClass, useWindowWidth } from '../theme/useSizeClass';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

// One h1 per screen; the top app bar only carries branding. `action` is a secondary,
// screen-level action aligned to the title row. No subtitle: the title says it.
// On a phone a long title (e.g. "Archiviazione e backup") is set smaller, so that it does not take most of the screen;
// On the narrowest windows (320 px, or a desktop at 400% zoom) also a middling one, or "Fatto" beside it is cut off.
// `small` asks for that size anyway. `onBack`: an arrow before a smaller title, in place of "Fatto" (Esercenti, 25 December, on request).
export function PageHeader({ title, action, style, small = false, onBack }: { title: string; onBack?: () => void; small?: boolean; action?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  const long = title.length > (useWindowWidth() < 360 ? 10 : 16);
  return (
    <View style={[styles.header, onBack && styles.headerBack, style]}>
      {onBack && <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} accessibilityRole="button" accessibilityLabel={t("Indietro")} onPress={onBack} style={styles.back}>
        <SvgIcon shape={iconShapes.arrowLeft} size={24} color={colors.onSurface} />
      </StateLayerPressable>}
      <Text variant="headlineMedium" style={[styles.title, (small || (compact && long)) && styles.longTitle, onBack && styles.backTitle]} accessibilityRole="header" aria-level={1}>{title}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 34, lineHeight: 42, fontWeight: '700', letterSpacing: -0.3, flexShrink: 1 },
  longTitle: { fontSize: 26, lineHeight: 32 },
  backTitle: { fontSize: 24, lineHeight: 32, fontWeight: '600' },
  headerBack: { justifyContent: 'flex-start', gap: spacing.xs },
  // The arrow, not its touch target, lines up with the page.
  back: { width: layout.minTouch, height: layout.minTouch, marginLeft: -spacing.md, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 48 },
});
