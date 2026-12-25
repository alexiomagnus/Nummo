import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Button, compactIconPadding } from './Button';
import { SvgIcon, iconShapes } from './SvgIcon';
import { layout, spacing } from '../theme/tokens';
import { useSizeClass } from '../theme/useSizeClass';

// One h1 per screen; the top app bar only carries branding. `action` is a secondary,
// screen-level action aligned to the title row. The title says it all: `subtitle` only for a count and a hint (Templates, 25 December, on request).
// On a phone a long title (e.g. "Archiviazione e backup") is set smaller, so that it does not take most of the screen;
// `small` asks for that size anyway.
export function PageHeader({ title, subtitle, action, style, small = false }: { title: string; subtitle?: string; small?: boolean; action?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const compact = useSizeClass() === 'compact';
  const { colors } = useTheme();
  const heading = <Text variant="headlineMedium" style={[styles.title, (small || (compact && title.length > 16)) && styles.longTitle]} accessibilityRole="header" aria-level={1}>{title}</Text>;
  return (
    <View style={[styles.header, style]}>
      {subtitle === undefined ? heading : <View style={styles.titles}>
        {heading}
        <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{subtitle}</Text>
      </View>}
      {action}
    </View>
  );
}

// "Nuova lista" and "Nuovo fondo" on the title row, at every size (balanced compact padding on phones); the title wraps before the
// button shrinks, so nothing overflows at 320 px.
export function HeaderCreateButton({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  const compact = useSizeClass() === 'compact';
  return (
    <Button mode="contained" compact={compact} disabled={disabled} style={styles.create} contentStyle={compact ? [compactIconPadding.roomy.content, styles.createContent] : styles.createContent}
      labelStyle={compact ? [compactIconPadding.roomy.label, styles.createLabel] : styles.createLabel} onPress={onPress} accessibilityLabel={label}
      icon={({ size, color }) => <SvgIcon shape={iconShapes.plus} size={size} color={color} />}>{label}</Button>
  );
}

const styles = StyleSheet.create({
  create: { flexShrink: 0 },
  // A little larger than the standard button (every width): 52 dp, 15/600 label (between the standard 48 dp and "Salva").
  createContent: { minHeight: layout.minTouch },
  createLabel: { fontSize: 15, fontWeight: '600', letterSpacing: 0.1 },
  titles: { flexShrink: 1, minWidth: 0 },
  title: { fontSize: 34, lineHeight: 42, fontWeight: '700', letterSpacing: -0.3, flexShrink: 1 },
  longTitle: { fontSize: 26, lineHeight: 32 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 48 },
});
