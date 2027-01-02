import { transition } from '../../theme/motion';
import { ArchiveCurrency, useI18n } from '../../i18n/I18nProvider';
import { currentTrip, paidAbroad, type Trip } from '../../domain/trip';
import { RateLine, TripPicker } from '../trips/TripPicker';
import { useMoney } from '../trips/tripText';
import { useDayRate } from '../trips/useDayRate';
import { existingCategory } from '../categories/preferredCategories';
import { createPortal } from 'react-dom';
import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { ListGroup, PlainRow } from '../../components/ActionList';
import { Button } from '../../components/Button';
import { useHaptics } from '../../components/Haptics';
import { useSnackbar } from '../../components/SnackbarHost';
import { layout, radius, spacing } from '../../theme/tokens';
import { useTextScale } from '../../theme/useTextScale';
import { useShortWindow, useSizeClass, useWindowWidth } from '../../theme/useSizeClass';
import { newDraft, parseAmountMinor, validateDraft, type ExpenseDraft, type FieldErrors } from '../../domain/expense';
import type { Category } from '../../domain/category';
import { isEmptyDraft, readExpenseDraft, writeExpenseDraft } from '../../services/expenseDraft';
import { AmountHero } from './AmountHero';
import type { BaseField } from './ExpenseFields';
import type { ExpenseStore } from './expenseStore';
import { NewExpenseFields } from './NewExpenseFields';
import { CategoryTiles, DateTiles, FundTiles, NoFundTiles } from './OpenChoices';
import { RepeatField, RepeatTiles } from './RepeatField';
import { RepeatOptions } from './RepeatOptions';
import { civilToday } from '../../domain/policy';
import { FundField, type FundChoice } from '../funds/FundField';
import { noFund, resolveFund } from '../../domain/funds';
import { SnowPile } from '../../components/SnowPile';
import { ShortcutTile } from '../../components/ShortcutTile';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { DataStore } from '../../services/dataStore';
import type { SavedEntries } from '../receipts/RegisteredReceipt';
import { QuickEntry, type Written } from '../receipts/QuickEntry';
import { useReceiptAi } from '../receipts/aiSettings';
import type { RankedDescription } from '../../domain/description';
import { merchantText, type RankedMerchant } from '../../domain/merchant';
import { draftOfTemplate, templateOptionalFields, type TemplateFill, type TemplateRecord } from '../../domain/template';
import { TemplatePicker } from '../templates/TemplatePicker';
import { currencyStep } from '../../domain/currency';
import { sortSharedGroups, type SharedEntryData, type SharedGroup, type SharedShare } from '../../domain/sharedExpense';
import { evenSplit, splitShares, viewSplit } from '../../domain/splitState';
import { SplitScreen } from '../shared/SplitScreen';
import { personName } from '../shared/sharedText';
import { SyncedBadge } from '../shared/SyncedBadge';
import { roomMerchantRefused, roomSaveFailed, type RoomSave } from '../shared/useRooms';
import { ChoiceScreen } from '../../components/ChoiceScreen';
import { Disclosure } from '../../components/Disclosure';
import { resolvePrefill, type PrefillLink } from '../../domain/prefillLink';

// `fundChoices`: funds that can pay a new expense (active ones); none = the fund field is not shown,
// but on wide windows, where `onFunds` opens the Funds page (absent while the funds are hidden).
// Categories are created only in the Categories page, never from this form.
type Props = {
  // Two columns with the choices in sight (1 January 2027, chosen among six drawings; a panel beside the page before). `shortcutSlot`: where
  // AI, Template and Dividi stand then, beside the title. `frequentCategories`: the ones shown at once.
  wide: boolean; shortcutSlot: HTMLElement | null; frequentCategories: readonly string[];
  // The archive (`local` or the UID): the unsaved form is kept on this device for it.
  scope: string; backend: DataStore; synchronized: boolean;
  categories: readonly Category[]; store: ExpenseStore; fundChoices?: readonly FundChoice[]; fundNames: ReadonlyMap<string, string>; defaultFundId?: string; onFunds?: () => void;
  // Preferred category from Settings: used while the draft has none of its own (also after each save).
  defaultCategoryId?: string;
  // Saved merchants ranked by use (suggestions of "Esercente").
  merchants?: readonly RankedMerchant[];
  // Descriptions already used, ranked the same way (suggestions of "Descrizione").
  descriptions?: readonly RankedDescription[];
  // Saved templates, given only when there is one: the button beside the scan fills the form from one.
  templates?: readonly TemplateRecord[];
  // Templates not loaded yet: the row of scan and Template waits, invisible and in its place, so the scan never shows alone first.
  templatesPending?: boolean;
  // The last prefill link opened (`#nuova?…`): its fields are filled once, when the form's data is ready.
  prefill?: PrefillLink | null;
  // "Dividi", given while the shared expenses are switched on (it shows with at least one group).
  split?: SplitTarget;
  // "Aggiungi" pressed in a group: that group is chosen, and what was written stays.
  splitRequest: { id: string } | null;
  // The trips a new expense can belong to (not archived), and the one "Nuova spesa" was opened from. Without a choice, the one under way `today`, unless `tripPreselected` is off.
  // `shown`: the page is the one on screen and there are trips; without any it never changes, so moving between pages does not draw the form again.
  trips: readonly Trip[]; tripRequest: { id: string } | null; tripPreselected: boolean; shown: boolean; today: string;
  // Off in Impostazioni: every expense is a one-off.
  subscriptions: boolean;
  // The expenses registered from the chats ("Storico" of the AI).
  savedEntries: SavedEntries;
  // Opens "Scansioni & AI", from the chat when the AI is not set up.
  onAiSettings: () => void;
};
// `groups`: the personal ones. `ready`: they are loaded and a shared expense can be written now (it needs the server in Avanzata).
// `synced`: the synced ones on hand, `syncedReady` with a network (1 January 2027, on request). `error`: of the personal ones.
export type SplitTarget = Readonly<{ groups: readonly SharedGroup[]; ready: boolean; synced: readonly SharedGroup[]; syncedReady: boolean; error: string | null;
  // The people's pictures, by group.
  pictures: ReadonlyMap<string, ReadonlyMap<string, string>>;
  entries: Readonly<{ has: (id: string) => boolean }>; save: (id: string, data: SharedEntryData) => Promise<RoomSave> }>;


