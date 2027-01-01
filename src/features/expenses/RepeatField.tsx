import { useI18n } from '../../i18n/I18nProvider';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText } from 'react-native-paper';
import { FieldCard } from '../../components/ActionList';
import { Disclosure } from '../../components/Disclosure';
import { SwitchRow } from '../../components/SwitchRow';
import type { Recurrence } from '../../domain/recurrence';
import { spacing } from '../../theme/tokens';
import { FormSection } from './OpenChoices';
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

// The same choice with the frequencies in sight and no switch (wide windows): none chosen is no subscription, and pressing the chosen one
// takes it back (1 January 2027, on request: a tile "No" before).
export function RepeatTiles({ repeat, recurrence, error, disabled, onRepeatChange, onRecurrenceChange, children }: Props) {
  const { t } = useI18n();
  return <FormSection label={t("Abbonamento")} error={repeat ? error : undefined}>
    <RecurrencePicker value={repeat ? recurrence : ''} error={repeat && Boolean(error)} disabled={disabled} onChange={(chosen) => {
      const taken = repeat && chosen === recurrence;
      onRepeatChange(!taken);
      onRecurrenceChange(taken ? '' : chosen);
    }} />
    {/* The options keep the padding they have in the card: taken back, they line up with the tiles.
        A row apart from the frequencies, as from the fields below (1 January 2027, on request). */}
    <Disclosure grow gentle appear={false} open={repeat}><View style={styles.options}>{children}</View></Disclosure>
  </FormSection>;
}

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
  options: { marginHorizontal: -spacing.lg, paddingTop: spacing.sm },
  frequency: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  helper: { paddingHorizontal: 0 },
});
