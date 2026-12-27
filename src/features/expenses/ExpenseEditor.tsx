import { paymentStart } from '../../domain/trial';
import { TrialField } from './TrialField';
import { useI18n } from '../../i18n/I18nProvider';
import { currencyName } from '../../i18n/translate';
import { AmountField } from '../../components/TextField';
import { SelectField } from '../../components/SelectField';
import { currencyDecimals } from '../../domain/currency';
import { impliedRate, toHome } from '../../domain/exchange';
import { amountText } from '../../domain/receipt';
import type { Trip } from '../../domain/trip';
import { moneyOf } from '../trips/tripText';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionsRow, dialogActionPair } from '../../components/Button';
import { DeleteAction } from '../../components/DeleteAction';
import type { Category } from '../../domain/category';
import type { ExpenseRecord } from '../../domain/contract';
import { applyFrequencyChange, applyPriceEdit, amountInputFits, currentPrice, newDraft, parseAmountMinor, validateDraft, type ExpenseDraft, type FieldErrors } from '../../domain/expense';
import { civilToday } from '../../domain/policy';
import { nextRenewal, type PriceChange, type PriceScope } from '../../domain/pricing';
import { isRecurrence, recurrenceAt, type Recurrence } from '../../domain/recurrence';
import { spacing } from '../../theme/tokens';
import { ExpenseFields } from './ExpenseFields';
import { NextRenewalRow, PriceChangeField } from './PriceSchedule';
import { FrequencyEntry } from './FrequencyField';
import type { ExpenseStore } from './expenseStore';
import { sameDraft } from '../../services/expenseDraft';
import { useFundsShown } from '../funds/fundsShown';
import { FundField, noFund, type FundChoice } from '../funds/FundField';
import type { RankedDescription } from '../../domain/description';
import type { RankedMerchant } from '../../domain/merchant';

