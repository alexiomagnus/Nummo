import { useI18n } from '../../i18n/I18nProvider';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText } from 'react-native-paper';
import { FieldCard } from '../../components/ActionList';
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
  onRecurrenceChange: (recurrence: Recurrence | '') => void;
  // Free trial and promotional price, under the frequency while repeating.
  children?: ReactNode;
};

// One card for the whole subscription (1 January 2027, chosen among six drawings; three cards before).
export function RepeatField({ repeat, recurrence, error, disabled, onRepeatChange, onRecurrenceChange, children }: Props) {
  const { t } = useI18n();
  return (
    <View role="group" aria-label={t("Pagamento ricorrente")}>
      <FieldCard>
        <SwitchRow field label={t("Abbonamento")} value={repeat} disabled={disabled} onChange={onRepeatChange} />
        <Disclosure grow gentle appear={false} open={repeat}>
          <View style={styles.frequency}>
            {/* Pressing the chosen frequency takes it back (25 December, on request). */}
            <RecurrencePicker value={recurrence} error={Boolean(error)} disabled={disabled} onChange={(chosen) => onRecurrenceChange(chosen === recurrence ? '' : chosen)} />
            {error && <HelperText type="error" accessibilityRole="alert" style={styles.helper}>{t(error)}</HelperText>}
          </View>
          {children}
        </Disclosure>
      </FieldCard>
    </View>
  );
}

const styles = StyleSheet.create({
  frequency: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  helper: { paddingHorizontal: 0 },
});
