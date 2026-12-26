import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Portal } from 'react-native-paper';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionPair, dialogActionsRow } from '../../components/Button';
import { DateField } from '../../components/DateField';
import { DeleteAction } from '../../components/DeleteAction';
import { SelectField } from '../../components/SelectField';
import { AmountField } from '../../components/TextField';
import { csvAmount } from '../../domain/backup';
import { amountInputFits, parseAmountMinor } from '../../domain/expense';
import { noFund } from '../../domain/funds';
import { todayInRome } from '../../domain/policy';
import type { SharedDebt, SharedEntryData, SyncedSharedEntry, SyncedSharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { useFundsShown } from '../funds/fundsShown';
import { FundField, type FundChoice } from '../funds/FundField';
import { personName } from './sharedText';

// Money given back between two people of the group. With the owner on either side the fund says where it left or arrived:
// it changes that balance and is neither income nor spending.
export function SettlementEditor({ group, record, debt, fundChoices, defaultFundId, ready, error, onSave, onDelete, close }: {
  group: SyncedSharedGroup; record?: SyncedSharedEntry; debt?: SharedDebt; fundChoices: readonly FundChoice[]; defaultFundId: string; ready: boolean; error: string | null;
  onSave: (id: string, data: SharedEntryData) => Promise<boolean>; onDelete?: () => Promise<boolean>; close: () => void;
}) {
  const { t } = useI18n();
  const id = useRef(record?.id ?? crypto.randomUUID()).current;
  const fundsShown = useFundsShown();
  const everybody = [group.self_id, ...group.people.map((p) => p.id)];
  const [from, setFrom] = useState(record?.payer_id ?? debt?.from ?? group.people[0]!.id);
  const [to, setTo] = useState(record?.shares[0]?.person_id ?? debt?.to ?? group.self_id);
  const [amount, setAmount] = useState(record ? csvAmount(record.amount_minor) : debt ? csvAmount(debt.amount_minor) : '');
  const [date, setDate] = useState(record?.date ?? '');
  const [fundId, setFundId] = useState(() => {
    const wanted = record ? record.fund_id ?? noFund : defaultFundId;
    return fundChoices.some((choice) => choice.fund.id === wanted) ? wanted : noFund;
  });
  const [errors, setErrors] = useState<{ amount?: string; to?: string }>({});
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const blocked = busy || !ready;
  const involved = from === group.self_id || to === group.self_id;
  const options = everybody.map((person) => ({ value: person, label: personName(group, person, t) }));
  const save = async () => {
    if (blocked) return;
    const value = parseAmountMinor(amount);
    const next: typeof errors = {};
    if (value === null) next.amount = amount.trim() ? 'Importo non valido (es. 12,50).' : 'Inserisci l’importo.';
    if (from === to) next.to = 'Scegli due persone diverse.';
    setErrors(next);
    if (value === null || next.to) return;
    setBusy(true);
    try {
      if (await onSave(id, { group_id: group.id, kind: 'settlement', amount_minor: value, date: date || todayInRome(), description: '', payer_id: from,
        shares: [{ person_id: to, amount_minor: value }], category_id: null, fund_id: involved && fundId !== noFund ? fundId : null })) close();
    } finally { setBusy(false); }
  };
  return <Portal>
    <Dialog visible unsaved={touched && !busy && !deleting} onDismiss={() => { if (!busy && !deleting) close(); }}>
      <Dialog.Title>{record ? t("Modifica rimborso") : t("Registra rimborso")}</Dialog.Title>
      <View style={styles.content}>
        <View>
          <AmountField label={t("Importo")} accessibilityLabel={t("Importo in euro, obbligatorio")} value={amount} disabled={blocked} error={Boolean(errors.amount)}
            onChangeText={(value) => { if (!amountInputFits(value)) return; setAmount(value); setTouched(true); setErrors(({ amount: _gone, ...rest }) => rest); }} />
          {errors.amount && <HelperText type="error" accessibilityRole="alert">{t(errors.amount)}</HelperText>}
        </View>
        <SelectField panel whole keepLabel label={t("Chi paga")} value={from} options={options} disabled={blocked}
          onChange={(value) => { setFrom(value); setTouched(true); setErrors(({ to: _gone, ...rest }) => rest); }} />
        <SelectField panel whole keepLabel label={t("Chi riceve")} value={to} options={options} disabled={blocked} error={errors.to}
          onChange={(value) => { setTo(value); setTouched(true); setErrors(({ to: _gone, ...rest }) => rest); }} />
        <DateField value={date} disabled={blocked} name={t("Data del rimborso")} onChange={(value) => { setDate(value); setTouched(true); }} />
        {fundsShown && involved && fundChoices.length > 0 && <FundField choices={fundChoices} value={fundId} disabled={blocked} onChange={(value) => { setFundId(value); setTouched(true); }} />}
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      {record && onDelete ? <Dialog.Actions style={dialogActionsRow}>
        <View style={styles.remove}><DeleteAction labeled="wide" name={t("Rimborso")} title={t("Eliminare il rimborso?")} disabled={blocked} onOpenChange={setDeleting} onDelete={onDelete} /></View>
        <View style={dialogActionPair}>
          <CancelButton narrowOnPhone disabled={busy || deleting} onPress={close}>{t("Annulla")}</CancelButton>
          <ConfirmButton narrowOnPhone disabled={blocked || deleting} loading={busy} onPress={() => void save()}>{t("Salva")}</ConfirmButton>
        </View>
      </Dialog.Actions> : <Dialog.Actions style={dialogActionsRow}>
        <CancelButton disabled={busy} onPress={close}>{t("Annulla")}</CancelButton>
        <ConfirmButton disabled={blocked} loading={busy} onPress={() => void save()}>{t("Registra")}</ConfirmButton>
      </Dialog.Actions>}
    </Dialog>
  </Portal>;
}

const styles = StyleSheet.create({
  content: { minHeight: 0, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm, gap: spacing.lg },
  remove: { flexGrow: 1, alignItems: 'flex-start', marginRight: 0 },
});