export const ExpenseForm = memo(ExpenseFormView);

const noMerchants: readonly RankedMerchant[] = [];

function ExpenseFormView({ wide, shortcutSlot, frequentCategories, scope, backend, synchronized, categories, store, fundChoices = [], fundNames, defaultFundId, onFunds, defaultCategoryId = '', merchants = noMerchants, descriptions, templates, templatesPending = false, prefill = null, split, splitRequest, trips, tripRequest, tripPreselected, shown, subscriptions, today, savedEntries, onAiSettings }: Props) {
  const { t, currency, formatAmount } = useI18n();
  const haptic = useHaptics();
  const { colors } = useTheme();
  const size = useSizeClass();
  const windowWidth = useWindowWidth();
  const desktop = size === 'expanded';
  // Laptop windows (23 December, on request): tighter sections, so "Salva spesa" stays inside the panel.
  const shortWindow = useShortWindow(comfortableHeight);
  const roomy = desktop && !shortWindow;
  // Narrow phones: short labels in the row of shortcuts.
  const { submission } = store;
  const templateShown = templates !== undefined;
  // The form left unsaved when the app was closed, said above the fields until it is saved or cleared.
  const [restored] = useState(() => readExpenseDraft(scope));
  const [recovered, setRecovered] = useState(restored !== null);
  const [draft, setDraft] = useState<ExpenseDraft>(() => restored?.draft ?? newDraft());
  // The category taken back by hand: the preferred one does not return by itself until the form is cleared.
  const [categoryCleared, setCategoryCleared] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  // Remounts the fields after a saved expense, so the "Altra data" field closes with the cleared draft.
  const [formKey, setFormKey] = useState(0);
  // The template the form was filled from (shown in its field until saved); the fields stay editable afterwards.
  const [templateId, setTemplateId] = useState(restored?.templateId ?? '');
  // Amount and merchant as the last template put them: the next template takes them back if still untouched.
  const [templateFill, setTemplateFill] = useState<TemplateFill>(restored?.templateFill ?? {});
  // "AI" exists only once switched on in Scans & AI (off by default, 21 November). It opens the chat, which holds the scan.
  const { enabled: aiShown } = useReceiptAi().settings;
  const [chat, setChat] = useState(false);
  const [written, setWritten] = useState<Written | null>(null);
  // The page changes a frame later, with the chat gone: an open one holding a text would ask before closing.
  const setupAi = (left: Written) => { setWritten(left.text ? left : null); setChat(false); requestAnimationFrame(onAiSettings); };
  // Locked while sending and while the outcome is uncertain: a retry must resend the same data.
  const busy = submission.status === 'sending' || submission.status === 'uncertain';
  const dataState = store.ready ? 'ready' : store.error ? 'error' : 'loading';
  // "Dividi": the group chosen ('' = not split). The expense is then saved as a shared one: paid by the owner, in equal parts, until
  // another payer, somebody left out or other amounts are chosen under it (2 January 2027, on request: expenses are written only here).
  const [splitId, setSplitId] = useState(restored?.split ?? '');
  const [parts, setParts] = useState(restored?.parts ?? evenSplit);
  const [partsError, setPartsError] = useState<string | null>(null);
  const [splitting, setSplitting] = useState(false);
  const [splitFailed, setSplitFailed] = useState(false);
  const [merchantRefused, setMerchantRefused] = useState(false);
  // One ID per form, shared expense or not, kept with the draft: pressing "Salva" again after an uncertain outcome finds the same expense.
  const entryId = useRef('');
  entryId.current ||= restored?.expenseId ?? crypto.randomUUID();
  const [choosingGroup, setChoosingGroup] = useState(false);
  // Who paid and the parts, on a screen of their own (2 January 2027, on request: before, they opened inside the form).
  const [sharing, setSharing] = useState(false);
  const splitGroups = split ? sortSharedGroups([...split.groups, ...split.synced]) : [];
  const splitGroup = splitGroups.find((group) => group.id === splitId);
  const isSynced = (id: string) => split?.synced.some((group) => group.id === id) ?? false;
  const splitReady = (id: string) => (isSynced(id) ? split?.syncedReady : split?.ready) ?? false;
  // The group not loaded, gone or without a connection: the save waits, or the whole amount would be recorded as the owner's.
  const splitWaiting = split !== undefined && splitId !== '' && !(splitGroup && splitReady(splitId));
  const splitOn = split !== undefined && (splitGroup !== undefined || splitWaiting);
  const splitView = splitGroup && viewSplit(splitGroup, parts, parseAmountMinor(draft.amount), currencyStep(currency));
  // Without a share and without having paid, the owner has no fund to choose; in a synced group, no category either.
  const involved = !splitView || splitView.mine || splitView.owes;
  const enabled = dataState === 'ready' && !busy && !splitting;
  const editable = !splitting && (submission.status === 'draft' || submission.status === 'rejected');
  // The trip: null while nobody chose (the one under way), then its ID or '' for none. Writing settles it, so the currency of what is
  // written never changes by itself, not even past midnight.
  const [tripChoice, setTripChoice] = useState<string | null>(restored ? restored.trip?.id ?? '' : null);
  // In the archive's currency although a trip is chosen: only an amount put by a template or a link. Choosing the trip again undoes it.
  const [paidAtHome, setPaidAtHome] = useState(restored?.trip?.home ?? false);
  const [ownRate, setOwnRate] = useState(restored?.trip?.rate ?? '');
  const underway = (tripPreselected && currentTrip(trips, today)?.id) || '';
  const trip = trips.find((item) => item.id === (tripChoice ?? underway));
  const foreign = trip !== undefined && trip.currency !== currency;
  const abroad = foreign && !paidAtHome;
  const amountCurrency = abroad ? trip.currency : currency;
  const dayRate = useDayRate(trip, currency, shown && editable);
  const rate = ownRate || dayRate;
  const money = useMoney(foreign ? trip.currency : currency, currency);
  // The last one stays drawn while it closes, when the trip is already gone.
  const rateLine = useRef<ReactNode>(null);
  if (abroad) rateLine.current = <RateLine amount={parseAmountMinor(draft.amount)} currency={trip.currency} home={currency} rate={rate} money={money} disabled={!enabled} onRate={setOwnRate} />;
  const changeSplit = (id: string) => {
    setSplitFailed(false);
    setPartsError(null);
    if (id !== splitId) setParts(evenSplit);
    setSplitId(id);
    if (!id) setSharing(false);
  };
  const chooseTrip = (id: string) => { setTripChoice(id); setPaidAtHome(false); setOwnRate(''); if (id) changeSplit(''); };
  // "Nuova spesa" pressed inside a trip.
  const requested = useRef(tripRequest);
  useEffect(() => {
    if (!tripRequest || tripRequest === requested.current || !editable) return;
    requested.current = tripRequest;
    if (tripRequest.id !== trip?.id && trips.some((item) => item.id === tripRequest.id)) chooseTrip(tripRequest.id);
  }, [tripRequest]);

  const notify = useSnackbar();
  const splitAsked = useRef(splitRequest);
  useEffect(() => {
    if (!splitRequest || splitRequest === splitAsked.current || !editable) return;
    splitAsked.current = splitRequest;
    // The amount was in the currency of the trip: said, because the same figure now means something else.
    if (abroad && draft.amount.trim()) notify("Il viaggio è stato tolto: controlla l’importo, ora è nella tua valuta.", 'info');
    if (trip) chooseTrip('');
    changeSplit(splitRequest.id);
  }, [splitRequest]);
  const clear = () => {
    setDraft(newDraft());
    setCategoryCleared(false);
    setErrors({});
    setFormKey((key) => key + 1);
    setTemplateId('');
    setTemplateFill({});
    setRecovered(false);
    changeSplit('');
    setTripChoice(null);
    setPaidAtHome(false);
    setOwnRate('');
    entryId.current = crypto.randomUUID();
  };
  // The draft is cleared only after a verified confirmation (no sending happens here), or once the expense waits on this
  // device for the server (Advanced mode, offline): the next expense can be written meanwhile, and the message says so.
  useEffect(() => {
    if (submission.status !== 'confirmed' && submission.status !== 'queued') return;
    if (submission.status === 'queued') notify('Spesa in attesa di invio. Tieni aperta Nummo fino alla conferma.', 'info');
    clear();
    store.startNew();
  }, [submission.status]);
  // A definitive refusal wrote nothing: the corrected expense is another one.
  useEffect(() => { if (submission.status === 'rejected') entryId.current = crypto.randomUUID(); }, [submission.status]);
  // The draft of an expense already saved: the app was closed before the browser had removed it (services/expenseDraft.ts).
  const alreadySaved = recovered && submission.status === 'draft' && !splitting
    && (store.expenses.some((expense) => expense.id === entryId.current) || Boolean(split?.entries.has(entryId.current)));
  useEffect(() => { if (alreadySaved) clear(); }, [alreadySaved]);
  // Kept while it can still be edited; from "Salva" on only a definitive refusal brings it back (services/expenseDraft.ts).
  useEffect(() => { writeExpenseDraft(scope, editable ? { expenseId: entryId.current, draft, templateId, templateFill, ...(splitId ? { split: splitId, ...(parts === evenSplit ? {} : { parts }) } : {}),
    ...(tripChoice ? { trip: { id: tripChoice, ...(paidAtHome ? { home: true } : {}), ...(ownRate ? { rate: ownRate } : {}) } } : {}) } : null); },
    [scope, editable, submission.status, draft, templateId, templateFill, splitId, parts, tripChoice, paidAtHome, ownRate]);
  // A category deleted in the other section simply stops being selected; without one, the preferred category if it exists.
  const categoryId = existingCategory(draft.categoryId, categories) || (categoryCleared ? '' : existingCategory(defaultCategoryId, categories));
  // Likewise a fund archived or deleted elsewhere; "Nessun fondo" stays an explicit choice.
  const pickedFund = resolveFund(draft.fundId, fundChoices, defaultFundId);
  const fundShown = fundChoices.length > 0 && involved;
  const fundValue = !fundShown ? '' : pickedFund === noFund || fundChoices.some((choice) => choice.fund.id === pickedFund) ? pickedFund : '';
  // Neither a trip nor a shared expense is a subscription: the field is hidden and what was chosen in it comes back afterwards.
  const repeatShown = !trip && !splitOn;
  const current = { ...draft, categoryId, fundId: fundValue === noFund ? '' : fundValue, repeat: draft.repeat && repeatShown && subscriptions };
  const funds = fundChoices.map((choice) => choice.fund);
  const fundMissing = fundShown && fundValue === '' ? { fundId: "Scegli il fondo che paga la spesa, oppure Nessun fondo." } : {};

  const update = (patch: Partial<ExpenseDraft>) => {
    if ('amount' in patch) setPartsError(null);
    if (tripChoice === null) setTripChoice(underway);
    setDraft((previous) => ({ ...previous, ...patch }));
    setErrors((previous) => {
      const next = { ...previous };
      for (const field of Object.keys(patch) as (keyof ExpenseDraft)[]) delete next[field];
      if ('repeat' in patch) delete next.recurrence;
      return next;
    });
  };
  // Fills description, category and fund, and amount and merchant when the template has them (otherwise a value left by the
  // previous template is taken back and one typed by hand stays: `templateOptionalFields`); never the date or the repeat. A category or fund that no longer exists is left to be chosen again.
  const applyTemplate = (id: string) => {
    const template = templates?.find((item) => item.id === id);
    if (!template) return;
    setTemplateId(template.id);
    const filled = draftOfTemplate(template);
    const fundId = template.fund_id === null ? noFund : fundChoices.some((choice) => choice.fund.id === template.fund_id) ? template.fund_id : '';
    // Its amount is in the archive's currency.
    if (template.amount_minor !== null) setPaidAtHome(true);
    const optional = templateOptionalFields(template, { amount: draft.amount, merchant: draft.merchant ?? '' }, templateFill);
    setTemplateFill(optional.fill);
    update({ description: filled.description, categoryId: existingCategory(template.category_id, categories), fundId, ...optional.patch });
  };
  // A prefill link fills only the fields it carries (replacing what they held) and never saves: "Salva" stays the user's.
  // Category and fund are matched by name when the data is ready; values that cannot be used are left out and said.
  const prefilled = useRef<PrefillLink | null>(null);
  useEffect(() => {
    if (!prefill || prefill === prefilled.current || !enabled) return;
    prefilled.current = prefill;
    const { patch, ignored } = resolvePrefill(prefill, categories, funds, currency);
    if (Object.keys(patch).length > 0) {
      setTemplateId('');
      setTemplateFill({});
      if (patch.amount) setPaidAtHome(true);
      update(patch);
    }
    if (ignored > 0) notify("Alcuni valori del link non sono stati usati: controlla i campi prima di salvare.", 'info');
  }, [prefill, enabled]);
  // Leaving a field empty is not an error yet: missing values are reported on save.
  const validateField = (field: BaseField) => {
    if (!current[field].trim()) return;
    const result = validateDraft(current, categories, undefined, funds, merchants, amountCurrency);
    setErrors((previous) => ({ ...previous, [field]: result.ok ? undefined : result.errors[field] }));
  };
  const categoryMissing = categories.length === 0 ? "Crea prima una categoria nella sezione Categorie." : "Seleziona una categoria.";
  const categoryOptional = splitOn && isSynced(splitId) && !involved;
  const saveShared = async (group: SharedGroup, payer: string, shares: readonly SharedShare[], data: Parameters<ExpenseStore['submit']>[0]) => {
    if (!split) return;
    const merchant = merchantText(draft.merchant ?? '', merchants);
    setSplitting(true);
    setSplitFailed(false);
    try {
      const saved = await split.save(entryId.current, { group_id: group.id, kind: 'expense', amount_minor: data.amount_minor, date: data.expense_date, description: data.description,
        payer_id: payer, shares, category_id: data.category_id, fund_id: data.fund_id ?? null, ...(merchant ? { merchant } : {}) });
      setMerchantRefused(saved === 'refused');
      if (saved === 'failed' || saved === 'refused') { setSplitFailed(true); return; }
      clear();
      if (saved === 'saved') notify("Spesa condivisa salvata.");
      else notify("Spesa salvata nel gruppo, ma categoria e fondo non sono stati registrati. Aprila da Condivise e confermali.", 'info');
    } finally { setSplitting(false); }
  };
  const save = () => {
    if (splitWaiting) return;
    // Today is resolved here, at save time, so a form left open past midnight is not stale. The merchant of a shared expense is
    // also its description when that is empty.
    const result = validateDraft(splitGroup ? { ...current, description: current.description.trim() || (draft.merchant ?? '') } : current, categories, undefined, funds, merchants, amountCurrency);
    const shared = splitView && splitShares(splitView);
    setPartsError(shared?.error ?? null);
    const missing = { ...(current.categoryId || categoryOptional ? {} : { categoryId: categoryMissing }), ...fundMissing };
    if (!result.ok || Object.keys(missing).length > 0) { setErrors({ ...(result.ok ? {} : result.errors), ...missing }); return; }
    // The reason is written on the screen of the parts.
    if (shared?.error) { setSharing(true); return; }
    const paid = paidAbroad(result.data.amount_minor, amountCurrency, rate, currency);
    if (!paid) { setErrors({ amount: 'L’importo convertito è troppo grande.' }); return; }
    writeExpenseDraft(scope, null);
    if (splitGroup && splitView && shared?.shares) { void saveShared(splitGroup, splitView.payer, shared.shares, result.data); return; }
    store.submit({ ...result.data, ...paid, ...(trip ? { trip_id: trip.id } : {}) }, result.merchant, entryId.current);
  };

  // The button and Enter in the amount (28 December, on request), under the same conditions.
  const canSave = enabled && !splitWaiting;
  const pressSave = () => { if (!canSave) return; haptic(); save(); };

  const splitShown = split !== undefined && (splitGroups.length > 0 || splitOn);
  const tripShown = trips.length > 0;
  const shortcuts = [aiShown, templateShown, splitShown, tripShown].filter(Boolean).length;
  // Three with their names in little room: less padding.
  const crowded = size === 'compact' && shortcuts === 3;
  // Large system text: each as wide as its label, on more rows, instead of cut.
  const enlarged = useTextScale() > 1.15 && size === 'compact';
  // Three or four on a phone: icons only (ShortcutTile).
  const tiles = size === 'compact' && shortcuts >= 3 && !enlarged;
  const shortcut = [styles.shortcut, enlarged && styles.natural, wide && styles.labelled];
  const look = { named: !tiles, tight: crowded, style: tiles ? undefined : shortcut };
  const heroGap = roomy ? spacing.md : spacing.sm;
  const chooseSplit = (id: string) => { setChoosingGroup(false); changeSplit(id); if (id) setSharing(true); };
  // Opens the screen of the parts; with more than one group and none chosen, it asks which one first. A group that is gone is taken off or changed.
  const severalGroups = splitGroups.length > 1;
  const splitName = severalGroups && splitGroup ? splitGroup.name : t("Dividi");
  const splitLabel = splitGroup ? t("Diviso con {p0}. Cambia divisione", { p0: splitGroup.name }) : splitOn && !severalGroups ? t("Non dividere") : t("Dividi con un gruppo");
  const splitOff = !enabled || templatesPending || current.repeat || trip !== undefined || (!splitOn && !splitGroups.some((group) => splitReady(group.id)));
  const pressSplit = () => { if (splitGroup) setSharing(true); else if (severalGroups) setChoosingGroup(true); else chooseSplit(splitOn ? '' : splitGroups[0]?.id ?? ''); };
  // Abbonamento is as far from the fields above as they are from one another.
  const columns = size !== 'compact';
  const formGap = roomy ? spacing.xl : spacing.sm;
  const startDate = draft.date || civilToday();
  // Fondo follows Categoria: beside it from medium, below it on phones (17 November, on request).
  const fundField = fundShown ? <FundField repay={splitView?.owes} choices={fundChoices} value={fundValue} error={errors.fundId} disabled={!enabled}
    onChange={(fundId) => update({ fundId })} /> : null;
  // The owner's part; null while the amount is missing.
  const ownPart = splitView?.people[0]?.amount ?? null;
  const pickCategory = (id: string) => { setCategoryCleared(id === ''); update({ categoryId: id }); };
  const Repeat = wide ? RepeatTiles : RepeatField;
  const repeat = (
    <Repeat repeat={draft.repeat} recurrence={draft.recurrence}
      error={errors.recurrence} disabled={!enabled} onRepeatChange={(value) => update({ repeat: value })}
      onRecurrenceChange={(recurrence) => update({ recurrence })}>
      <RepeatOptions draft={draft} startDate={startDate} errors={errors} disabled={!enabled} wide={size !== 'compact'} onChange={update} />
    </Repeat>
  );

  const shortcutRow = shortcuts > 0 && <View pointerEvents={templatesPending ? 'none' : 'auto'} aria-hidden={templatesPending || undefined}
          style={[styles.shortcuts, enlarged && styles.wrap, rowFade, { opacity: templatesPending ? 0 : 1 }]}>
          {aiShown && <ShortcutTile {...look} tint={{ background: colors.primaryContainer, label: colors.onPrimaryContainer }} icon={iconShapes.sparkles} label={t("AI")} disabled={!enabled || templatesPending} onPress={() => setChat(true)} />}
          {templateShown && <TemplatePicker tile={tiles} tight={crowded} style={shortcut} templates={templates} categories={categories} fundNames={fundNames} disabled={!enabled}
            value={templates.some((item) => item.id === templateId) ? templateId : ''} onChange={applyTemplate} />}
          {/* A tap splits in equal parts among the whole group (26 December, on request) and opens who paid and the parts. One-off only: a subscription is not split. */}
          {splitShown && <ShortcutTile {...look} selected={splitOn} dialog={splitGroup !== undefined || severalGroups || !splitOn} icon={iconShapes.users} label={splitName} accessibilityLabel={splitLabel} disabled={splitOff} onPress={pressSplit} />}
          {tripShown && <TripPicker tile={tiles} tight={crowded} trips={trips} value={trip?.id ?? ''} onChange={chooseTrip} disabled={!enabled || templatesPending} style={shortcut} />}
          {sharing && splitGroup && splitView && <SplitScreen group={splitGroup} state={parts} view={splitView} pictures={split?.pictures.get(splitGroup.id) ?? null} disabled={!enabled} error={partsError}
            onGroup={severalGroups ? () => setChoosingGroup(true) : undefined} onChange={(next) => { setParts(next); setPartsError(null); }} onRemove={() => changeSplit('')} onClose={() => setSharing(false)} />}
          {choosingGroup && split && <ChoiceScreen whole selectedSuffix={t(", selezionato")} label={t("Dividi con")} value={splitId} onChoose={chooseSplit} onClose={() => setChoosingGroup(false)}
            options={[{ value: '', label: t("Non dividere") }, ...splitGroups.map((group) => ({ value: group.id, label: group.name, ...(isSynced(group.id) ? { trailing: <SyncedBadge />, spoken: t("Sincronizzato") } : {}) }))]} />}
        </View>;
  const fields = <>
      <View>
        <NewExpenseFields key={formKey} values={current} errors={errors} categories={categories} dataState={dataState} disabled={!enabled} columns={columns} optionalCategory={categoryOptional}
          fund={fundField ?? undefined} merchant={draft.merchant ?? ''} merchants={merchants} merchantError={errors.merchant} descriptions={descriptions}
          onChange={(field, value) => { if (field === 'categoryId') pickCategory(value); else update({ [field]: value }); }} onMerchant={(merchant) => update({ merchant })} onBlur={validateField} />
        {/* On the first row. On desktop it lies on the panel alone. */}
        <SnowPile radius={radius.input} />
      </View>
      {/* Opens and closes with "Dividi" and the trip (27 December, on request). The gap above closes with it. */}
      {subscriptions && <Disclosure grow gentle appear={false} open={repeatShown} style={{ marginTop: -formGap }}>
        <View style={{ paddingTop: columns ? spacing.md : spacing.sm }}>{repeat}</View>
      </Disclosure>}
  </>;
  return (
    <View style={styles.page}>
    <View style={[styles.form, roomy && styles.formDesktop]}>
      {/* One of the app's rows, as in the other pages (1 January 2027, on request: the tinted disc and the low card were only here). */}
      {recovered && !alreadySaved && !isEmptyDraft(draft) && <View role="status"><ListGroup>
        <PlainRow icon={iconShapes.pencil} title={t("Bozza recuperata")} subtitle={t("Non è ancora salvata")}
          trailing={<Button mode="text" compact disabled={!enabled} onPress={clear}>{t("Svuota")}</Button>} />
      </ListGroup></View>}
      {aiShown && chat && <QuickEntry subscriptions={subscriptions} trip={trip && { ...trip, rate: dayRate }} trips={trips} categories={categories} choices={fundChoices} groups={split?.groups ?? []} defaultFundId={defaultFundId}
        defaultCategoryId={existingCategory(defaultCategoryId, categories)}
        backend={backend} saved={savedEntries} ready={synchronized && (!split || split.ready)}
        merchants={merchants} written={written} onSetup={setupAi} onClose={() => { setWritten(null); setChat(false); }} />}
      <View style={wide ? styles.sides : styles.column}>
      <View style={wide ? styles.written : [styles.column, { gap: formGap }]}>
      {/* The amount first, large, with the shortcuts that fill the form under it. */}
      <View style={[styles.hero, size === 'compact' && styles.heroTight, roomy && styles.heroRoomy, wide && styles.heroStart]}>
        <ArchiveCurrency currency={amountCurrency}><AmountHero key={formKey} unit={foreign ? (abroad ? money.sign : money.homeSign) : undefined} tight={size === 'compact'} start={wide} largest={!wide ? undefined : shortWindow ? 72 : 96} value={draft.amount} error={errors.amount} disabled={!enabled} room={wide ? (windowWidth - wideFrame) * 5 / 11 : Math.min(windowWidth - spacing.lg * 2 - spacing.sm, heroRoom)}
          onChange={(amount) => update({ amount })} onBlur={() => validateField('amount')} onSubmit={pressSave} /></ArchiveCurrency>
        {/* Opens while Abbonamento closes, with the same curve, and the other way round (27 December, on request). The gap above moves with it. */}
        <Disclosure grow gentle appear={false} open={abroad} style={{ maxWidth: '100%', marginTop: -heroGap }}>
          <View style={{ paddingTop: heroGap }}>{rateLine.current}</View>
        </Disclosure>
        {!wide && shortcutRow}
      </View>
      {wide ? <NewExpenseFields key={formKey} textOnly values={current} errors={errors} categories={categories} dataState={dataState} disabled={!enabled} columns={false} optionalCategory={categoryOptional}
        merchant={draft.merchant ?? ''} merchants={merchants} merchantError={errors.merchant} descriptions={descriptions}
        onChange={(field, value) => { if (field === 'categoryId') pickCategory(value); else update({ [field]: value }); }} onMerchant={(merchant) => update({ merchant })} onBlur={validateField} /> : fields}
      {store.error && <HelperText type="error" accessibilityRole="alert">{t(store.error)}</HelperText>}
      {/* Why "Salva spesa" is off. */}
      {splitWaiting && <Text variant="bodySmall" role="status" style={{ color: colors.onSurfaceVariant }}>{splitGroup || !split?.ready ? t("Le modifiche richiedono la connessione e dati sincronizzati.") : t("Il gruppo scelto non è disponibile. Attendi, oppure tocca Dividi per toglierlo o cambiarlo.")}</Text>}
      {/* The button has only its icon: the trip, which may have been chosen by itself, is named here. */}
      {tiles && trip && <Text variant="bodySmall" role="status" style={{ color: colors.onSurfaceVariant }}>{t("Viaggio: {p0}", { p0: trip.name })}</Text>}
      {/* What the screen of the parts holds, now that it is out of sight. */}
      {splitView && <Text variant="bodySmall" role="status" style={{ color: colors.onSurfaceVariant }}>{[tiles && severalGroups && splitGroup!.name, t("Paga: {p0}", { p0: personName(splitGroup, splitView.payer, t) }),
        ownPart !== null && t("La tua quota: {p0}", { p0: formatAmount(ownPart) })].filter(Boolean).join(' · ')}</Text>}
      {splitGroup && isSynced(splitId) && !splitWaiting && <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{involved ? t("Il gruppo riceve anche i nomi della categoria e dell’esercente. Il fondo lo vedi solo tu.") : t("Il gruppo riceve anche i nomi della categoria e dell’esercente.")}</Text>}
      {splitFailed && (isSynced(splitId) || split?.error) && <HelperText type="error" accessibilityRole="alert">{t(isSynced(splitId) ? merchantRefused ? roomMerchantRefused : roomSaveFailed : split!.error!)}</HelperText>}
      {submission.status === 'rejected' && (
        <HelperText type="error" accessibilityRole="alert">{t(submission.message)}</HelperText>
      )}
      {/* Save follows all fields in the scroll flow, including expanded recurrence and price options. */}
      <View {...{ dataSet: submission.status === 'uncertain' ? undefined : { formActions: 'true' } }} style={[styles.footer, wide && styles.footerInView]}>
        {submission.status === 'uncertain' ? (
          <>
            <Text accessibilityRole="alert">
              {t("Conferma non ancora disponibile: controlla lo stato e l’elenco prima di inserire di nuovo la spesa.")}</Text>
            <View style={styles.actions}><Button mode="contained" onPress={store.retry}>{t("Verifica sul server")}</Button></View>
          </>
        ) : (
          <View style={[styles.actions, size === 'medium' && styles.mediumSubmitGap]}>
            <Button mode="contained" onPress={pressSave} disabled={!canSave} loading={submission.status === 'sending' || splitting}
              contentStyle={styles.button} labelStyle={styles.label} style={styles.submit}>
              {submission.status === 'sending' ? t("In attesa di conferma…") : t("Salva spesa")}
            </Button>
          </View>
        )}
      </View>
      </View>
      {wide && <>
        <View style={[styles.line, { backgroundColor: colors.outlineVariant }]} />
        <View key={formKey} style={[styles.chosen, shortWindow && styles.chosenTight]}>
          <DateTiles value={draft.date} error={errors.date} disabled={!enabled} onChange={(date) => update({ date })} />
          {dataState === 'ready' && categories.length > 0 && <CategoryTiles categories={categories} frequent={frequentCategories} value={categoryId} error={errors.categoryId} disabled={!enabled} onChange={pickCategory} />}
          {fundShown && <FundTiles repay={splitView?.owes} choices={fundChoices} value={fundValue} error={errors.fundId} disabled={!enabled} onChange={(fundId) => update({ fundId })} />}
          {fundChoices.length === 0 && onFunds && <NoFundTiles disabled={!enabled} onFunds={onFunds} />}
          {subscriptions && <Disclosure grow gentle appear={false} open={repeatShown}>{repeat}</Disclosure>}
        </View>
      </>}
      </View>
      {wide && shortcutSlot && createPortal(shortcutRow, shortcutSlot)}
    </View>
    </View>
  );
}

