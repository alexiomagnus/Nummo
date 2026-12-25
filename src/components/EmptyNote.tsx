import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { radius, spacing } from '../theme/tokens';
import { SvgIcon } from './SvgIcon';

// A page with nothing to list: the icon in a tinted circle and a centred line, on the page itself without a card (23 December, on
// request). With `text`, which says how the page fills up, the title takes the full text colour. With `action`, the button that
// fills it, the icon sits in a larger rounded tile (Esercenti, 25 December, on request).
export function EmptyNote({ icon, title, text, action }: { icon: ComponentProps<typeof SvgIcon>['shape']; title: string; text?: string; action?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.root, action !== undefined && styles.rootAction]}>
      <View style={[styles.icon, action !== undefined && styles.tile, { backgroundColor: colors.secondaryContainer }]}>
        <SvgIcon shape={icon} size={action !== undefined ? 36 : 28} color={colors.onSecondaryContainer} />
      </View>
      <View role="status" style={[styles.lines, action !== undefined && styles.linesAction]}>
        <Text variant={text ? 'titleLarge' : 'titleMedium'} style={[styles.centred, action !== undefined && styles.titleAction, { color: text ? colors.onSurface : colors.onSurfaceVariant }]}>{title}</Text>
        {text && <Text variant="bodyLarge" style={[styles.centred, { color: colors.onSurfaceVariant }]}>{text}</Text>}
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl },
  icon: { width: 56, height: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  rootAction: { gap: spacing.lg, paddingVertical: spacing.xxxl },
  tile: { width: 80, height: 80, borderRadius: radius.group },
  linesAction: { maxWidth: 320 },
  titleAction: { fontWeight: '600' },
  lines: { alignItems: 'center', gap: spacing.xs, maxWidth: 480 },
  centred: { textAlign: 'center' },
});
