import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { ConfirmButton, dialogActionsRow, useDangerColors } from '../../components/Button';
import { DateField } from '../../components/DateField';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { paymentsRemoved, type SubscriptionSummary } from '../../domain/history';
import { applyReactivation, reactivationMinDate } from '../../domain/reactivation';
import { setStatus, statusChangeProblem, type SubscriptionStatus } from '../../domain/subscription';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';

type Props = {
  summary: SubscriptionSummary;
  // The status being set: a cancellation (today or a past day) or a reactivation (any day from the last change to today).
  status: Extract<SubscriptionStatus, 'active' | 'cancelled'>;
  today: string;
  // Writes the new schedule as of `from`; resolves true when the server confirmed it.
  // `restart` (reactivation only): the chosen day is the first payment of a new calendar.
  onConfirm: (from: string, restart: boolean) => Promise<boolean>;
  close: () => void;
};

type When = 'today' | 'date';
const previewLimit = 5;

// "From when?" for a cancellation, or the day of a reactivation. Today is the normal case; a past date corrects a pause or cancellation that
// was forgotten: the payments dated after it stop being counted, and the dialog lists them before anything is saved.
// Earlier changes are never touched, so the date cannot precede the last one (nor the start of the subscription).
export function StatusDialog({ summary, status, today, onConfirm, close }: Props) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const danger = useDangerColors();
  const { entry } = summary;
  const changes = entry.status_changes ?? [];
  const resume = status === 'active';
  const [restart, setRestart] = useState(() => resume && reactivationMinDate(entry, true) <= today);
  const minDate = resume ? reactivationMinDate(entry, restart)
    : [entry.expense_date, changes[changes.length - 1]?.date ?? ''].reduce((a, b) => (b > a ? b : a));
  const [when, setWhen] = useState<When>('today');
  const [date, setDate] = useState(today);
  const effective = resume && date < minDate ? minDate : date;
  const [busy, setBusy] = useState(false);
  // Said here: the page's own error stays hidden under this sheet.
  const [failed, setFailed] = useState(false);
  const from = when === 'today' && !resume ? today : effective;
  const reactivation = useMemo(() => resume ? applyReactivation(entry, from, restart) : null, [resume, entry, from, restart]);
  const next = useMemo(() => resume ? (reactivation?.ok ? reactivation.status_changes : null) : setStatus(changes, status, from), [resume, reactivation, changes, status, from]);
  // Why it is refused: the two cases have different remedies (22 November: one message said "too many" for both).
  const future = from > today;
  const problem = future ? 'future' : next ? null : resume ? (reactivation && !reactivation.ok ? reactivation.error : null) : statusChangeProblem(changes, status, from);
  const removed = useMemo(() => next && !resume && when === 'date' ? paymentsRemoved(entry, next, today) : [], [next, when, resume, entry, today]);
  const removedTotal = removed.reduce((sum, item) => sum + item.amount_minor, 0);
  const cancel = status === 'cancelled';
  const title = cancel ? t("Annulla abbonamento") : t("Riattiva");
  const submit = async () => {
    if (busy || !next) return;
    setBusy(true); setFailed(false);
    try { if (await onConfirm(from, restart)) close(); else setFailed(true); } finally { setBusy(false); }
  };
  return <Portal>
    <Dialog variant="sheet" visible onDismiss={() => { if (!busy) close(); }}>
      <Dialog.Title>{title}</Dialog.Title>
      <Dialog.ScrollArea style={styles.area}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{entry.description}</Text>
          <Text variant="bodyMedium">{cancel ? t("Da quando non rinnovi più questo abbonamento?") : t("Da quale giorno riattivi questo abbonamento?")}</Text>
          {!resume && <SegmentedButtons label={t("Da quando")} value={when} onChange={setWhen}
            options={[{ value: 'today', label: t("Da oggi") }, { value: 'date', label: t("Da una data passata") , accessibilityLabel: t("Da una data passata") }]} />}
          {resume && <>
            <DateField value={effective} onChange={setDate} minDate={minDate} maxDate={today} disabled={busy}
              label={t("Riattivato il")} name={t("Data della riattivazione")} />
            {entry.recurrence && <SegmentedButtons label={t("Rinnovi")} value={restart ? 'new' : 'old'} onChange={(value) => setRestart(value === 'new')}
              options={[{ value: 'new', label: t("Da questo giorno") }, { value: 'old', label: t("Come prima") }]} />}
            <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{restart && entry.recurrence
              ? t("Il pagamento di questo giorno è il primo e i rinnovi seguono da qui, con la stessa frequenza.")
              : t("I pagamenti tornano dal giorno dopo questa data, secondo il calendario dell’abbonamento.")}</Text>
          </>}
          {!resume && when === 'date' && <>
            <DateField value={date} onChange={setDate} minDate={minDate} maxDate={today} disabled={busy}
              label={t("Annullato il")} name={t("Data dell’annullamento")} />
            <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("I pagamenti dopo questa data non vengono più contati.")}</Text>
            {next && (removed.length === 0
              ? <Text variant="bodyMedium">{t("Nessun pagamento già registrato verrà tolto.")}</Text>
              : <View style={styles.removed} accessibilityLiveRegion="polite">
                <Text variant="bodyMedium" style={styles.strong}>
                  {removed.length === 1 ? t("Verrà tolto 1 pagamento ({p0}):", { p0: formatAmount(removedTotal) })
                    : t("Verranno tolti {p0} pagamenti ({p1}):", { p0: removed.length, p1: formatAmount(removedTotal) })}
                </Text>
                {removed.slice(0, previewLimit).map((item) => (
                  <View key={item.key} style={styles.payment}>
                    <Text variant="bodyMedium">{formatDate(item.date)}</Text>
                    <Text variant="bodyMedium">{formatAmount(item.amount_minor)}</Text>
                  </View>
                ))}
                {removed.length > previewLimit && <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("e altri {p0}", { p0: removed.length - previewLimit })}</Text>}
                <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Spariscono dallo storico, dalle spese e dai totali.")}</Text>
              </View>)}
          </>}
          {problem && <HelperText type="error" accessibilityRole="alert">{problem === 'future' ? t("Annullato oggi: per riattivare oggi scegli Come prima.")
            : problem === 'too-many' || problem === 'calendar'
            ? t("Troppe variazioni di stato per questo abbonamento: per continuare creane uno nuovo.")
            : t("Questo abbonamento ha già un cambio di stato dopo questa data: scegline una dal {p0} in poi.", { p0: formatDate(minDate) })}</HelperText>}
          {failed && !problem && <HelperText type="error" accessibilityRole="alert">{t("Modifica non salvata. Riprova.")}</HelperText>}
        </ScrollView>
      </Dialog.ScrollArea>
      <Dialog.Actions style={dialogActionsRow}>
        {/* No "Indietro": the sheet closes with its handle, a tap above it or Back (user's request, 23 November). */}
        <ConfirmButton disabled={busy || !next || future} loading={busy}
          buttonColor={cancel ? danger.fill : undefined} textColor={cancel ? danger.ink : undefined} onPress={() => void submit()}>{title}</ConfirmButton>
      </Dialog.Actions>
    </Dialog>
  </Portal>;
}

const styles = StyleSheet.create({
  area: { minHeight: 0, paddingHorizontal: spacing.xl },
  content: { paddingVertical: spacing.sm, gap: spacing.lg },
  removed: { gap: spacing.xs },
  strong: { fontWeight: '600' },
  payment: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
});
