import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing } from '../../theme/tokens';

// What tells a synced group from a personal one (1 January 2027, chosen among six drawings): the cloud and the word, beside or under the name.
export function SyncedBadge() {
  const { t } = useI18n();
  const { colors } = useTheme();
  return <View style={[styles.badge, { backgroundColor: colors.primaryContainer }]}>
    <SvgIcon shape={iconShapes.cloud} size={14} color={colors.onPrimaryContainer} />
    <Text variant="labelMedium" style={{ color: colors.onPrimaryContainer }}>{t("Sincronizzato")}</Text>
  </View>;
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
});
