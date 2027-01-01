import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { radius, spacing } from '../theme/tokens';
import { useInCard } from './ActionList';
import { fieldRowHeight } from './FieldRow';
import { M3Switch } from './M3Switch';
import { StateLayerPressable } from './StateLayerPressable';

type Props = { label: string; supporting?: string; value: boolean; disabled?: boolean; field?: boolean; onChange: (value: boolean) => void };

// Material 3 list item with a trailing switch: the whole row is the control (role switch, 56 dp). On a screen its hover layer is
// rounded; directly in a card of a group it is a flush band, clipped by the card's own corners (ActionList, `useInCard`).
// `field`: among the fields of a form, in their own box (1 January 2027, on request): as tall, with the quiet name of an empty field while it is off,
// and no hover layer, which the others do not have.
export function SwitchRow({ label, supporting, value, disabled, field = false, onChange }: Props) {
  const { colors } = useTheme();
  const flush = useInCard();
  return (
    <StateLayerPressable onPress={() => onChange(!value)} disabled={disabled} layerColor={field ? 'transparent' : colors.onSurface} radius={flush ? 0 : radius.control}
      style={[styles.row, field && styles.field, !flush && { backgroundColor: colors.background }]} accessibilityRole="switch" aria-checked={value} aria-disabled={disabled} accessibilityLabel={label}>
      <View style={styles.text}>
        <Text variant="bodyLarge" style={field && !value && { color: colors.onSurfaceVariant }}>{label}</Text>
        {supporting && <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{supporting}</Text>}
      </View>
      <M3Switch value={value} disabled={disabled} />
    </StateLayerPressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 56, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  // With the outline of the box, the height of the other fields.
  field: { minHeight: fieldRowHeight - 2 },
  text: { flex: 1 },
});