// Below this window height the desktop form takes tighter gaps.
const comfortableHeight = 820;
// Wide windows: the width of the right column (`styles.chosen`), for the shortcuts above it (1 January 2027, on request).
export const chosenWidth = `calc((100% - ${spacing.xxl * 2 + 1}px) * 6 / 11)`;
// Wide windows: what is not the two columns (drawer, margins, panel padding, the line between them).
const wideFrame = 427;
// The widest the amount gets on large windows.
const heroRoom = 560;

// Scan and Template appear together, with a short fade, once the templates are known.
const rowFade = transition(['opacity']);

const styles = StyleSheet.create({
  // As tall as the page: "Salva spesa" stays at its foot.
  page: { width: '100%', flexGrow: 1 },
  column: { flexGrow: 1 },
  // Written on the left, chosen on the right; the button stays in view while the right side scrolls.
  sides: { flexGrow: 1, flexDirection: 'row', gap: spacing.xxl },
  written: { flexGrow: 5, flexShrink: 1, flexBasis: 0, minWidth: 0, gap: spacing.sm },
  chosen: { flexGrow: 6, flexShrink: 1, flexBasis: 0, minWidth: 0, gap: spacing.xl },
  chosenTight: { gap: spacing.sm },
  line: { width: 1 },
  footerInView: { position: 'sticky', bottom: spacing.xxl, zIndex: 1 } as object,
  form: { width: '100%', flexGrow: 1, gap: spacing.sm },
  hero: { alignItems: 'center', gap: spacing.sm, paddingBottom: spacing.lg },
  // Phones: on a Pixel 8 with its system bars "Salva spesa" ended against the navigation (26 December, user's report).
  heroTight: { paddingBottom: spacing.xs },
  heroStart: { alignItems: 'flex-start' },
  heroRoomy: { paddingVertical: spacing.xl, gap: spacing.md },
  // All as long as one another (26 December, on request), in one row at every width.
  shortcuts: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, width: '100%' },
  shortcut: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, maxWidth: 192 },
  // Beside the title, over the whole right column: each from the length of its name.
  labelled: { flexBasis: 'auto', maxWidth: 'none' } as object,
  wrap: { flexWrap: 'wrap' },
  natural: { flexBasis: 'auto', maxWidth: '100%' },
  formDesktop: { gap: spacing.xl },
  footer: { gap: spacing.md, marginTop: 'auto' },
  actions: { flexDirection: 'row' },
  mediumSubmitGap: { marginTop: spacing.sm },
  // Full width at every size, pill-shaped (user's request, 21 November): the one primary action of the page.
  submit: { flexGrow: 1, borderRadius: radius.pill },
  label: { fontSize: 16, fontWeight: '600', letterSpacing: 0.1 },
  button: { minHeight: layout.controlHeight },
});
