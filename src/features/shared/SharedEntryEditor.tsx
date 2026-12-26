import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Portal, Text, useTheme } from 'react-native-paper';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, CancelButton, ConfirmButton, dialogActionPair, dialogActionsRow } from '../../components/Button';
import { DeleteAction } from '../../components/DeleteAction';
import { SelectField } from '../../components/SelectField';
import { AmountField } from '../../components/TextField';
import type { Category } from '../../domain/category';
import type { RankedDescription } from '../../domain/description';
import { amountInputFits, isValidDate, normalizeDescription, parseAmountMinor, parseNonnegativeAmountMinor } from '../../domain/expense';
import { noFund } from '../../domain/funds';
import { amountText } from '../../domain/receipt';
import { expensePolicy, todayInRome } from '../../domain/policy';
import { equalShares, isEqualSplit, tapPerson, type SharedEntryData, type SharedShare, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { existingCategory } from '../categories/preferredCategories';
import { ExpenseFields, type BaseField } from '../expenses/ExpenseFields';
import { useFundsShown } from '../funds/fundsShown';
import { FundField, type FundChoice } from '../funds/FundField';
import { SplitPeople } from './SplitPeople';
import { debtText, personName } from './sharedText';

type Errors = Partial<Record<BaseField | 'shares', string>>;

// A shared expense: the fields of a normal one, then who paid and how it is split. The fund is asked only when the owner paid.
export function SharedEntryEditor({ groups, groupId, record, categories, defaultCategoryId, fundChoices, defaultFundId, descriptions, ready, error, onSave, onDelete, close }: {
  groups: readonly SyncedSharedGroup[]; groupId: string; record?: SyncedSharedEntry;
  categories: readonly Category[]; defaultCategoryId: string; fundChoices: readonly FundChoice[]; defaultFundId: string; descriptions: readonly RankedDescription[];
  ready: boolean; error: string | null; onSave: (id: string, data: SharedEntryData) => Promise<boolean>; onDelete?: () => Promise<boolean>; close: () => void;
}) {
  const { t, locale, formatAmount } = useI18n();
  const typedAmount = (minor: number) => amountText(minor, locale === 'it-IT' ? ',' : '.');
  const { colors } = useTheme();
  const id = useRef(record?.id ?? crypto.randomUUID()).current;
  const fundsShown = useFundsShown();
  const [groupChoice, setGroupChoice] = useState(groupId);
  const group = groups.find((g) => g.id === groupChoice) ?? groups[0]!;
  const everybody = [group.self_id, ...group.people.map((p) => p.id)];
  const [values, setValues] = useState<Record<BaseField, string>>(() => ({
    amount: record ? typedAmount(record.amount_minor) : '', description: record?.description ?? '',
    categoryId: existingCategory(record ? record.category_id ?? '' : defaultCategoryId, categories), date: record?.date ?? '',
  }));
  const [payerChoice, setPayer] = useState(record?.payer_id ?? group.self_id);
  // Who had paid before the last tap that moved the payment (tapPerson).
  const [previousPayer, setPreviousPayer] = useState<string | null>(null);
  const payer = everybody.includes(payerChoice) ? payerChoice : group.self_id;
  const mine = payer === group.self_id;
  const [fundId, setFundId] = useState(() => {
    const wanted = record ? (record.payer_id === group.self_id ? record.fund_id ?? noFund : defaultFundId) : defaultFundId;
    return fundChoices.some((choice) => choice.fund.id === wanted) ? wanted : noFund;
  });
  const [mode, setMode] = useState<'equal' | 'custom'>(record && !isEqualSplit(record) ? 'custom' : 'equal');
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
  const parts = total === null ? null : equalShares(total, included);
  const custom = everybody.map((person) => ({ person_id: person, amount_minor: typed[person]?.trim() ? parseNonnegativeAmountMinor(typed[person]!) : 0 }));
  const assigned = custom.reduce((sum, s) => sum + (s.amount_minor ?? 0), 0);
  const left = (total ?? 0) - assigned;
  // What this expense alone leaves to give back, once its parts add up.
  const split = mode === 'equal' ? parts : total !== null && left === 0 && custom.every((s) => s.amount_minor !== null) ? custom : null;
  const debts = (split ?? []).filter((s) => s.person_id !== payer && s.amount_minor).map((s) => ({ from: s.person_id, to: payer, amount_minor: s.amount_minor! }));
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
    // The equal parts are the starting point of the custom ones, unless some were already typed.
    if (next === 'custom' && parts && Object.values(typed).every((text) => !text.trim())) setTyped(Object.fromEntries(parts.map((s) => [s.person_id, typedAmount(s.amount_minor)])));
    setTouched(true); setMode(next); setErrors(({ shares: _gone, ...rest }) => rest);
  };
  const save = async () => {
    if (blocked) return;
    const next: Errors = {};
    if (total === null) next.amount = values.amount.trim() ? 'Importo non valido (es. 12,50).' : 'Inserisci l’importo.';
    const description = normalizeDescription(values.description);
    if (!description) next.description = 'Inserisci la descrizione.';
    if (!existingCategory(values.categoryId, categories)) next.categoryId = 'Seleziona una categoria.';
    const today = todayInRome();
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
    setBusy(true);
    try {
      if (await onSave(id, { group_id: group.id, kind: 'expense', amount_minor: total, date, description, payer_id: payer, shares,
        category_id: values.categoryId, fund_id: mine && fundId !== noFund ? fundId : null })) close();
    } finally { setBusy(false); }
  };

  const name = (person: string) => personName(group, person, t);
  const people = <View style={styles.split}>
    {!record && groups.length > 1 && <SelectField panel whole keepLabel label={t("Gruppo")} value={group.id} disabled={blocked}
      options={groups.map((g) => ({ value: g.id, label: g.name }))} onChange={(next) => { setGroupChoice(next); setExcluded(new Set()); setPreviousPayer(null); setTyped({}); setTouched(true); }} />}
    <SplitPeople disabled={blocked} hint={mode === 'equal' ? t("Tocca le icone per cambiare") : t("Tocca chi ha pagato")} onPress={toggle}
      people={everybody.map((person) => {
        const amount = (mode === 'equal' ? parts : custom)?.find((s) => s.person_id === person)?.amount_minor ?? null;
        return { id: person, name: name(person), included: mode === 'equal' ? !excluded.has(person) : amount !== 0, payer: person === payer, amount };
      })} />
    {mode === 'custom' && <>
      {everybody.map((person) => <AmountField key={person} keepLabel label={name(person)} accessibilityLabel={t("Quota di {p0}", { p0: name(person) })} value={typed[person] ?? ''} disabled={blocked}
        error={custom.some((s) => s.person_id === person && s.amount_minor === null)}
        onChangeText={(value) => { if (!amountInputFits(value)) return; setTyped((old) => ({ ...old, [person]: value })); setTouched(true); setErrors(({ shares: _gone, ...rest }) => rest); }} />)}
      {total !== null && left !== 0 && <Text variant="bodyMedium" accessibilityLiveRegion="polite" style={{ color: colors.onSurfaceVariant }}>
        {left > 0 ? t("Da assegnare: {p0}", { p0: formatAmount(left) }) : t("Di troppo: {p0}", { p0: formatAmount(-left) })}</Text>}
    </>}
    {debts.length > 0 && <View accessibilityLiveRegion="polite">{debts.map((debt) => <Text key={debt.from} variant="titleSmall" style={[styles.center, { color: colors.primary }]}>{debtText(group, debt, t, formatAmount)}</Text>)}</View>}
    {errors.shares && <HelperText type="error" accessibilityRole="alert">{t(errors.shares)}</HelperText>}
    <Button mode="text" disabled={blocked} onPress={() => switchMode(mode === 'equal' ? 'custom' : 'equal')}>{mode === 'equal' ? t("Importi diversi") : t("Parti uguali")}</Button>
  </View>;
  return <Portal>
    <Dialog visible unsaved={touched && !busy && !deleting} onDismiss={() => { if (!busy && !deleting) close(); }}>
      <Dialog.Title>{record ? t("Modifica spesa condivisa") : t("Nuova spesa condivisa")}</Dialog.Title>
      <View style={styles.content}>
        <ExpenseFields dense editor values={values} errors={errors} categories={categories} disabled={blocked} descriptions={descriptions}
          fund={fundsShown && mine && fundChoices.length > 0 ? <FundField choices={fundChoices} value={fundId} disabled={blocked} onChange={(next) => { setFundId(next); setTouched(true); }} /> : undefined}
          hero extra={people} onChange={(field, value) => change({ [field]: value })} onBlur={() => {}} />
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      {record && onDelete ? <Dialog.Actions style={dialogActionsRow}>
        <View style={styles.remove}><DeleteAction labeled="wide" name={record.description} disabled={blocked} onOpenChange={setDeleting} onDelete={onDelete} /></View>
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
