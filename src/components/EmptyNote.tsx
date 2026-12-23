import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { radius, spacing } from '../theme/tokens';
import { SvgIcon } from './SvgIcon';

// A page with nothing to list: the icon in a tinted circle and a centred line, on the page itself without a card (23 December, on
// request). With `text`, which says how the page fills up, the title takes the full text colour.
export function EmptyNote({ icon, title, text }: { icon: ComponentProps<typeof SvgIcon>['shape']; title: string; text?: string }) {
  const { colors } = useTheme();
  return (
    <View role="status" style={styles.root}>
      <View style={[styles.icon, { backgroundColor: colors.secondaryContainer }]}>
        <SvgIcon shape={icon} size={28} color={colors.onSecondaryContainer} />
      </View>
      <View style={styles.lines}>
        <Text variant={text ? 'titleLarge' : 'titleMedium'} style={[styles.centred, { color: text ? colors.onSurface : colors.onSurfaceVariant }]}>{title}</Text>
        {text && <Text variant="bodyLarge" style={[styles.centred, { color: colors.onSurfaceVariant }]}>{text}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl },
  icon: { width: 56, height: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  lines: { alignItems: 'center', gap: spacing.xs, maxWidth: 480 },
  centred: { textAlign: 'center' },
});
