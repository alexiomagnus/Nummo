import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { CreatorCredit } from '../../components/CreatorCredit';
import { useI18n } from '../../i18n/I18nProvider';
import { useSizeClass } from '../../theme/useSizeClass';
import type { PublicPage } from './SignIn';

// The foot of the screens before the access (mode choice and sign-in): the credit on the left, the terms and the privacy notice on the
// right (27 December, on request). On phones two centred lines, since the open credit would not fit beside the links.
export function PublicFooter({ onOpen }: { onOpen: (page: PublicPage) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  return (
    <View style={compact ? styles.stacked : styles.row}>
      {!compact && <CreatorCredit />}
      <View style={styles.links}>
        <Button mode="text" compact textColor={colors.onSurfaceVariant} onPress={() => onOpen('terms')}>{t("Termini di utilizzo")}</Button>
        <Button mode="text" compact textColor={colors.onSurfaceVariant} onPress={() => onOpen('privacy')}>{t("Privacy")}</Button>
      </View>
      {compact && <CreatorCredit />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stacked: { alignItems: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
});
