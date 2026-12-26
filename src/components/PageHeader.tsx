import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { spacing } from '../theme/tokens';
import { useSizeClass, useWindowWidth } from '../theme/useSizeClass';

// One h1 per screen; the top app bar only carries branding. `action` is a secondary,
// screen-level action aligned to the title row. No subtitle: the title says it.
// On a phone a long title (e.g. "Archiviazione e backup") is set smaller, so that it does not take most of the screen;
// On the narrowest windows (320 px, or a desktop at 400% zoom) also a middling one, or "Fatto" beside it is cut off.
// `small` asks for that size anyway.
export function PageHeader({ title, action, style, small = false }: { title: string; small?: boolean; action?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const compact = useSizeClass() === 'compact';
  const long = title.length > (useWindowWidth() < 360 ? 10 : 16);
  return (
    <View style={[styles.header, style]}>
      <Text variant="headlineMedium" style={[styles.title, (small || (compact && long)) && styles.longTitle]} accessibilityRole="header" aria-level={1}>{title}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 34, lineHeight: 42, fontWeight: '700', letterSpacing: -0.3, flexShrink: 1 },
  longTitle: { fontSize: 26, lineHeight: 32 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 48 },
});
