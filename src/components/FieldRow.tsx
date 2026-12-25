import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { glassSurface } from '../theme/theme';
import { radius, spacing } from '../theme/tokens';
import { SvgIcon, iconShapes } from './SvgIcon';

export const fieldRowHeight = 52;

// The box of a row of Nuova spesa: the surface and the quiet edge of the app's cards (25 December, on request: the outline of the text fields was too bright). The test ID is the one of Paper's outline: the keyboard focus of GlobalStyle colours both.
export function FieldBox({ error = false, focused = false, disabled = false, children, style }: { error?: boolean; focused?: boolean; disabled?: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View testID="text-input-outline" style={[styles.box, glassSurface(colors), (error || focused) && { borderColor: error ? colors.error : colors.primary },
      // Drawn inside, so nothing moves.
      focused && ({ boxShadow: `inset 0 0 0 1px ${error ? colors.error : colors.primary}` } as object), disabled && styles.disabled, style]}>{children}</View>
  );
}

function FieldLabel({ children, error = false }: { children: string; error?: boolean }) {
  const { colors } = useTheme();
  return <Text variant="bodyLarge" style={{ color: error ? colors.error : colors.onSurfaceVariant }}>{children}</Text>;
}

// A choice on one line (Nuova spesa, 25 December, on request, after a drawing): the name on the left, the value on the right. Once something
// is `chosen` the name goes and the choice takes its place, like the text rows (25 December, on request). Only the look: DateField and SelectField put it inside their own button.
export function FieldRow({ label, value, icon, arrow = false, chosen = false, error, disabled }: { label: string; value: string; chosen?: boolean; icon?: ReactNode; arrow?: boolean; error?: boolean; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <FieldBox error={error} disabled={disabled} style={styles.row}>
      {!chosen && <FieldLabel error={error}>{label}</FieldLabel>}
      <View style={[styles.value, chosen && styles.chosen]}>
        {icon}
        <Text variant="bodyLarge" numberOfLines={1} style={[styles.text, chosen && styles.chosenText]}>{value}</Text>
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
  chosen: { justifyContent: 'flex-start' },
  // The arrow stays at the right edge.
  chosenText: { flexGrow: 1 },
});
