import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { glassSurface } from '../theme/theme';
import { radius, spacing } from '../theme/tokens';
import { Button } from './Button';
import { SvgIcon, iconShapes } from './SvgIcon';

// A page never used yet (Liste, and Fondi from 24 December, on request): what it is for and the button that creates the first item.
export function StartCard({ icon, title, text, action, disabled, onPress }: {
  icon: ComponentProps<typeof SvgIcon>['shape']; title: string; text: string; action: string; disabled?: boolean; onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.root, glassSurface(colors)]}>
      <SvgIcon shape={icon} size={32} color={colors.primary} />
      <Text variant="titleMedium">{title}</Text>
      <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{text}</Text>
      <Button mode="contained-tonal" disabled={disabled} onPress={onPress} icon={({ size, color }) => <SvgIcon shape={iconShapes.plus} size={size} color={color} />}>{action}</Button>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderRadius: radius.group, padding: spacing.xl, gap: spacing.sm, alignItems: 'flex-start' },
});
