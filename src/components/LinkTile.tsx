import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { radius, spacing } from '../theme/tokens';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon } from './SvgIcon';

// Secondary choice of the screens before access (mode choice, sign-in): an outlined tile, all of it the control, that shares a
// wrapping row with others. `end`: the icon that says what happens (a chevron, a download), none when it goes back. `link`: it leaves the app.
export function LinkTile({ icon, title, text, end, link = false, onPress }: { icon: string; title: string; text: string; end?: string; link?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tile, { borderColor: colors.outlineVariant }]}>
      <StateLayerPressable onPress={onPress} layerColor={colors.onSurface} radius={radius.dialog} accessibilityRole={link ? 'link' : 'button'}
        accessibilityLabel={`${title}. ${text}`} style={styles.tileRow}>
        <View style={[styles.tileIcon, { backgroundColor: colors.primaryContainer }]}><SvgIcon shape={icon} size={24} color={colors.onPrimaryContainer} /></View>
        <View style={styles.tileText}>
          <Text variant="titleMedium">{title}</Text>
          <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{text}</Text>
        </View>
        {end && <SvgIcon shape={end} size={24} color={colors.onSurfaceVariant} />}
      </StateLayerPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { flexGrow: 1, flexShrink: 1, flexBasis: 300, minWidth: 0, borderWidth: 1, borderRadius: radius.dialog },
  tileRow: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 80, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  tileIcon: { width: 44, height: 44, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  tileText: { flex: 1, minWidth: 0 },
});
