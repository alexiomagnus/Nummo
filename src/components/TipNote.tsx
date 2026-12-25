import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { radius, spacing } from '../theme/tokens';
import { SvgIcon } from './SvgIcon';

// A tip at the foot of a page (Categorie, Fondi, Uscite): an icon and a line or two in the tonal colour. Nothing to press.
export function TipNote({ icon, text }: { icon: ComponentProps<typeof SvgIcon>['shape']; text: string }) {
  const { colors } = useTheme();
  return (
    <View role="note" style={[styles.root, { backgroundColor: colors.secondaryContainer }]}>
      <View aria-hidden style={styles.icon}><SvgIcon shape={icon} size={20} color={colors.onSecondaryContainer} /></View>
      <Text variant="bodyMedium" style={[styles.text, { color: colors.onSecondaryContainer }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.card },
  icon: { flexShrink: 0 },
  text: { flex: 1, minWidth: 0 },
});
