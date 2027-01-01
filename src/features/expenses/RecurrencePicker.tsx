import { useI18n } from '../../i18n/I18nProvider';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { recurrenceLabels, recurrences, type Recurrence } from '../../domain/recurrence';

// Short visible labels (one line even with three segments on a phone); the accessible name stays "Settimanale"…
const shortLabels: Record<Recurrence, string> = { weekly: 'Settimana', monthly: 'Mese', yearly: 'Anno' };

// `onNone`: a first tile "No", chosen while `none` (Nuova spesa on wide windows, without the switch).
type Props = { none?: boolean; onNone?: () => void; value: Recurrence | ''; error?: boolean; disabled?: boolean; onChange: (value: Recurrence) => void };

// Frequency of a recurring expense: weekly / monthly / yearly as a Material 3 segmented button.
export function RecurrencePicker({ none = false, onNone, value, error, disabled, onChange }: Props) {
  const { t } = useI18n();
  return <SegmentedButtons label={t("Ricorrenza")} value={none ? 'none' : value} error={error} disabled={disabled} onChange={(chosen) => { if (chosen === 'none') onNone?.(); else onChange(chosen); }}
    options={[...(onNone ? [{ value: 'none' as const, label: t("No"), accessibilityLabel: t("Nessun abbonamento") }] : []), ...recurrences.map((recurrence) => ({ value: recurrence, label: t(shortLabels[recurrence]), accessibilityLabel: t(recurrenceLabels[recurrence]) }))]} />;
}
