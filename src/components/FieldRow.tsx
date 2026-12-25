import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { radius, spacing } from '../theme/tokens';
import { SvgIcon, iconShapes } from './SvgIcon';

export const fieldRowHeight = 52;

// The outlined box of a row of Nuova spesa. The test ID is the one of Paper's outline: the keyboard focus of GlobalStyle colours both.
export function FieldBox({ error = false, focused = false, disabled = false, children, style }: { error?: boolean; focused?: boolean; disabled?: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View testID="text-input-outline" style={[styles.box, { backgroundColor: colors.background, borderColor: error ? colors.error : focused ? colors.primary : colors.outline },
      // Drawn inside, so nothing moves.
      focused && ({ boxShadow: `inset 0 0 0 1px ${error ? colors.error : colors.primary}` } as object), disabled && styles.disabled, style]}>{children}</View>
  );
}

export function FieldLabel({ children, error = false }: { children: string; error?: boolean }) {
  const { colors } = useTheme();
  return <Text variant="bodyLarge" style={{ color: error ? colors.error : colors.onSurfaceVariant }}>{children}</Text>;
}

// A choice on one line (Nuova spesa, 25 December, on request, after a drawing): the name on the left, the value on the right. Only the
// look: DateField and SelectField put it inside their own button.
export function FieldRow({ label, value, icon, arrow = false, error, disabled }: { label: string; value: string; icon?: ReactNode; arrow?: boolean; error?: boolean; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <FieldBox error={error} disabled={disabled} style={styles.row}>
      <FieldLabel error={error}>{label}</FieldLabel>
      <View style={styles.value}>
        {icon}
        <Text variant="bodyLarge" numberOfLines={1} style={styles.text}>{value}</Text>
        {arrow && <SvgIcon shape={iconShapes.chevronDown} size={18} color={colors.onSurface} />}
      </View>
    </FieldBox>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: fieldRowHeight, borderWidth: 1, borderRadius: radius.input },
  disabled: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingHorizontal: spacing.lg },
  value: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.sm },
  text: { flexShrink: 1, minWidth: 0 },
});
