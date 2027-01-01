import { FieldCard } from '../../components/ActionList';
import { transition } from '../../theme/motion';
import { ArchiveCurrency, useI18n } from '../../i18n/I18nProvider';
import { currentTrip, paidAbroad, type Trip } from '../../domain/trip';
import { RateLine, TripPicker } from '../trips/TripPicker';
import { useMoney } from '../trips/tripText';
import { useDayRate } from '../trips/useDayRate';
import { existingCategory } from '../categories/preferredCategories';
import { closeAllScreens } from '../../components/ScreenLayer';
import { InSidePanel } from '../../components/sidePanel';
import { memo, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { useHaptics } from '../../components/Haptics';
import { useSnackbar } from '../../components/SnackbarHost';
import { glassSurface } from '../../theme/theme';
import { layout, motion, radius, spacing } from '../../theme/tokens';
import { useTextScale } from '../../theme/useTextScale';
import { useShortWindow, useSizeClass, useWindowWidth } from '../../theme/useSizeClass';
import { newDraft, parseAmountMinor, validateDraft, type ExpenseDraft, type FieldErrors } from '../../domain/expense';
import type { Category } from '../../domain/category';
import { isEmptyDraft, readExpenseDraft, writeExpenseDraft } from '../../services/expenseDraft';
import { AmountHero } from './AmountHero';
import type { BaseField } from './ExpenseFields';
import type { ExpenseStore } from './expenseStore';
import { NewExpenseFields } from './NewExpenseFields';
import { PromoField } from './PriceSchedule';
import { TrialField } from './TrialField';
import { RepeatField } from './RepeatField';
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
import type { RankedMerchant } from '../../domain/merchant';
import { draftOfTemplate, templateOptionalFields, type TemplateFill, type TemplateRecord } from '../../domain/template';
import { TemplatePicker } from '../templates/TemplatePicker';
import { currencyStep } from '../../domain/currency';
import { equalShares, type SharedEntryData, type SharedGroup } from '../../domain/sharedExpense';
import { ChoiceScreen } from '../../components/ChoiceScreen';
import { Disclosure } from '../../components/Disclosure';
import { resolvePrefill, type PrefillLink } from '../../domain/prefillLink';

// `fundChoices`: funds that can pay a new expense (active ones); none = the fund field is not shown.
// Categories are created only in the Categories page, never from this form.
type Props = {
  // The archive (`local` or the UID): the unsaved form is kept on this device for it.
  scope: string; backend: DataStore; synchronized: boolean;
  categories: readonly Category[]; store: ExpenseStore; fundChoices?: readonly FundChoice[]; fundNames: ReadonlyMap<string, string>; defaultFundId?: string;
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
  // The trips a new expense can belong to (not archived), and the one "Nuova spesa" was opened from. Without a choice, the one under way `today`, unless `tripPreselected` is off.
  // `shown`: the page is the one on screen and there are trips; without any it never changes, so moving between pages does not draw the form again.
  trips: readonly Trip[]; tripRequest: { id: string } | null; tripPreselected: boolean; shown: boolean; today: string;
  // "AI" pressed in the navigation: opens the chat, once per object.
  aiRequest: object | null;
  // Off in Impostazioni: every expense is a one-off.
  subscriptions: boolean;
  // The expenses registered from the chats ("Storico" of the AI).
  savedEntries: SavedEntries;
  // Opens "Scansioni & AI", from the chat when the AI is not set up.
  onAiSettings: () => void;
};
// `ready`: the groups are loaded and a shared expense can be written now (it needs the server in Avanzata).
export type SplitTarget = Readonly<{ groups: readonly SharedGroup[]; ready: boolean; error: string | null; entries: ReadonlyMap<string, unknown>; save: (id: string, data: SharedEntryData) => Promise<boolean> }>;


export const ExpenseForm = memo(ExpenseFormView);

const noMerchants: readonly RankedMerchant[] = [];

function ExpenseFormView({ scope, backend, synchronized, categories, store, fundChoices = [], fundNames, defaultFundId, defaultCategoryId = '', merchants = noMerchants, descriptions, templates, templatesPending = false, prefill = null, split, trips, tripRequest, aiRequest, tripPreselected, shown, subscriptions, today, savedEntries, onAiSettings }: Props) {
  const { t, currency } = useI18n();
  const haptic = useHaptics();
  const { colors } = useTheme();
  // Beside the page (wide windows): as on a tablet, in one column, with the amount in the height left.
  const beside = useContext(InSidePanel);
  const windowSize = useSizeClass();
  const size = beside ? 'medium' : windowSize;
  const windowWidth = useWindowWidth();
  const desktop = size === 'expanded';
  // Laptop windows (23 December, on request): tighter sections, so "Salva spesa" stays inside the panel.
  const shortWindow = useShortWindow(beside ? oneColumnHeight : comfortableHeight);
  const roomy = desktop && !shortWindow;
  // Narrow phones: short labels in the row of shortcuts.
  const narrow = size === 'compact' && windowWidth < 380;
  const { submission } = store;
  const templateShown = templates !== undefined;
  // The form left unsaved when the app was closed, said above the fields until it is saved or cleared.
  const [restored] = useState(() => readExpenseDraft(scope));
  const [recovered, setRecovered] = useState(restored !== null);
  const [draft, setDraft] = useState<ExpenseDraft>(() => restored?.draft ?? newDraft());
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
  // "Dividi": the group chosen ('' = not split). The expense is then saved as a shared one, paid by the owner, in equal parts.
  const [splitId, setSplitId] = useState(restored?.split ?? '');
  const [splitting, setSplitting] = useState(false);
  const [splitFailed, setSplitFailed] = useState(false);
  // One ID per form, shared expense or not, kept with the draft: pressing "Salva" again after an uncertain outcome finds the same expense.
  const entryId = useRef('');
  entryId.current ||= restored?.expenseId ?? crypto.randomUUID();
  const [choosingGroup, setChoosingGroup] = useState(false);
  const splitGroup = split?.groups.find((group) => group.id === splitId);
  // Groups not loaded or no connection: the save waits, or the whole amount would be recorded as the owner's.
  const splitWaiting = split !== undefined && splitId !== '' && !split.ready;
  const splitOn = split !== undefined && (splitGroup !== undefined || splitWaiting);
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
  const chooseTrip = (id: string) => { setTripChoice(id); setPaidAtHome(false); setOwnRate(''); if (id) { setSplitId(''); setSplitFailed(false); } };
  // "Nuova spesa" pressed inside a trip.
  const requested = useRef(tripRequest);
  useEffect(() => {
    if (!tripRequest || tripRequest === requested.current || !editable) return;
    requested.current = tripRequest;
    if (tripRequest.id !== trip?.id && trips.some((item) => item.id === tripRequest.id)) chooseTrip(tripRequest.id);
  }, [tripRequest]);

  const notify = useSnackbar();
  const clear = () => {
    setDraft(newDraft());
    setErrors({});
    setFormKey((key) => key + 1);
    setTemplateId('');
    setTemplateFill({});
    setRecovered(false);
    setSplitId('');
    setSplitFailed(false);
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
  useEffect(() => { writeExpenseDraft(scope, editable ? { expenseId: entryId.current, draft, templateId, templateFill, ...(splitId ? { split: splitId } : {}),
    ...(tripChoice ? { trip: { id: tripChoice, ...(paidAtHome ? { home: true } : {}), ...(ownRate ? { rate: ownRate } : {}) } } : {}) } : null); },
    [scope, editable, submission.status, draft, templateId, templateFill, splitId, tripChoice, paidAtHome, ownRate]);
  // A category deleted in the other section simply stops being selected; without one, the preferred category if it exists.
  const categoryId = existingCategory(draft.categoryId, categories) || existingCategory(defaultCategoryId, categories);
  // Likewise a fund archived or deleted elsewhere; "Nessun fondo" stays an explicit choice.
  const pickedFund = resolveFund(draft.fundId, fundChoices, defaultFundId);
  const fundValue = pickedFund === noFund || fundChoices.some((choice) => choice.fund.id === pickedFund) ? pickedFund : '';
  // Neither a trip nor a shared expense is a subscription: the field is hidden and what was chosen in it comes back afterwards.
  const repeatShown = !trip && !splitOn;
  const current = { ...draft, categoryId, fundId: fundValue === noFund ? '' : fundValue, repeat: draft.repeat && repeatShown && subscriptions };
  const funds = fundChoices.map((choice) => choice.fund);
  const fundMissing = fundChoices.length > 0 && fundValue === '' ? { fundId: "Scegli il fondo che paga la spesa, oppure Nessun fondo." } : {};

  const update = (patch: Partial<ExpenseDraft>) => {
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
  // previous template is taken back and one typed by hand stays: `templateOptionalFields`); never the date or the repeat. A category or fund that no longer exists is left to be chosen again. "Nessun template" clears the whole form,
  // as after a saved expense (user's request, 21 November), whether or not it had been filled from a template.
  const applyTemplate = (id: string) => {
    const template = templates?.find((item) => item.id === id);
    if (!template) { clear(); return; }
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
  const aiRequested = useRef(aiRequest);
  useEffect(() => {
    if (!aiRequest || aiRequest === aiRequested.current || dataState === 'loading') return;
    aiRequested.current = aiRequest;
    // Like its button in the form. Another screen of the form closes first; the chat already open stays as it is.
    if (!enabled || chat || !closeAllScreens(beside ? 'side' : 'all')) return;
    setChat(true);
  }, [aiRequest, dataState]);
  // Leaving a field empty is not an error yet: missing values are reported on save.
  const validateField = (field: BaseField) => {
    if (!current[field].trim()) return;
    const result = validateDraft(current, categories, undefined, funds, merchants, amountCurrency);
    setErrors((previous) => ({ ...previous, [field]: result.ok ? undefined : result.errors[field] }));
  };
  const categoryMissing = categories.length === 0 ? "Crea prima una categoria nella sezione Categorie." : "Seleziona una categoria.";
  const saveShared = async (group: SharedGroup, data: Parameters<ExpenseStore['submit']>[0]) => {
    const shares = equalShares(data.amount_minor, [group.self_id, ...group.people.map((person) => person.id)], currencyStep(currency));
    if (!shares || !split) { setErrors({ amount: 'L’importo è troppo piccolo per dividerlo.' }); return; }
    setSplitting(true);
    setSplitFailed(false);
    try {
      const saved = await split.save(entryId.current, { group_id: group.id, kind: 'expense', amount_minor: data.amount_minor, date: data.expense_date, description: data.description,
        payer_id: group.self_id, shares, category_id: data.category_id, fund_id: data.fund_id ?? null });
      if (saved) { clear(); notify("Spesa condivisa salvata."); }
      else setSplitFailed(true);
    } finally { setSplitting(false); }
  };
  const save = () => {
    if (splitWaiting) return;
    // Today is resolved here, at save time, so a form left open past midnight is not stale. A shared expense has no merchant: it
    // becomes the description when that is empty.
    const result = validateDraft(splitGroup ? { ...current, description: current.description.trim() || (draft.merchant ?? ''), merchant: '' } : current, categories, undefined, funds, merchants, amountCurrency);
    if (!result.ok) {
      setErrors({ ...result.errors, ...(current.categoryId ? {} : { categoryId: categoryMissing }), ...fundMissing });
      return;
    }
    if (!current.categoryId || fundMissing.fundId) {
      setErrors({ ...(current.categoryId ? {} : { categoryId: categoryMissing }), ...fundMissing });
      return;
    }
    const paid = paidAbroad(result.data.amount_minor, amountCurrency, rate, currency);
    if (!paid) { setErrors({ amount: 'L’importo convertito è troppo grande.' }); return; }
    writeExpenseDraft(scope, null);
    if (splitGroup) { void saveShared(splitGroup, result.data); return; }
    store.submit({ ...result.data, ...paid, ...(trip ? { trip_id: trip.id } : {}) }, result.merchant, entryId.current);
  };

  // The button and Enter in the amount (28 December, on request), under the same conditions.
  const canSave = enabled && !splitWaiting;
  const pressSave = () => { if (!canSave) return; haptic(); save(); };

  const splitShown = split !== undefined && (split.groups.length > 0 || splitOn);
  const tripShown = trips.length > 0;
  // On desktop it is in the navigation, beside Nuova spesa (1 January, on request).
  const aiButton = aiShown && windowSize !== 'expanded';
  const shortcuts = [aiButton, templateShown, splitShown, tripShown].filter(Boolean).length;
  // Three with large system text: less padding, and no template icon.
  const crowded = (size === 'compact' || beside) && shortcuts === 3;
  // Large system text: each as wide as its label, on more rows, instead of cut.
  const enlarged = useTextScale() > 1.15 && size === 'compact';
  // Three or four on a phone: icons only, and the one that is on widens with its name (ShortcutTile).
  const tiles = beside ? shortcuts > 3 : size === 'compact' && shortcuts >= 3 && !enlarged;
  const shortcut = [styles.shortcut, enlarged && styles.natural];
  const heroGap = roomy ? spacing.md : spacing.sm;
  const chooseSplit = (id: string) => { setChoosingGroup(false); setSplitFailed(false); setSplitId(id); };
  // One group: a plain switch. More: the button asks which one, or none.
  const severalGroups = (split?.groups.length ?? 0) > 1;
  const splitName = severalGroups && splitGroup ? splitGroup.name : t("Dividi");
  const splitLabel = splitOn ? (severalGroups && splitGroup ? t("Diviso con {p0}. Cambia gruppo", { p0: splitGroup.name }) : t("Non dividere")) : t("Dividi in parti uguali con un gruppo");
  const splitOff = !enabled || templatesPending || current.repeat || trip !== undefined || (!splitOn && !split?.ready);
  const pressSplit = () => { if (severalGroups) setChoosingGroup(true); else chooseSplit(splitOn ? '' : split?.groups[0]?.id ?? ''); };
  const startDate = draft.date || civilToday();
  const billingStart = draft.trial && draft.firstPaymentDate ? draft.firstPaymentDate : startDate;
  // Fondo follows Categoria: beside it from medium, below it on phones (17 November, on request).
  const fundField = fundChoices.length > 0 ? <FundField choices={fundChoices} value={fundValue} error={errors.fundId} disabled={!enabled}
    onChange={(fundId) => update({ fundId })} /> : null;
  const repeat = (
    <RepeatField repeat={draft.repeat} recurrence={draft.recurrence}
      error={errors.recurrence} disabled={!enabled} onRepeatChange={(value) => update({ repeat: value })}
      onRecurrenceChange={(recurrence) => update({ recurrence })}>
      <FieldCard><TrialField enabled={draft.trial} firstPaymentDate={draft.firstPaymentDate} startDate={startDate}
        error={errors.firstPaymentDate} disabled={!enabled} onChange={update} /></FieldCard>
      <FieldCard><PromoField value={draft.promo} amount={draft.promoAmount} after={draft.promoAfter} firstAmount={draft.amount}
        recurrence={draft.recurrence} startDate={billingStart} disabled={!enabled}
        errors={{ amount: errors.promoAmount, after: errors.promoAfter }} onChange={update} /></FieldCard>
    </RepeatField>
  );

  return (
    <View style={styles.page}>
    <View style={[styles.form, roomy && styles.formDesktop]}>
      {/* A card like the fields, noticed for its icon (25 December, on request: the full tonal colour was too much). */}
      {recovered && !alreadySaved && !isEmptyDraft(draft) && <View role="status" style={[styles.recovered, glassSurface(colors)]}>
        <View aria-hidden style={[styles.recoveredIcon, { backgroundColor: colors.primaryContainer }]}><SvgIcon shape={iconShapes.pencil} size={18} color={colors.onPrimaryContainer} /></View>
        <View style={styles.recoveredText}>
          <Text variant="titleSmall">{t("Bozza recuperata")}</Text>
          <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Non è ancora salvata")}</Text>
        </View>
        <Button mode="text" labelStyle={styles.recoveredAction} disabled={!enabled} onPress={clear}>{t("Svuota")}</Button>
      </View>}
      {aiShown && chat && <QuickEntry subscriptions={subscriptions} trip={trip && { ...trip, rate: dayRate }} trips={trips} categories={categories} choices={fundChoices} groups={split?.groups ?? []} defaultFundId={defaultFundId}
        defaultCategoryId={existingCategory(defaultCategoryId, categories)}
        backend={backend} saved={savedEntries} ready={synchronized && (!split || split.ready)}
        merchants={merchants} written={written} onSetup={setupAi} onClose={() => { setWritten(null); setChat(false); }} />}
      {/* The amount first, large, with the shortcuts that fill the form under it. */}
      <View style={[styles.hero, size === 'compact' && styles.heroTight, roomy && styles.heroRoomy, beside && styles.grow]}>
        {beside && <View style={styles.grow} />}
        <ArchiveCurrency currency={amountCurrency}><AmountHero key={formKey} unit={foreign ? (abroad ? money.sign : money.homeSign) : undefined} tight={size === 'compact'} largest={beside && !shortWindow ? 88 : undefined} value={draft.amount} error={errors.amount} disabled={!enabled} room={beside ? Math.min(600, Math.max(480, windowWidth * 0.3)) - spacing.xxl * 2 - 2 : Math.min(windowWidth - spacing.lg * 2 - spacing.sm, heroRoom)}
          onChange={(amount) => update({ amount })} onBlur={() => validateField('amount')} onSubmit={pressSave} /></ArchiveCurrency>
        {/* Opens while Abbonamento closes, with the same curve, and the other way round (27 December, on request). The gap above moves with it. */}
        <Disclosure grow gentle appear={false} open={abroad} style={{ maxWidth: '100%', marginTop: -heroGap }}>
          <View style={{ paddingTop: heroGap }}>{rateLine.current}</View>
        </Disclosure>
        {beside && <View style={styles.grow} />}
        {shortcuts > 0 && <View pointerEvents={templatesPending ? 'none' : 'auto'} aria-hidden={templatesPending || undefined}
          style={[styles.shortcuts, enlarged && styles.wrap, rowFade, { opacity: templatesPending ? 0 : 1 }]}>
          {aiButton && (tiles ? <ShortcutTile icon={iconShapes.sparkles} label={t("AI")} disabled={!enabled || templatesPending} onPress={() => setChat(true)} /> : <Button mode="contained-tonal" buttonColor={colors.tertiaryContainer} textColor={colors.onTertiaryContainer} disabled={!enabled || templatesPending} compact={crowded}
            icon={({ size: iconSize, color }) => <SvgIcon shape={iconShapes.sparkles} size={iconSize} color={color} />}
            onPress={() => setChat(true)} style={shortcut}>{t("AI")}</Button>)}
          {templateShown && <TemplatePicker tile={tiles} style={shortcut} plain={crowded || narrow} chevron={!(crowded && narrow)} templates={templates} categories={categories} fundNames={fundNames} disabled={!enabled}
            value={templates.some((item) => item.id === templateId) ? templateId : ''} onChange={applyTemplate} />}
          {/* One tap splits in equal parts among the whole group (26 December, on request); again, it does not. One-off only: a subscription is not split. */}
          {splitShown && (tiles ? <ShortcutTile selected={splitOn} dialog={severalGroups} icon={iconShapes.users} label={splitName} accessibilityLabel={splitLabel} disabled={splitOff} onPress={pressSplit} />
            : <Button mode={splitOn ? 'contained' : 'contained-tonal'} disabled={splitOff} compact={crowded} style={shortcut} accessibilityLabel={splitLabel}
            icon={({ size: iconSize, color }) => <SvgIcon shape={splitOn ? iconShapes.check : iconShapes.users} size={iconSize} color={color} />}
            onPress={pressSplit}>{splitName}</Button>)}
          {tripShown && <TripPicker tile={tiles} trips={trips} value={trip?.id ?? ''} onChange={chooseTrip} disabled={!enabled || templatesPending} compact={crowded} style={shortcut} />}
          {choosingGroup && split && <ChoiceScreen whole selectedSuffix={t(", selezionato")} label={t("Dividi con")} value={splitId} onChoose={chooseSplit} onClose={() => setChoosingGroup(false)}
            options={[{ value: '', label: t("Non dividere") }, ...split.groups.map((group) => ({ value: group.id, label: group.name }))]} />}
        </View>}
      </View>
      <View>
        <NewExpenseFields key={formKey} values={current} errors={errors} categories={categories} dataState={dataState} disabled={!enabled} columns={beside ? shortWindow : size !== 'compact'} longChoices={beside}
          fund={fundField ?? undefined} merchant={draft.merchant ?? ''} merchants={merchants} merchantError={errors.merchant} descriptions={descriptions}
          onChange={(field, value) => update({ [field]: value })} onMerchant={(merchant) => update({ merchant })} onBlur={validateField} />
        {/* On the first row. On desktop it lies on the panel alone. */}
        <SnowPile radius={radius.input} />
      </View>
      {/* Opens and closes with "Dividi" and the trip (27 December, on request). The gap above closes with it. */}
      {subscriptions && <Disclosure grow gentle appear={false} open={repeatShown} style={{ marginTop: roomy ? -spacing.xl : -spacing.sm }}>
        <View style={{ paddingTop: roomy ? spacing.xl : spacing.sm }}>{repeat}</View>
      </Disclosure>}
      {store.error && <HelperText type="error" accessibilityRole="alert">{t(store.error)}</HelperText>}
      {/* Why "Salva spesa" is off. */}
      {splitWaiting && <Text variant="bodySmall" role="status" style={{ color: colors.onSurfaceVariant }}>{t("Le modifiche richiedono la connessione e dati sincronizzati.")}</Text>}
      {splitFailed && split?.error && <HelperText type="error" accessibilityRole="alert">{t(split.error)}</HelperText>}
      {submission.status === 'rejected' && (
        <HelperText type="error" accessibilityRole="alert">{t(submission.message)}</HelperText>
      )}
      {/* Save follows all fields in the scroll flow, including expanded recurrence and price options. */}
      <View {...{ dataSet: submission.status === 'uncertain' ? undefined : { formActions: 'true' } }} style={styles.footer}>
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
    </View>
  );
}

// Below this window height the desktop form takes tighter gaps.
const comfortableHeight = 820;
// And beside the page the date and the merchant share a row, with a smaller amount.
const oneColumnHeight = 880;
// The widest the amount gets on large windows.
const heroRoom = 560;

// Scan and Template appear together, with a short fade, once the templates are known.
const rowFade = transition(['opacity']);

const styles = StyleSheet.create({
  // As tall as the page: "Salva spesa" stays at its foot.
  page: { width: '100%', flexGrow: 1 },
  grow: { flexGrow: 1 },
  form: { width: '100%', flexGrow: 1, gap: spacing.sm },
  hero: { alignItems: 'center', gap: spacing.sm, paddingBottom: spacing.lg },
  // Phones: on a Pixel 8 with its system bars "Salva spesa" ended against the navigation (26 December, user's report).
  heroTight: { paddingBottom: spacing.xs },
  heroRoomy: { paddingVertical: spacing.xl, gap: spacing.md },
  // All as long as one another (26 December, on request), in one row at every width.
  shortcuts: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, width: '100%' },
  shortcut: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, maxWidth: 192, borderRadius: radius.pill, ...transition(['background-color', 'border-color'], motion.long) },
  wrap: { flexWrap: 'wrap' },
  natural: { flexBasis: 'auto', maxWidth: '100%' },
  formDesktop: { gap: spacing.xl },
  footer: { gap: spacing.md, marginTop: 'auto' },
  recovered: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.sm, paddingRight: spacing.xs, paddingVertical: spacing.xs, borderRadius: radius.input },
  recoveredIcon: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  recoveredAction: { fontWeight: '700' },
  recoveredText: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row' },
  mediumSubmitGap: { marginTop: spacing.sm },
  // Full width at every size, pill-shaped (user's request, 21 November): the one primary action of the page.
  submit: { flexGrow: 1, borderRadius: radius.pill },
  label: { fontSize: 16, fontWeight: '600', letterSpacing: 0.1 },
  button: { minHeight: layout.controlHeight },
});
