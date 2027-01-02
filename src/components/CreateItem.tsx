import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { glassSurface } from '../theme/theme';
import { radius, spacing } from '../theme/tokens';
import { Button } from './Button';
import { EmptyNote } from './EmptyNote';
import { screenActionStyles } from './screenActions';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

// Creating an item in Liste, Fondi, Viaggi and Condivise (2 January 2027, on request, chosen among six drawings, after a coloured card at the
// head of the list and, before it, a dashed one at its end). `CreateRow`: a row like the others, last of the active ones, told apart by its
// plus; in their `role="list"`, as a `data-glass-item`, it takes the corners of its place in the group.
export function CreateRow({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <View role="listitem" {...{ dataSet: { glassItem: 'true' } }} style={[styles.row, glassSurface(colors)]}>
      <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" accessibilityLabel={label} aria-haspopup="dialog" disabled={disabled} onPress={onPress} style={styles.press}>
        <CreateMark />
        <Text variant="titleMedium" style={styles.grow}>{label}</Text>
      </StateLayerPressable>
    </View>
  );
}

// A page without active items: the invitation in the middle takes the place of the row.
export function CreateFirst({ icon, title, text, action, disabled, onPress }: { icon: string; title: string; text: string; action: string; disabled?: boolean; onPress: () => void }) {
  return <EmptyNote icon={icon} title={title} text={text} action={<Button mode="contained" disabled={disabled} onPress={onPress} style={styles.button} labelStyle={screenActionStyles.label}
    icon={({ color }) => <SvgIcon shape={iconShapes.plus} size={22} color={color} />}>{action}</Button>} />;
}

// The archived items, last row of the same group: a tap shows their cards under it.
export function ArchiveRow({ title, text, open, onPress }: { title: string; text: string; open: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <View role="listitem" {...{ dataSet: { glassItem: 'true' } }} style={[styles.row, glassSurface(colors)]}>
      <StateLayerPressable layerColor={colors.onSurface} role="button" aria-expanded={open} accessibilityLabel={`${title}, ${text}`} onPress={onPress} style={styles.press}>
        <View style={[styles.avatar, { backgroundColor: colors.surfaceVariant }]}><SvgIcon shape={iconShapes.archive} size={22} color={colors.onSurfaceVariant} /></View>
        <View style={styles.grow}>
          <Text variant="titleMedium">{title}</Text>
          <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{text}</Text>
        </View>
        <SvgIcon shape={open ? iconShapes.chevronUp : iconShapes.chevronDown} size={24} color={colors.onSurfaceVariant} />
      </StateLayerPressable>
    </View>
  );
}

// The filled plus of everything that creates an item, also in the tiles of Categorie, Templates and the people of a group.
export function CreateMark() {
  const { colors } = useTheme();
  return <View aria-hidden style={[styles.avatar, { backgroundColor: colors.primary }]}><SvgIcon shape={iconShapes.plus} size={24} color={colors.onPrimary} /></View>;
}

const styles = StyleSheet.create({
  button: { borderRadius: radius.pill },
  row: { borderRadius: radius.group, overflow: 'hidden' },
  press: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 72, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, minWidth: 0 },
});
