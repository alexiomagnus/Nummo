import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionPair, dialogActionsRow } from '../../components/Button';
import { DateField } from '../../components/DateField';
import { DeleteAction } from '../../components/DeleteAction';
import { FieldRow } from '../../components/FieldRow';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { SelectField } from '../../components/SelectField';
import { TextField } from '../../components/TextField';
import { iconShapes } from '../../components/SvgIcon';
import { countryChoices, isNameOf } from '../../domain/country';
import { defaultCurrency, type Currency } from '../../domain/currency';
import { normalizeDescription } from '../../domain/expense';
import { civilToday, clipToLength, expensePolicy } from '../../domain/policy';
import { daysBetween, tripNameError, tripPolicy, type SyncedTrip, type TripData } from '../../domain/trip';
import { useI18n } from '../../i18n/I18nProvider';
import { currencyName } from '../../i18n/translate';
import { spacing } from '../../theme/tokens';
import { CurrencyField } from '../currency/CurrencyChoice';
import { RateField, rateInvalid, useRateDraft } from './RateField';
import { useMoney } from './tripText';

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
// The end proposed for a new trip: a week.
const proposedDays = 7;
const ownName = 'own';

// `used`: some expense names the trip, so its currency stays.
export function TripEditor({ record, used, ready, error, onSave, onDelete, close }: {
  record?: SyncedTrip; used: boolean; ready: boolean; error: string | null;
  onSave: (id: string, data: TripData) => Promise<boolean>; onDelete?: () => Promise<boolean>; close: () => void;
}) {
  const { t, language, currency: home } = useI18n();
  const { colors } = useTheme();
  const id = useRef(record?.id ?? crypto.randomUUID()).current;
  // A code of the list, or the name of a trip written before it. `name`: the one given by the user, empty when it is only the country's.
  const [destination, setDestination] = useState(record ? record.country ?? ownName : '');
  const [name, setName] = useState(record?.country && !isNameOf(record.country, record.name) ? record.name : '');
  const [currency, setCurrency] = useState<Currency | ''>(record?.currency ?? '');
  const [start, setStart] = useState(() => record?.start_date ?? civilToday());
  const [end, setEnd] = useState(() => record?.end_date ?? addDays(record?.start_date ?? civilToday(), proposedDays - 1));
  const [open, setOpen] = useState(record ? record.end_date === null : false);
  const rate = useRateDraft(record && record.currency !== home ? record.rate : '', home, record?.fixed_rate);
  const money = useMoney(currency || defaultCurrency, home);
  const foreign = currency !== '' && currency !== home;
  const form = JSON.stringify([destination, name, currency, start, open ? '' : end, foreign ? rate.text : '', foreign && rate.manual]);
  const [opened] = useState(form);
  const [errors, setErrors] = useState<{ name?: string; currency?: string }>({});
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const blocked = busy || !ready;
  const choose = (next: Currency) => {
    setCurrency(next);
    setErrors((old) => ({ ...old, currency: undefined }));
    if (next !== currency && next !== home) void rate.load(next, true);
  };
  const countries = useMemo(() => countryChoices(language), [language]);
  const destinations = useMemo(() => [...(record && !record.country ? [{ value: ownName, label: record.name }] : []),
    ...countries.map((country) => ({ value: country.code, label: country.name, keywords: country.keywords, trailing: <Text variant="bodyMedium">{country.currency}</Text> }))], [countries, record]);
  const chosen = countries.find((country) => country.code === destination);
  const chooseDestination = (code: string) => {
    const country = countries.find((item) => item.code === code);
    setDestination(code);
    setErrors((old) => ({ ...old, name: undefined }));
    // The currency follows the country, unless expenses hold it; it can still be changed below.
    if (!country || used) return;
    choose(country.currency);
  };
  // The length stays the same when the start moves past the end.
  const changeStart = (date: string) => { const from = date || civilToday(); if (from > end) setEnd([addDays(from, Math.max(0, daysBetween(start, end))), tripPolicy.maxDate].sort()[0]!); setStart(from); };
  const save = async () => {
    if (blocked) return;
    // Without a name of its own the trip takes the country's; a saved one is not translated by opening the editor in the other language.
    const own = normalizeDescription(name), kept = record && destination === (record.country ?? ownName) && (!record.country || isNameOf(record.country, record.name)) ? record.name : undefined;
    const title = own || kept || chosen?.name || '';
    const problem = tripNameError(title);
    const problems = { ...(problem ? { name: problem } : {}), ...(currency ? {} : { currency: 'Scegli la valuta.' }) };
    setErrors(problems);
    const value = foreign ? rate.rate : '1';
    if (currency && !value) rate.setError(rateInvalid);
    if (Object.keys(problems).length || !currency || !value) return;
    setBusy(true);
    try { if (await onSave(id, { name: title, ...(chosen ? { country: chosen.code } : {}), currency, start_date: start, end_date: open ? null : end, rate: value, ...(foreign && rate.manual ? { fixed_rate: true as const } : {}), archived: record?.archived ?? false })) close(); }
    finally { setBusy(false); }
  };
  return <Portal>
    <Dialog visible fastScroll={false} focusTextEntry={false} unsaved={!deleting && !busy && form !== opened} onDismiss={() => { if (!busy && !deleting) close(); }}>
      <Dialog.Title>{record ? t("Modifica viaggio") : t("Nuovo viaggio")}</Dialog.Title>
      <View style={styles.content}>
        <SelectField panel whole label={t("Destinazione")} search={t("Cerca Paese")} options={destinations} value={destination} disabled={blocked} error={errors.name} onChange={chooseDestination} />
        {used && currency ? <View style={styles.group}>
          <FieldRow label={t("Valuta")} value={`${currencyName(currency, language)} (${currency})`} disabled />
          <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Non si può cambiare: il viaggio ha già delle spese.")}</Text>
        </View> : <CurrencyField trip value={currency} disabled={blocked} error={errors.currency} onChange={choose} />}
        <TextField label={t("Nome")} value={name} disabled={blocked} onChangeText={(value) => setName(clipToLength(value, tripPolicy.maxNameLength))} />
        {/* With an end or open until concluded: two answers, like Spese and Analisi (27 December, chosen among six drawings). */}
        <SegmentedButtons label={t("Fine del viaggio")} value={open ? 'open' : 'dated'} disabled={blocked} onChange={(value) => { setOpen(value === 'open'); if (value !== 'open' && end < start) setEnd(start); }}
          options={[{ value: 'dated', label: t("Con una fine"), icon: iconShapes.calendar }, { value: 'open', label: t("Senza fine"), icon: iconShapes.infinity }]} />
        <View style={styles.dates}>
          <View style={styles.date}><DateField label={t("Dal")} name={t("Inizio del viaggio")} value={start} disabled={blocked} maxDate={tripPolicy.maxDate} minDate={expensePolicy.minDate} onChange={changeStart} /></View>
          {!open && <View style={styles.date}><DateField label={t("Al")} name={t("Fine del viaggio")} value={end} disabled={blocked} minDate={start} maxDate={tripPolicy.maxDate} onChange={(date) => setEnd(date || civilToday())} /></View>}
        </View>
        {foreign && <RateField draft={rate} currency={currency} home={home} money={money} disabled={blocked} note={t(rate.manual ? "Scritto a mano: resta fisso per le nuove spese. Aggiorna torna a quello del giorno." : "Si aggiorna da solo a ogni nuova spesa. Quelle già salvate non cambiano.")} />}
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      {record && onDelete ? <Dialog.Actions style={dialogActionsRow}>
        <View style={styles.remove}><DeleteAction labeled="wide" name={record.name} disabled={blocked} onOpenChange={setDeleting} title={t("Eliminare il viaggio {p0}?", { p0: record.name })}
          description={t("Le sue spese restano in Uscite, senza viaggio. L’operazione non può essere annullata.")} onDelete={onDelete} /></View>
        <View style={dialogActionPair}>
          <CancelButton narrowOnPhone disabled={busy || deleting} onPress={close}>{t("Annulla")}</CancelButton>
          <ConfirmButton narrowOnPhone disabled={blocked || deleting} loading={busy} onPress={() => void save()}>{t("Salva")}</ConfirmButton>
        </View>
      </Dialog.Actions> : <Dialog.Actions style={dialogActionsRow}>
        <CancelButton disabled={busy} onPress={close}>{t("Annulla")}</CancelButton>
        <ConfirmButton disabled={blocked} loading={busy} onPress={() => void save()}>{t("Crea")}</ConfirmButton>
      </Dialog.Actions>}
    </Dialog>
  </Portal>;
}

const styles = StyleSheet.create({
  content: { minHeight: 0, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm, gap: spacing.lg },
  group: { gap: spacing.xs },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  // Side by side where both fit with their day.
  date: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 0 },
  remove: { flexGrow: 1, alignItems: 'flex-start', marginRight: 0 },
});
