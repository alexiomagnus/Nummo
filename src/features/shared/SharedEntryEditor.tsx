import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionPair, dialogActionsRow } from '../../components/Button';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { DeleteAction } from '../../components/DeleteAction';
import { SelectField } from '../../components/SelectField';
import type { Category } from '../../domain/category';
import type { RankedDescription } from '../../domain/description';
import { isValidDate, normalizeDescription, parseAmountMinor } from '../../domain/expense';
import { merchantNameError, merchantText, type RankedMerchant } from '../../domain/merchant';
import { noFund } from '../../domain/funds';
import { currencyStep } from '../../domain/currency';
import { expensePolicy, civilToday } from '../../domain/policy';
import { entryRemoval, type SharedEntryData, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { splitOfEntry, splitShares, viewSplit } from '../../domain/splitState';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { existingCategory } from '../categories/preferredCategories';
import { ExpenseFields, type BaseField } from '../expenses/ExpenseFields';
import { useFundsShown } from '../funds/fundsShown';
import { FundField, type FundChoice } from '../funds/FundField';
import { SplitFields } from './SplitFields';
import { removalText } from './sharedText';

type Errors = Partial<Record<BaseField | 'shares' | 'merchant', string>>;

// A saved shared expense: the fields of a normal one, then who paid and how it is split. New ones are written in Nuova spesa, with "Dividi"
// (2 January 2027, on request). The fund pays it when the owner paid, and gives the owner's share back when somebody else did.
export function SharedEntryEditor({ initialSuggestion, collaborative, group, record, entries, categories, fundChoices, defaultFundId, descriptions, merchants, ready, error, onSave, onDelete, close }: {
  initialSuggestion?: string; collaborative?: boolean; group: SyncedSharedGroup; record: SyncedSharedEntry; entries: readonly SyncedSharedEntry[];
  categories: readonly Category[]; fundChoices: readonly FundChoice[]; defaultFundId: string; descriptions: readonly RankedDescription[]; merchants: readonly RankedMerchant[];
  ready: boolean; error: string | null; onSave: (id: string, data: SharedEntryData, suggestion?: string) => Promise<boolean>; onDelete: (repayments?: readonly SyncedSharedEntry[]) => Promise<boolean>; close: () => void;
}) {
  const { t, formatAmount, typedAmount, currency } = useI18n();
  const step = currencyStep(currency);
  const fundsShown = useFundsShown();
  const [suggestion, suggest] = useState(initialSuggestion ?? '');
  const [values, setValues] = useState<Record<BaseField, string>>(() => ({
    amount: typedAmount(record.amount_minor), description: record.description, categoryId: existingCategory(record.category_id ?? '', categories), date: record.date,
  }));
  const [merchant, setMerchant] = useState(record.merchant ?? '');
  const [split, setSplit] = useState(() => splitOfEntry(record, group, step, typedAmount));
  const total = parseAmountMinor(values.amount);
  const view = viewSplit(group, split, total, step);
  const { mine, owes } = view;
  const [fundPick, setFundId] = useState<string>();
  // Until one is chosen: the saved one, or the preferred one for an expense that becomes paid by the owner.
  const wantedFund = fundPick ?? (mine && record.payer_id !== group.self_id && !record.fund_id ? defaultFundId : record.fund_id ?? noFund);
  const fundId = fundChoices.some((choice) => choice.fund.id === wantedFund) ? wantedFund : noFund;
  const [errors, setErrors] = useState<Errors>({});
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const blocked = busy || !ready;

  const change = (patch: Partial<Record<BaseField, string>>) => {
    setTouched(true);
    setValues((old) => ({ ...old, ...patch }));
    setErrors((old) => { const next = { ...old }; for (const key of Object.keys(patch) as BaseField[]) delete next[key]; if ('amount' in patch) delete next.shares; return next; });
  };
  const save = async () => {
    if (blocked) return;
    const next: Errors = {};
    if (total === null) next.amount = values.amount.trim() ? 'Importo non valido (es. 12,50).' : 'Inserisci l’importo.';
    const description = normalizeDescription(values.description);
    if (!description) next.description = 'Inserisci la descrizione.';
    const merchantError = merchantNameError(merchant);
    if (merchantError) next.merchant = merchantError;
    if (!collaborative && !existingCategory(values.categoryId, categories)) next.categoryId = 'Seleziona una categoria.';
    const today = civilToday();
    const date = values.date || today;
    if (!isValidDate(date) || date < expensePolicy.minDate || date > today) next.date = 'Inserisci una data valida dal 01/01/2000 a oggi (AAAA-MM-GG).';
    const { shares, error: sharesError } = splitShares(view);
    if (sharesError) next.shares = sharesError;
    setErrors(next);
    if (Object.keys(next).length || total === null || !shares) return;
    // Untouched, it stays as saved: somebody else in the group may have written it another way.
    const shop = record.merchant === merchant ? record.merchant : merchantText(merchant, merchants);
    setBusy(true);
    try {
      if (await onSave(record.id, { group_id: group.id, kind: 'expense', amount_minor: total, date, description, payer_id: view.payer, shares,
        category_id: collaborative ? null : values.categoryId, fund_id: (mine || owes) && fundId !== noFund ? fundId : null, ...(shop ? { merchant: shop } : {}) }, suggestion || undefined)) close();
    } finally { setBusy(false); }
  };

  // In a synced group the others receive only the name: the same field as "Categoria", in its place.
  const labels = [...new Set([...categories.map((c) => c.label), ...(initialSuggestion ? [initialSuggestion] : [])])];
  const suggested = collaborative ? <SelectField panel whole search={t("Cerca categoria")} label={t("Categoria suggerita")} emptyLabel={t("Nessuna")} value={suggestion} disabled={blocked}
    options={[{ value: '', label: t("Nessun suggerimento") }, ...labels.map((label) => {
      const icon = categories.find((c) => c.label === label)?.icon;
      return { value: label, label, icon: icon ? <CategoryGlyph icon={icon} size={20} /> : undefined };
    })]} onChange={(value) => { suggest(value); setTouched(true); }} /> : undefined;
  const people = <SplitFields table group={group} state={split} view={view} disabled={blocked} error={errors.shares}
    onChange={(next) => { setSplit(next); setTouched(true); setErrors(({ shares: _gone, ...rest }) => rest); }} />;
  // Repayments are not deleted with an expense by themselves: the confirmation says what is left, and offers it when they are surely its own.
  const after = entryRemoval(group, entries, record);
  const removal = after.repayments.length > 0 ? { ...after, description: removalText(group, after, t, formatAmount) } : null;
  return <Portal>
    <Dialog visible fastScroll={false} unsaved={touched && !busy && !deleting} onDismiss={() => { if (!busy && !deleting) close(); }}>
      <Dialog.Title>{t("Modifica spesa condivisa")}</Dialog.Title>
      <View style={styles.content}>
        <ExpenseFields category={suggested} dense editor values={values} errors={errors} categories={categories} disabled={blocked} descriptions={descriptions}
          merchant={{ value: merchant, merchants, error: errors.merchant, onChange: (next) => { setMerchant(next); setTouched(true); setErrors(({ merchant: _gone, ...rest }) => rest); } }}
          fund={fundsShown && (mine || owes) && fundChoices.length > 0 ? <FundField repay={owes} choices={fundChoices} value={fundId} disabled={blocked} onChange={(next) => { setFundId(next); setTouched(true); }} /> : undefined}
          hero extra={people} onChange={(field, value) => change({ [field]: value })} onBlur={() => {}} />
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      <Dialog.Actions style={dialogActionsRow}>
        <View style={styles.remove}><DeleteAction labeled="wide" name={record.description} disabled={blocked} onOpenChange={setDeleting}
          description={removal?.description} confirmLabel={removal?.linked ? t("Elimina solo la spesa") : undefined} onDelete={() => onDelete()}
          wider={removal?.linked ? { label: removal.repayments.length === 1 ? t("Elimina anche il rimborso") : t("Elimina anche i rimborsi"), onConfirm: () => onDelete(removal.repayments) } : undefined} /></View>
        <View style={dialogActionPair}>
          <CancelButton narrowOnPhone disabled={busy || deleting} onPress={close}>{t("Annulla")}</CancelButton>
          <ConfirmButton narrowOnPhone disabled={blocked || deleting} loading={busy} onPress={() => void save()}>{t("Salva")}</ConfirmButton>
        </View>
      </Dialog.Actions>
    </Dialog>
  </Portal>;
}

const styles = StyleSheet.create({
  content: { minHeight: 0, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm },
  remove: { flexGrow: 1, alignItems: 'flex-start', marginRight: 0 },
});
