import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useI18n } from '../i18n/I18nProvider';
import { layout, radius, spacing } from '../theme/tokens';
import { StateLayerPressable } from './StateLayerPressable';
import { SvgIcon, iconShapes } from './SvgIcon';

// The header of a page inside another one (a trip, the guide and the legal texts, "Collega il tuo Firebase", a game of the easter egg): the arrow back, then the title.
export function BackHeader({ title, onBack, disabled, action }: { title: string; onBack: () => void; disabled?: boolean; action?: ReactNode }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <View style={styles.header}>
      <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} accessibilityRole="button" accessibilityLabel={t("Indietro")} disabled={disabled} onPress={onBack} style={styles.back}>
        <SvgIcon shape={iconShapes.arrowLeft} size={24} color={colors.onSurface} />
      </StateLayerPressable>
      <Text variant="headlineMedium" accessibilityRole="header" aria-level={1} style={styles.title}>{title}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 48 },
  back: { width: layout.minTouch, height: layout.minTouch, marginLeft: -spacing.md, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, minWidth: 0, fontWeight: '700' },
});
