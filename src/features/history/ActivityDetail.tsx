import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { listRowStyles } from '../../components/ListRow';
import { SvgIcon } from '../../components/SvgIcon';
import { radius, spacing } from '../../theme/tokens';
import { useHeroIconEntry } from './DetailScreen';

export function ActivitySummary({ icon, title, amount, children }: {
  icon: string; title: string; amount: string; children: ReactNode;
}) {
  const { colors } = useTheme();
  const { tile, glyph } = useHeroIconEntry();
  const ink = { color: colors.onPrimaryContainer };
  return <View style={[styles.hero, { backgroundColor: colors.primaryContainer }]}>
    <View ref={tile} style={[styles.tile, { backgroundColor: colors.primary }]}>
      <View ref={glyph}><SvgIcon shape={icon} size={32} color={colors.onPrimary} /></View>
    </View>
    <Text variant="headlineSmall" accessibilityRole="header" aria-level={1} style={[styles.center, ink]}>{title}</Text>
    <Text variant="displaySmall" style={[styles.center, styles.total, ink]}>{amount}</Text>
    <Text variant="bodyLarge" style={[styles.center, styles.caption, ink]}>{children}</Text>
  </View>;
}

export function ActivityRow({ icon, title, amount, children }: {
  icon?: ReactNode; title: string; amount: string; children: ReactNode;
}) {
  return <View role="listitem">
    <View style={styles.row}>
      {icon && <View aria-hidden style={styles.rowIcon}>{icon}</View>}
      <View style={styles.text}>
        <Text variant="titleMedium" numberOfLines={2} style={styles.strong}>{title}</Text>
        {children}
      </View>
      <Text variant="titleLarge" style={listRowStyles.amount}>{amount}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: spacing.sm, borderRadius: radius.group, paddingVertical: spacing.xl, paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  tile: { width: 64, height: 64, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  center: { textAlign: 'center' },
  total: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  caption: { opacity: 0.85, textTransform: 'capitalize' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 64, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  rowIcon: { width: 28, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  strong: { fontWeight: '600' },
});
