import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useI18n } from '../i18n/I18nProvider';
import { glassSurface } from '../theme/theme';
import { radius, spacing } from '../theme/tokens';
import { Button } from './Button';

// The page of a function switched off in Impostazioni → Funzionalità (27 December, on request): grey, still usable since its data stay, under a
// line that says so and switches it on again. The same boxes in both states, so nothing open is lost at the change.
export function FeaturePage({ on, note, onEnable, children }: { on: boolean; note: string; onEnable: () => void; children: ReactNode }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return <View style={styles.root}>
    {!on && <View role="note" style={[styles.note, glassSurface(colors)]}>
      <Text variant="bodyMedium" style={styles.text}>{note}</Text>
      <Button mode="contained-tonal" style={styles.pill} onPress={onEnable}>{t("Riattivali")}</Button>
    </View>}
    <View style={[styles.page, !on && styles.off]}>{children}</View>
  </View>;
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, gap: spacing.lg },
  note: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, borderRadius: radius.group, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0 },
  pill: { borderRadius: radius.pill },
  page: { flexGrow: 1 },
  off: { filter: 'grayscale(1)', opacity: 0.6 } as object,
});
