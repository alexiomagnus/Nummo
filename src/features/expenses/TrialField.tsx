import { StyleSheet, View } from 'react-native';
import { HelperText, Text } from 'react-native-paper';
import { DateField } from '../../components/DateField';
import { isValidDate } from '../../domain/expense';
import { civilToday } from '../../domain/policy';
import { maxFirstPaymentDate } from '../../domain/trial';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';

type Props = {
  firstPaymentDate: string; startDate: string; error?: string; disabled?: boolean; locked?: boolean;
  onChange: (patch: { firstPaymentDate: string }) => void;
};

// The trial of a saved series (a new one: RepeatOptions). It cannot be removed, so a title and the date. The date is canonical:
// no second persisted duration that could disagree with it.
export function TrialField({ firstPaymentDate, startDate, error, disabled, locked, onChange }: Props) {
  const { t } = useI18n();
  const dayAfterStart = isValidDate(startDate) ? new Date(Date.parse(startDate + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10) : civilToday();
  return <View style={styles.group}>
    <Text variant="titleSmall">{t('Prova gratuita')}</Text>
    <DateField name={t('Primo pagamento')} label={t('Primo pagamento')} value={firstPaymentDate} minDate={dayAfterStart} maxDate={maxFirstPaymentDate}
      error={Boolean(error)} disabled={disabled || locked} onChange={(value) => onChange({ firstPaymentDate: value || civilToday() })} />
    {locked && <Text variant="bodySmall">{t('La prova è terminata: la data del primo pagamento resta invariata.')}</Text>}
    {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
});
