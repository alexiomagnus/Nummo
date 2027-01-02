import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, CancelButton, ConfirmButton, dialogActionPair, dialogActionsRow } from '../../components/Button';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { DeleteAction } from '../../components/DeleteAction';
import { SelectField } from '../../components/SelectField';
import type { Category } from '../../domain/category';
import type { RankedDescription } from '../../domain/description';
import { isValidDate, normalizeDescription, parseAmountMinor, parseNonnegativeAmountMinor } from '../../domain/expense';
import { merchantNameError, merchantText, type RankedMerchant } from '../../domain/merchant';
import { noFund } from '../../domain/funds';
import { currencyStep } from '../../domain/currency';
import { expensePolicy, civilToday } from '../../domain/policy';
import { entryRemoval, equalShares, isEqualSplit, tapPerson, type SharedEntryData, type SharedShare, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { existingCategory } from '../categories/preferredCategories';
import { ExpenseFields, type BaseField } from '../expenses/ExpenseFields';
import { useFundsShown } from '../funds/fundsShown';
import { FundField, type FundChoice } from '../funds/FundField';
import { DebtTable } from './DebtTable';
import { ShareTiles } from './ShareTiles';
import { SplitPeople } from './SplitPeople';
import { personName, removalText } from './sharedText';

type Errors = Partial<Record<BaseField | 'shares' | 'merchant', string>>;

// A shared expense: the fields of a normal one, then who paid and how it is split. The fund pays it when the owner paid, and gives
// the owner's share back when somebody else did.
export function SharedEntryEditor({ initialSuggestion, collaborative, groups, groupId, record, entries, categories, defaultCategoryId, fundChoices, defaultFundId, descriptions, merchants, ready, error, onSave, onDelete, close }: {
  initialSuggestion?: string; collaborative?: boolean; groups: readonly SyncedSharedGroup[]; groupId: string; record?: SyncedSharedEntry; entries: readonly SyncedSharedEntry[];
  categories: readonly Category[]; defaultCategoryId: string; fundChoices: readonly FundChoice[]; defaultFundId: string; descriptions: readonly RankedDescription[]; merchants: readonly RankedMerchant[];
  ready: boolean; error: string | null; onSave: (id: string, data: SharedEntryData, suggestion?: string) => Promise<boolean>; onDelete?: (repayments?: readonly SyncedSharedEntry[]) => Promise<boolean>; close: () => void;
}) {
  const { t, formatAmount, typedAmount, currency } = useI18n();
  const step = currencyStep(currency);
  const { colors } = useTheme();
  const id = useRef(record?.id ?? crypto.randomUUID()).current;
  const fundsShown = useFundsShown();
  const [suggestion, suggest] = useState(initialSuggestion ?? '');
  const [groupChoice, setGroupChoice] = useState(groupId);
  const group = groups.find((g) => g.id === groupChoice) ?? groups[0]!;
  const everybody = [group.self_id, ...group.people.map((p) => p.id)];
  const [values, setValues] = useState<Record<BaseField, string>>(() => ({
    amount: record ? typedAmount(record.amount_minor) : '', description: record?.description ?? '',
    categoryId: existingCategory(record ? record.category_id ?? '' : defaultCategoryId, categories), date: record?.date ?? '',
  }));
  const [merchant, setMerchant] = useState(record?.merchant ?? '');
  const [payerChoice, setPayer] = useState(record?.payer_id ?? group.self_id);
  // Who had paid before the last tap that moved the payment (tapPerson).
  const [previousPayer, setPreviousPayer] = useState<string | null>(null);
  const payer = everybody.includes(payerChoice) ? payerChoice : group.self_id;
  const mine = payer === group.self_id;
  const [fundPick, setFundId] = useState<string>();
  // Until one is chosen: the saved one, or the preferred one for a new expense and for one that becomes paid by the owner.
  const wantedFund = fundPick ?? (!record || (mine && record.payer_id !== group.self_id && !record.fund_id) ? defaultFundId : record.fund_id ?? noFund);
  const fundId = fundChoices.some((choice) => choice.fund.id === wantedFund) ? wantedFund : noFund;
  const [mode, setMode] = useState<'equal' | 'custom'>(record && !isEqualSplit(record, step) ? 'custom' : 'equal');
  // People left out of the equal parts (a new person joins by default); amounts typed for the custom ones.
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set(record ? everybody.filter((person) => !record.shares.some((s) => s.person_id === person)) : []));
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>(() => Object.fromEntries((record?.shares ?? []).map((s) => [s.person_id, typedAmount(s.amount_minor)])));
  const [errors, setErrors] = useState<Errors>({});
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const blocked = busy || !ready;

  const total = parseAmountMinor(values.amount);
  const included = everybody.filter((person) => !excluded.has(person));
  const parts = total === null ? null : equalShares(total, included, step);
  const custom = everybody.map((person) => ({ person_id: person, amount_minor: typed[person]?.trim() ? parseNonnegativeAmountMinor(typed[person]!) : 0 }));
  const assigned = custom.reduce((sum, s) => sum + (s.amount_minor ?? 0), 0);
  const left = (total ?? 0) - assigned;
  // The owner has a share to give back.
  const owes = !mine && (mode === 'equal' ? included.includes(group.self_id) : (custom.find((s) => s.person_id === group.self_id)?.amount_minor ?? 0) > 0);
  // What this expense alone leaves to give back. With custom amounts everybody but the payer keeps a row, whatever is typed:
  // the fields below the table must not move while typing.
  const debts = (mode === 'equal' ? parts ?? [] : custom).filter((s) => s.person_id !== payer).map((s) => ({ from: s.person_id, to: payer, amount_minor: s.amount_minor ?? 0 }));
  const toggle = (person: string) => {
    // With custom amounts the parts say who splits: a tap only moves the payment.
    if (mode === 'custom') { setPayer(person); setPreviousPayer(null); setTouched(true); return; }
    const next = tapPerson({ payer, previous: previousPayer, excluded }, person);
    setPayer(next.payer); setPreviousPayer(next.previous); setExcluded(next.excluded); setTouched(true); setErrors(({ shares: _gone, ...rest }) => rest);
  };
  const change = (patch: Partial<Record<BaseField, string>>) => {
    setTouched(true);
    setValues((old) => ({ ...old, ...patch }));
    setErrors((old) => { const next = { ...old }; for (const key of Object.keys(patch) as BaseField[]) delete next[key]; if ('amount' in patch) delete next.shares; return next; });
  };
  const switchMode = (next: 'equal' | 'custom') => {
    // The custom amounts start from the equal parts on screen, with zero for who is left out: amounts typed or saved before
    // would no longer match the people chosen since.
    if (next === 'custom') setTyped(Object.fromEntries(everybody.map((person) => {
      if (excluded.has(person)) return [person, typedAmount(0)];
      const part = parts?.find((s) => s.person_id === person);
      return [person, part ? typedAmount(part.amount_minor) : ''];
    })));
    setTouched(true); setMode(next); setErrors(({ shares: _gone, ...rest }) => rest);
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
    let shares: readonly SharedShare[] = [];
    if (mode === 'equal') {
      if (included.length === 0) next.shares = 'Scegli almeno una persona.';
      else if (total !== null && !parts) next.shares = 'L’importo è troppo piccolo per dividerlo.';
      else shares = parts ?? [];
    } else if (custom.some((s) => s.amount_minor === null)) next.shares = 'Importo non valido (es. 12,50).';
    else if (total !== null && left !== 0) next.shares = 'La somma delle quote deve essere uguale all’importo.';
    else shares = custom.filter((s): s is SharedShare => (s.amount_minor ?? 0) > 0);
    setErrors(next);
    if (Object.keys(next).length || total === null) return;
    // Untouched, it stays as saved: somebody else in the group may have written it another way.
    const shop = record?.merchant === merchant ? record.merchant : merchantText(merchant, merchants);
    setBusy(true);
    try {
      if (await onSave(id, { group_id: group.id, kind: 'expense', amount_minor: total, date, description, payer_id: payer, shares,
        category_id: collaborative ? null : values.categoryId, fund_id: (mine || owes) && fundId !== noFund ? fundId : null, ...(shop ? { merchant: shop } : {}) }, suggestion || undefined)) close();
    } finally { setBusy(false); }
  };

  const name = (person: string) => personName(group, person, t);
  // In a synced group the others receive only the name: the same field as "Categoria", in its place.
  const labels = [...new Set([...categories.map((c) => c.label), ...(initialSuggestion ? [initialSuggestion] : [])])];
  const suggested = collaborative ? <SelectField panel whole label={t("Categoria suggerita")} emptyLabel={t("Nessuna")} value={suggestion} disabled={blocked}
    options={[{ value: '', label: t("Nessun suggerimento") }, ...labels.map((label) => {
      const icon = categories.find((c) => c.label === label)?.icon;
      return { value: label, label, icon: icon ? <CategoryGlyph icon={icon} size={20} /> : undefined };
    })]} onChange={(value) => { suggest(value); setTouched(true); }} /> : undefined;
  const people = <View style={styles.split}>
    {!record && groups.length > 1 && <SelectField panel whole keepLabel label={t("Gruppo")} value={group.id} disabled={blocked}
      options={groups.map((g) => ({ value: g.id, label: g.name }))} onChange={(next) => { setGroupChoice(next); setExcluded(new Set()); setPreviousPayer(null); setTyped({}); setTouched(true); }} />}
    <SplitPeople disabled={blocked} hint={mode === 'equal' ? t("1 tocco: paga • 2 tocchi: non divide") : t("Chi ha pagato?")} onPress={toggle}
      people={everybody.map((person) => {
        const amount = (mode === 'equal' ? parts : custom)?.find((s) => s.person_id === person)?.amount_minor ?? null;
        return { id: person, name: name(person), included: mode === 'equal' ? !excluded.has(person) : amount !== 0, payer: person === payer, amount };
      })} />
    {debts.length > 0 && <DebtTable group={group} debts={debts} />}
    <Button mode="text" disabled={blocked} onPress={() => switchMode(mode === 'equal' ? 'custom' : 'equal')}>{mode === 'equal' ? t("Importi diversi") : t("Parti uguali")}</Button>
    {mode === 'custom' && <ShareTiles disabled={blocked} shares={custom.map((s) => ({ id: s.person_id, name: name(s.person_id), text: typed[s.person_id] ?? '', invalid: s.amount_minor === null }))}
      onChange={(person, value) => { setTyped((old) => ({ ...old, [person]: value })); setTouched(true); setErrors(({ shares: _gone, ...rest }) => rest); }} />}
    {mode === 'custom' && total !== null && left !== 0 && <Text variant="bodyMedium" accessibilityLiveRegion="polite" style={[styles.center, { color: colors.onSurfaceVariant }]}>
      {left > 0 ? t("Da assegnare: {p0}", { p0: formatAmount(left) }) : t("Di troppo: {p0}", { p0: formatAmount(-left) })}</Text>}
    {errors.shares && <HelperText type="error" accessibilityRole="alert">{t(errors.shares)}</HelperText>}
  </View>;
  // Repayments are not deleted with an expense by themselves: the confirmation says what is left, and offers it when they are surely its own.
  const recordGroup = record && groups.find((g) => g.id === record.group_id);
  const after = record && recordGroup ? entryRemoval(recordGroup, entries, record) : null;
  const removal = after && after.repayments.length > 0 && recordGroup ? { ...after, description: removalText(recordGroup, after, t, formatAmount) } : null;
  return <Portal>
    <Dialog visible fastScroll={false} unsaved={touched && !busy && !deleting} onDismiss={() => { if (!busy && !deleting) close(); }}>
      <Dialog.Title>{record ? t("Modifica spesa condivisa") : t("Nuova spesa condivisa")}</Dialog.Title>
      <View style={styles.content}>
        <ExpenseFields category={suggested} dense editor values={values} errors={errors} categories={categories} disabled={blocked} descriptions={descriptions}
          merchant={{ value: merchant, merchants, error: errors.merchant, onChange: (next) => { setMerchant(next); setTouched(true); setErrors(({ merchant: _gone, ...rest }) => rest); } }}
          fund={fundsShown && (mine || owes) && fundChoices.length > 0 ? <FundField repay={owes} choices={fundChoices} value={fundId} disabled={blocked} onChange={(next) => { setFundId(next); setTouched(true); }} /> : undefined}
          hero extra={people} onChange={(field, value) => change({ [field]: value })} onBlur={() => {}} />
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      {record && onDelete ? <Dialog.Actions style={dialogActionsRow}>
        <View style={styles.remove}><DeleteAction labeled="wide" name={record.description} disabled={blocked} onOpenChange={setDeleting}
          description={removal?.description} confirmLabel={removal?.linked ? t("Elimina solo la spesa") : undefined} onDelete={() => onDelete()}
          wider={removal?.linked ? { label: removal.repayments.length === 1 ? t("Elimina anche il rimborso") : t("Elimina anche i rimborsi"), onConfirm: () => onDelete(removal.repayments) } : undefined} /></View>
        <View style={dialogActionPair}>
          <CancelButton narrowOnPhone disabled={busy || deleting} onPress={close}>{t("Annulla")}</CancelButton>
          <ConfirmButton narrowOnPhone disabled={blocked || deleting} loading={busy} onPress={() => void save()}>{t("Salva")}</ConfirmButton>
        </View>
      </Dialog.Actions> : <Dialog.Actions style={dialogActionsRow}>
        <CancelButton disabled={busy} onPress={close}>{t("Annulla")}</CancelButton>
        <ConfirmButton disabled={blocked} loading={busy} onPress={() => void save()}>{t("Salva")}</ConfirmButton>
      </Dialog.Actions>}
    </Dialog>
  </Portal>;
}

const styles = StyleSheet.create({
  content: { minHeight: 0, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm },
  split: { gap: spacing.md, paddingTop: spacing.sm },
  center: { textAlign: 'center' },
  remove: { flexGrow: 1, alignItems: 'flex-start', marginRight: 0 },
});
