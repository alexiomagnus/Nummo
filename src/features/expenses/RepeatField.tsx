import { useI18n } from '../../i18n/I18nProvider';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText } from 'react-native-paper';
import { ListGroup } from '../../components/ActionList';
import { Disclosure } from '../../components/Disclosure';
import { SwitchRow } from '../../components/SwitchRow';
import type { Recurrence } from '../../domain/recurrence';
import { spacing } from '../../theme/tokens';
import { RecurrencePicker } from './RecurrencePicker';

type Props = {
  repeat: boolean;
  recurrence: Recurrence | '';
  error?: string;
  disabled?: boolean;
  onRepeatChange: (repeat: boolean) => void;
  onRecurrenceChange: (recurrence: Recurrence) => void;
  // Further option groups of a series (free trial, promotional price), shown under the frequency while repeating.
  children?: ReactNode;
};

export function RepeatField({ repeat, recurrence, error, disabled, onRepeatChange, onRecurrenceChange, children }: Props) {
  const { t } = useI18n();
  return (
    <View style={styles.section} role="group" aria-label={t("Pagamento ricorrente")}>
      <ListGroup>
        <View>
          <SwitchRow label={t("Abbonamento")} value={repeat} disabled={disabled} onChange={onRepeatChange} />
          <Disclosure open={repeat} style={styles.frequency}>
            <RecurrencePicker value={recurrence} error={Boolean(error)} disabled={disabled} onChange={onRecurrenceChange} />
            {error && <HelperText type="error" accessibilityRole="alert" style={styles.helper}>{t(error)}</HelperText>}
          </Disclosure>
        </View>
      </ListGroup>
      <Disclosure open={repeat} style={styles.section}>{children}</Disclosure>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  frequency: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  helper: { paddingHorizontal: 0 },
});
