import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { glassSurface } from '../theme/theme';
import { radius, spacing } from '../theme/tokens';
import { SnowPile } from './SnowPile';
import { SvgIcon } from './SvgIcon';

// A page never used yet (Liste, and Fondi from 24 December, on request): what it is for. The AddCard under
// it creates the first item (25 December: it had a button of its own).
export function StartCard({ icon, title, text }: {
  icon: ComponentProps<typeof SvgIcon>['shape']; title: string; text: string;
}) {
  const { colors } = useTheme();
  return (
    <View>
    <View style={[styles.root, glassSurface(colors)]}>
      <SvgIcon shape={icon} size={32} color={colors.primary} />
      <Text variant="titleMedium">{title}</Text>
      <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{text}</Text>
    </View>
    <SnowPile radius={radius.group} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderRadius: radius.group, padding: spacing.xl, gap: spacing.sm, alignItems: 'flex-start' },
});