// `fundChoices` includes the record's own fund even when archived, so editing never drops it silently.
// `listNote`: the expense registered a shopping list; 'linked' when that list still points at it (deleting it reopens the list).
// `trips`: those not archived and the record's own. An expense paid in another currency shows that amount, and beside it what was charged.
// `merchants`: saved merchants ranked by use; the record's own merchant is shown with its saved name and can be changed or
// cleared (an empty field removes it from the expense; the merchant itself stays for the suggestions).
export function ExpenseEditor({ record, categories, store, close, fundChoices = [], listNote, merchants = [], descriptions, trips = [] }: { record: ExpenseRecord; categories: readonly Category[]; store: ExpenseStore; close: () => void; fundChoices?: readonly FundChoice[]; listNote?: 'linked' | 'unlinked'; merchants?: readonly RankedMerchant[]; descriptions?: readonly RankedDescription[]; trips?: readonly Trip[] }) {
  const { t, language, typedAmount, currency } = useI18n();
  const { original } = record;
  const { colors } = useTheme();
  const today = civilToday();
  // For a series the amount field is the price of the next renewal; the first payment's price stays untouched.
  const shownAmount = useMemo(() => currentPrice(record, today), [record, today]);
  const [draft, setDraft] = useState<ExpenseDraft>({ ...newDraft(), amount: original ? amountText(original.amount_minor, language === 'it' ? ',' : '.', currencyDecimals(original.currency)) : typedAmount(shownAmount),
    description: record.description, categoryId: record.category_id ?? '', date: record.expense_date === civilToday() ? '' : record.expense_date, repeat: record.recurrence !== null, recurrence: record.recurrence ?? '',
    trial: Boolean(record.first_payment_date), firstPaymentDate: record.first_payment_date ?? '',
    fundId: record.fund_id && fundChoices.some((c) => c.fund.id === record.fund_id) ? record.fund_id : fundChoices.length ? noFund : '',
    merchant: merchants.find((m) => m.id === record.merchant_id)?.name ?? '' });
  const [opened] = useState(draft);
  const ownTrip = trips.some((trip) => trip.id === record.trip_id) ? record.trip_id! : '';
  const [tripId, setTripId] = useState(ownTrip);
  // What was charged in the archive's currency: at the rate of the expense until it is written by hand.
  const [charge, setCharge] = useState<string | null>(null);
  const [chargeError, setChargeError] = useState<string | null>(null);
  const local = original ? parseAmountMinor(draft.amount) : null;
  const converted = original && local !== null ? (local === original.amount_minor ? record.amount_minor : toHome(local, original.rate, currency)) : null;
  const chargeText = charge ?? (converted === null ? '' : typedAmount(converted));
  const fundsShown = useFundsShown();
  // A merchant not loaded (yet) shows an empty field: unless the field is edited, the expense keeps the one it has.
  const [merchantTouched, setMerchantTouched] = useState(false);
  const [changes, setChanges] = useState<readonly PriceChange[]>(record.price_changes);
  const [scope, setScope] = useState<PriceScope>('future');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [priceError, setPriceError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const series = record.recurrence !== null;
  // Frequency switch (issue #9): the next renewal of the saved calendar, the frequency in force for it, and what the form proposes.
  const savedCalendar = record.calendar_changes ?? [];
  const nextSaved = series ? nextRenewal(paymentStart(record), record.recurrence, today, savedCalendar) : null;
  const currentFrequency: Recurrence | null = record.recurrence && nextSaved ? recurrenceAt(record.recurrence, savedCalendar, nextSaved.index) : record.recurrence;
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const [frequency, setFrequency] = useState<Recurrence | null>(currentFrequency);
  const [firstDate, setFirstDate] = useState(nextSaved && nextSaved.date > today ? nextSaved.date : tomorrow);
  const [frequencyError, setFrequencyError] = useState<string | null>(null);
  const frequencyEdit = frequency && currentFrequency && frequency !== currentFrequency ? { recurrence: frequency, firstDate } : null;
  // Live preview of the calendar the form would save, so scheduled prices show the right dates.
  const preview = applyFrequencyChange(record, frequencyEdit, today);
  const calendar = preview.ok ? preview.calendar_changes : savedCalendar;
  const recurrence = (preview.ok ? preview.recurrence : record.recurrence) ?? (isRecurrence(draft.recurrence) ? draft.recurrence : record.recurrence);
  const next = series && draft.repeat && recurrence ? nextRenewal(draft.trial ? draft.firstPaymentDate : record.expense_date, recurrence, today, calendar) : null;
  const unsaved = !sameDraft(draft, opened) || tripId !== ownTrip || charge !== null || changes !== record.price_changes || frequencyEdit !== null;
  // Trips that did not load, or one deleted since: unless another is chosen, the expense keeps the one it names.
  const savedTrip = tripId || (tripId === ownTrip ? record.trip_id : undefined);
  const save = async () => {
    if (busy || deleting || !store.update) return;
    const funds = fundChoices.map((choice) => choice.fund);
    const freq = applyFrequencyChange(record, frequencyEdit, today);
    if (!freq.ok) { setFrequencyError(freq.error); return; }
    setFrequencyError(null);
    const written = { ...draft };
    let paid = original;
    if (original) {
      if (local === null || (currencyDecimals(original.currency) === 0 && local % 100 !== 0)) { setErrors({ amount: draft.amount.trim() ? local === null ? 'Importo non valido (es. 12,50).' : 'Questa valuta non ha decimali.' : 'Inserisci l’importo.' }); return; }
      const charged = parseAmountMinor(chargeText);
      const kept = charged === (local === original.amount_minor ? record.amount_minor : toHome(local, original.rate, currency));
      const rate = charged === null ? null : kept ? original.rate : impliedRate(charged, local);
      if (charged === null || rate === null || (currencyDecimals(currency) === 0 && charged % 100 !== 0)) { setChargeError('Importo addebitato non valido.'); return; }
      paid = { currency: original.currency, amount_minor: local, rate };
      written.amount = chargeText;
    }
    const result = validateDraft({ ...written, recurrence: freq.recurrence ?? '', fundId: draft.fundId === noFund ? '' : draft.fundId }, categories, undefined, funds, merchants, currency);
    const missing = draft.categoryId ? {} : { categoryId: "Seleziona una categoria." };
    if (!result.ok) { setErrors({ ...result.errors, ...missing }); return; }
    if (!draft.categoryId) { setErrors(missing); return; }
    const applied = applyPriceEdit(record, result.data, { shownAmount, scope, changes }, today);
    if (!applied.ok) { setPriceError(applied.error); return; }
    setPriceError(null);
    setBusy(true);
    // The shopping-list link and the products bought are not edited here: they stay as registered. Payments removed from the
    // history stay removed while the expense is still a series (occurrence numbers never change).
    const keepMerchant = !merchantTouched && !merchants.some((m) => m.id === record.merchant_id);
    const data = { ...applied.data, list_id: record.list_id ?? null, list_items: record.list_items ?? [],
      ...(paid ? { original: paid } : {}), ...(savedTrip ? { trip_id: savedTrip } : {}),
      ...(keepMerchant && record.merchant_id ? { merchant_id: record.merchant_id } : {}),
      ...(freq.calendar_changes.length ? { calendar_changes: freq.calendar_changes } : {}), schema_version: freq.schema_version === 3 ? 3 as const : applied.data.schema_version,
      ...(applied.data.recurrence && record.skipped_payments?.length ? { skipped_payments: record.skipped_payments } : {}) };
    try { if (await store.update(record, data, keepMerchant ? null : result.merchant)) close(); } finally { setBusy(false); }
  };
  return <Portal><Dialog visible unsaved={unsaved && !busy && !deleting} onDismiss={() => { if (!busy && !deleting) close(); }}>
    <Dialog.Title>{record.recurrence ? t("Modifica serie") : t("Modifica spesa")}</Dialog.Title>
    <View style={[{ paddingHorizontal: spacing.xl }, styles.content]}>
      {/* The denser fields of the editors (as TemplateEditor): a two-line description. A description grown to fill the screen was
          tried on 24 November and withdrawn the same evening, on request ("la sezione descrizione è troppo grande"). */}
      <ExpenseFields amountCurrency={original?.currency} dense editor={series ? true : 'tall'} values={draft} errors={errors} categories={categories} disabled={busy} descriptions={descriptions}
        extra={(fundsShown && fundChoices.length > 0) || original || (!series && trips.length > 0) ? <View style={{ gap: spacing.md }}>
          {fundsShown && fundChoices.length > 0 && <FundField choices={fundChoices} value={draft.fundId} error={errors.fundId} disabled={busy}
            onChange={(fundId) => { setDraft((d) => ({ ...d, fundId })); setErrors((e) => ({ ...e, fundId: undefined })); }} />}
          {!series && trips.length > 0 && <SelectField panel whole keepLabel label={t("Viaggio")} value={tripId} disabled={busy} onChange={setTripId}
            options={[{ value: '', label: t("Nessun viaggio") }, ...trips.map((trip) => ({ value: trip.id, label: trip.name }))]} />}
          {original && <View style={{ gap: spacing.xs }}>
            <AmountField keepLabel label={t("Addebito in {p0}", { p0: currencyName(currency, language) })} value={chargeText} error={chargeError !== null} disabled={busy}
              onChangeText={(value) => { if (amountInputFits(value)) { setCharge(value); setChargeError(null); } }} />
            {chargeError ? <HelperText type="error" accessibilityRole="alert">{t(chargeError)}</HelperText>
              : <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Convertito a {p0}. Se la banca ha addebitato altro, correggilo qui.", { p0: moneyOf(original.currency, currency, language).rate(original.rate) })}</Text>}
          </View>}
        </View> : undefined}
        merchant={{ value: draft.merchant ?? '', merchants, error: errors.merchant,
          onChange: (merchant) => { setMerchantTouched(true); setDraft((d) => ({ ...d, merchant })); setErrors((e) => ({ ...e, merchant: undefined })); } }}
        onChange={(field, value) => { setDraft((d) => ({ ...d, [field]: value })); setErrors((e) => ({ ...e, [field]: undefined })); }} onBlur={() => {}} />
      {/* Everything about the renewals in one group: the next renewal and its price first, then the free trial, the frequency,
          the choices about a new price. In the flow of the form like the fields above, without a box of its own (user's request,
          25 November: the coloured box of 24 November did not match the rest); the group keeps its accessible name. */}
      {series && <View style={styles.renewals} role="group" aria-label={t("Rinnovi")}>
      {next && !(currentFrequency && frequency) && <NextRenewalRow date={next.date} amount={shownAmount} />}
      {next && currentFrequency && frequency && <FrequencyEntry renewal={{ date: next.date, amount: shownAmount }} value={frequency} current={currentFrequency} next={nextSaved} firstDate={firstDate} tomorrow={tomorrow}
        pending={savedCalendar.find((change) => nextSaved !== null && change.index === nextSaved.index) ?? null} error={frequencyError ?? undefined} disabled={busy}
        onChange={(patch) => { if (patch.frequency) setFrequency(patch.frequency); if (patch.firstDate) setFirstDate(patch.firstDate); setFrequencyError(null); }} />}
      {record.first_payment_date && <TrialField existing enabled firstPaymentDate={draft.firstPaymentDate} startDate={draft.date || today}
        locked={record.first_payment_date <= today} disabled={busy} error={errors.firstPaymentDate}
        onChange={(patch) => { setDraft((d) => ({ ...d, ...patch })); setErrors((e) => ({ ...e, firstPaymentDate: undefined })); }} />}
      {recurrence && <PriceChangeField next={next} shownAmount={shownAmount} typed={draft.amount} scope={scope} changes={changes}
        start={paymentStart({ expense_date: record.expense_date, ...(draft.trial ? { first_payment_date: draft.firstPaymentDate } : {}) })} recurrence={recurrence} calendar={calendar} disabled={busy} onScope={setScope}
        onRemove={(change) => setChanges((all) => all.filter((item) => item !== change))} />}
      </View>}
      {listNote && <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant, paddingHorizontal: spacing.md }}>
        {t("Spesa registrata da una lista: i prodotti acquistati restano invariati.")}</Text>}
      {priceError && <HelperText type="error" accessibilityRole="alert">{t(priceError)}</HelperText>}
      {store.error && <HelperText type="error">{t(store.error)}</HelperText>}
    </View>
    <Dialog.Actions style={dialogActionsRow}>
      {/* Natural width (not flexBasis 0): if the row still has to wrap, Elimina goes above instead of overlapping "Annulla".
          On phones Elimina is the trash icon only, so it shares the row with the pair. `marginRight: 0` drops the 8 dp that
          Dialog.Actions adds after every child but the last: the only space is the row's 12 dp gap. */}
      {store.remove && <View style={{ flexGrow: 1, alignItems: 'flex-start', marginRight: 0 }}><DeleteAction labeled="wide" disabled={busy} onOpenChange={setDeleting}
        name={series ? t("la serie {p0}", { p0: record.description }) : record.description}
        description={[(series ? t("Eliminando questa ricorrenza si elimina l’intera serie. ") : '') + (listNote === 'linked' ? t("La lista collegata tornerà tra quelle attive. ") : '') + t("L’operazione non può essere annullata."), store.error && t(store.error)].filter(Boolean).join('\n\n')}
        onDelete={async () => {
          setBusy(true);
          try {
            const removed = await store.remove!(record);
            if (removed) close();
            return removed;
          } finally { setBusy(false); }
        }} /></View>}
    <View style={dialogActionPair}><CancelButton narrowOnPhone disabled={busy || deleting} onPress={close}>{t("Annulla")}</CancelButton><ConfirmButton narrowOnPhone disabled={busy || deleting} loading={busy && !deleting} onPress={() => void save()}>{t("Salva")}</ConfirmButton></View></Dialog.Actions>
  </Dialog></Portal>;
}

const styles = StyleSheet.create({
  content: { paddingVertical: spacing.sm, gap: spacing.lg },
  renewals: { gap: spacing.lg },
});
