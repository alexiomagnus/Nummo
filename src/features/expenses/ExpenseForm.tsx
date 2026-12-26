import { FieldCard } from '../../components/ActionList';
import { transition } from '../../theme/motion';
import { useI18n } from '../../i18n/I18nProvider';
import { existingCategory } from '../categories/preferredCategories';
import { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { useHaptics } from '../../components/Haptics';
import { useSnackbar } from '../../components/SnackbarHost';
import { glassSurface } from '../../theme/theme';
import { layout, radius, spacing } from '../../theme/tokens';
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
import { todayInRome } from '../../domain/policy';
import { FundField, type FundChoice } from '../funds/FundField';
import { noFund, resolveFund } from '../../domain/funds';
import { SnowPile } from '../../components/SnowPile';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { DataStore } from '../../services/dataStore';
import type { SavedEntries } from '../receipts/RegisteredReceipt';
import { QuickEntry, type Written } from '../receipts/QuickEntry';
import { ScanReceiptDialog } from '../receipts/ScanReceiptDialog';
import { useReceiptAi } from '../receipts/aiSettings';
import type { RankedDescription } from '../../domain/description';
import type { RankedMerchant } from '../../domain/merchant';
import { draftOfTemplate, templateOptionalFields, type TemplateFill, type TemplateRecord } from '../../domain/template';
import type { ScannedReceiptData } from '../../domain/scannedReceipt';
import { TemplatePicker } from '../templates/TemplatePicker';
import { equalShares, type SharedEntryData, type SharedGroup } from '../../domain/sharedExpense';
import { ChoiceScreen } from '../../components/ChoiceScreen';
import { resolvePrefill, type PrefillLink } from '../../domain/prefillLink';

// `fundChoices`: funds that can pay a new expense (active ones); none = the fund field is not shown.
// Categories are created only in the Categories page, never from this form.
type Props = {
  // The archive (`local` or the UID): the unsaved form is kept on this device for it.
  scope: string; backend: DataStore; synchronized: boolean;
  categories: readonly Category[]; store: ExpenseStore; fundChoices?: readonly FundChoice[]; defaultFundId?: string;
  // Preferred category from Settings: used while the draft has none of its own (also after each save).
  defaultCategoryId?: string;
  // Saved merchants ranked by use (suggestions of "Esercente").
  merchants?: readonly RankedMerchant[];
  // Descriptions already used, ranked the same way (suggestions of "Descrizione").
  descriptions?: readonly RankedDescription[];
  // Saved templates, given only when they are turned on (Templates page): the button beside the scan fills the form from one.
  templates?: readonly TemplateRecord[];
  // Templates are on but not loaded yet: the row of scan and Template waits, invisible and in its place, so the scan never shows alone first.
  templatesPending?: boolean;
  // The last prefill link opened (`#nuova?…`): its fields are filled once, when the form's data is ready.
  prefill?: PrefillLink | null;
  // "Dividi", given while the shared expenses are switched on (it shows with at least one group).
  split?: SplitTarget;
  // The expenses registered from the chats ("Storico" of the AI).
  savedEntries: SavedEntries;
  // Opens "AI & Lista scansioni", from the chat when the AI is not set up.
  onAiSettings: () => void;
};
// `ready`: the groups are loaded and a shared expense can be written now (it needs the server in Avanzata).
export type SplitTarget = Readonly<{ groups: readonly SharedGroup[]; ready: boolean; error: string | null; save: (id: string, data: SharedEntryData) => Promise<boolean> }>;


export const ExpenseForm = memo(ExpenseFormView);

const noMerchants: readonly RankedMerchant[] = [];

function ExpenseFormView({ scope, backend, synchronized, categories, store, fundChoices = [], defaultFundId, defaultCategoryId = '', merchants = noMerchants, descriptions, templates, templatesPending = false, prefill = null, split, savedEntries, onAiSettings }: Props) {
  const { t } = useI18n();
  const haptic = useHaptics();
  const { colors } = useTheme();
  const size = useSizeClass();
  const windowWidth = useWindowWidth();
  const desktop = size === 'expanded';
  // Laptop windows (23 December, on request): tighter sections, so "Salva spesa" stays inside the panel.
  const shortWindow = useShortWindow(comfortableHeight);
  const roomy = desktop && !shortWindow;
  // Narrow phones: short labels in the row of shortcuts.
  const narrow = size === 'compact' && windowWidth < 380;
  const { submission } = store;
  // Templates are supplied when the feature is enabled, including an empty list.
  const templateShown = templates !== undefined;
  // The form left unsaved when the app was closed, said above the fields until it is saved or cleared.
  const [restored] = useState(() => readExpenseDraft(scope));
  const [recovered, setRecovered] = useState(restored !== null);
  const [draft, setDraft] = useState<ExpenseDraft>(() => restored?.draft ?? newDraft());
  const [errors, setErrors] = useState<FieldErrors>({});
  // Remounts the fields after a saved expense, so the "Altra data" field closes with the cleared draft.
  const [formKey, setFormKey] = useState(0);
  const [scanning, setScanning] = useState(false);
  // What the last applied scan read: saved with the expense as its receipt ("AI & Lista scansioni") when "Salva" is pressed, and
  // forgotten once the form is cleared (saved expense, "Nessun template") or replaced by the next scan.
  const [scanned, setScanned] = useState<ScannedReceiptData | null>(restored?.scanned ?? null);
  // The template the form was filled from (shown in its field until saved); the fields stay editable afterwards.
  const [templateId, setTemplateId] = useState(restored?.templateId ?? '');
  // Amount and merchant as the last template put them: the next template takes them back if still untouched.
  const [templateFill, setTemplateFill] = useState<TemplateFill>(restored?.templateFill ?? {});
  // "AI" exists only once switched on in AI & Scan list (off by default, 21 November). It opens the chat, which holds the scan.
  const { enabled: aiShown } = useReceiptAi().settings;
  const [chat, setChat] = useState(false);
  const chatPending = useRef(false);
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
  // One ID per form: pressing "Salva" again after an uncertain outcome finds the same expense.
  const splitEntryId = useRef(crypto.randomUUID());
  const [choosingGroup, setChoosingGroup] = useState(false);
  const splitGroup = split?.groups.find((group) => group.id === splitId);
  // Groups not loaded or no connection: the save waits, or the whole amount would be recorded as the owner's.
  const splitWaiting = split !== undefined && splitId !== '' && !split.ready;
  const splitOn = split !== undefined && (splitGroup !== undefined || splitWaiting);
  const enabled = dataState === 'ready' && !busy && !splitting;

  const notify = useSnackbar();
  const clear = () => {
    setDraft(newDraft());
    setErrors({});
    setFormKey((key) => key + 1);
    setTemplateId('');
    setTemplateFill({});
    setScanned(null);
    setRecovered(false);
    setSplitId('');
    setSplitFailed(false);
    splitEntryId.current = crypto.randomUUID();
  };
  // The draft is cleared only after a verified confirmation (no sending happens here), or once the expense waits on this
  // device for the server (Advanced mode, offline): the next expense can be written meanwhile, and the message says so.
  useEffect(() => {
    if (submission.status !== 'confirmed' && submission.status !== 'queued') return;
    if (submission.status === 'queued') notify('Spesa in attesa di invio. Tieni aperta Nummo fino alla conferma.', 'info');
    clear();
    store.startNew();
  }, [submission.status]);
  // Kept while it can still be edited; from "Salva" on only a definitive refusal brings it back (services/expenseDraft.ts).
  const editable = !splitting && (submission.status === 'draft' || submission.status === 'rejected');
  useEffect(() => { writeExpenseDraft(scope, editable ? { draft, scanned, templateId, templateFill, ...(splitId ? { split: splitId } : {}) } : null); },
    [scope, editable, draft, scanned, templateId, templateFill, splitId]);
  // A category deleted in the other section simply stops being selected; without one, the preferred category if it exists.
  const categoryId = existingCategory(draft.categoryId, categories) || existingCategory(defaultCategoryId, categories);
  // Likewise a fund archived or deleted elsewhere; "Nessun fondo" stays an explicit choice.
  const pickedFund = resolveFund(draft.fundId, fundChoices, defaultFundId);
  const fundValue = pickedFund === noFund || fundChoices.some((choice) => choice.fund.id === pickedFund) ? pickedFund : '';
  const current = { ...draft, categoryId, fundId: fundValue === noFund ? '' : fundValue };
  const funds = fundChoices.map((choice) => choice.fund);
  const fundMissing = fundChoices.length > 0 && fundValue === '' ? { fundId: "Scegli il fondo che paga la spesa, oppure Nessun fondo." } : {};

  const update = (patch: Partial<ExpenseDraft>) => {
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
    const { patch, ignored } = resolvePrefill(prefill, categories, funds);
    if (Object.keys(patch).length > 0) {
      setTemplateId('');
      setTemplateFill({});
      update(patch);
    }
    if (ignored > 0) notify("Alcuni valori del link non sono stati usati: controlla i campi prima di salvare.", 'info');
  }, [prefill, enabled]);
  // Leaving a field empty is not an error yet: missing values are reported on save.
  const validateField = (field: BaseField) => {
    if (!current[field].trim()) return;
    const result = validateDraft(current, categories, undefined, funds, merchants);
    setErrors((previous) => ({ ...previous, [field]: result.ok ? undefined : result.errors[field] }));
  };
  const categoryMissing = categories.length === 0 ? "Crea prima una categoria nella sezione Categorie." : "Seleziona una categoria.";
  const saveShared = async (group: SharedGroup, data: Parameters<ExpenseStore['submit']>[0]) => {
    const shares = equalShares(data.amount_minor, [group.self_id, ...group.people.map((person) => person.id)]);
    if (!shares || !split) { setErrors({ amount: 'L’importo è troppo piccolo per dividerlo.' }); return; }
    setSplitting(true);
    setSplitFailed(false);
    try {
      const saved = await split.save(splitEntryId.current, { group_id: group.id, kind: 'expense', amount_minor: data.amount_minor, date: data.expense_date, description: data.description,
        payer_id: group.self_id, shares, category_id: data.category_id, fund_id: data.fund_id ?? null });
      if (saved) { clear(); notify("Spesa condivisa salvata."); }
      else setSplitFailed(true);
    } finally { setSplitting(false); }
  };
  const save = () => {
    if (splitWaiting) return;
    // Today is resolved here, at save time, so a form left open past midnight is not stale. A shared expense has no merchant: it
    // becomes the description when that is empty.
    const result = validateDraft(splitGroup ? { ...current, description: current.description.trim() || (draft.merchant ?? ''), merchant: '' } : current, categories, undefined, funds, merchants);
    if (!result.ok) {
      setErrors({ ...result.errors, ...(current.categoryId ? {} : { categoryId: categoryMissing }), ...fundMissing });
      return;
    }
    if (!current.categoryId || fundMissing.fundId) {
      setErrors({ ...(current.categoryId ? {} : { categoryId: categoryMissing }), ...fundMissing });
      return;
    }
    writeExpenseDraft(scope, null);
    if (splitGroup) { void saveShared(splitGroup, result.data); return; }
    store.submit(result.data, result.merchant, scanned);
  };

  const splitShown = split !== undefined && (split.groups.length > 0 || splitOn);
  // Three shortcuts on a phone: less padding, and no template icon where a third of the row cannot hold it.
  const crowded = size === 'compact' && aiShown && templateShown && splitShown;
  const chooseSplit = (id: string) => { setChoosingGroup(false); setSplitFailed(false); setSplitId(id); };
  // One group: a plain switch. More: the button asks which one, or none.
  const severalGroups = (split?.groups.length ?? 0) > 1;
  const startDate = draft.date || todayInRome();
  const billingStart = draft.trial && draft.firstPaymentDate ? draft.firstPaymentDate : startDate;
  // Fondo follows Categoria: beside it from medium, below it on phones (17 November, on request).
  const fundField = fundChoices.length > 0 ? <FundField choices={fundChoices} value={fundValue} error={errors.fundId} disabled={!enabled}
    onChange={(fundId) => update({ fundId })} /> : null;
  const repeat = (
    <RepeatField repeat={draft.repeat} recurrence={draft.recurrence}
      error={errors.recurrence} disabled={!enabled || splitOn} onRepeatChange={(value) => update({ repeat: value })}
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
      {recovered && !isEmptyDraft(draft) && <View role="status" style={[styles.recovered, glassSurface(colors)]}>
        <View aria-hidden style={[styles.recoveredIcon, { backgroundColor: colors.primaryContainer }]}><SvgIcon shape={iconShapes.pencil} size={18} color={colors.onPrimaryContainer} /></View>
        <View style={styles.recoveredText}>
          <Text variant="titleSmall">{t("Bozza recuperata")}</Text>
          <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Non è ancora salvata")}</Text>
        </View>
        <Button mode="text" labelStyle={styles.recoveredAction} disabled={!enabled} onPress={clear}>{t("Svuota")}</Button>
      </View>}
      {aiShown && chat && <QuickEntry categories={categories} choices={fundChoices} groups={split?.groups ?? []} defaultFundId={defaultFundId}
        defaultCategoryId={existingCategory(defaultCategoryId, categories)}
        backend={backend} saved={savedEntries} ready={synchronized && (!split || split.ready)} onScan={() => setScanning(true)}
        onPending={(pending) => { chatPending.current = pending; }} written={written} onSetup={setupAi} onClose={() => { setWritten(null); setChat(false); }} />}
      {aiShown && scanning && <ScanReceiptDialog categories={categories} merchants={merchants} onClose={() => setScanning(false)}
        draft={{ amount: draft.amount, date: draft.date, description: draft.description, merchant: draft.merchant ?? '', categoryId: draft.categoryId }}
        onApply={(patch, read) => {
          update(patch);
          setScanned(read);
          // Back to the form it filled, unless the chat still holds something unsaved.
          if (chat && chatPending.current) notify("Dati della scansione inseriti in Nuova spesa.");
          else setChat(false);
        }} />}
      {/* The amount first, large, with the shortcuts that fill the form under it. A scan only fills the fields after a review: saving stays on "Salva". */}
      <View style={[styles.hero, size === 'compact' && styles.heroTight, roomy && styles.heroRoomy]}>
        <AmountHero key={formKey} tight={size === 'compact'} value={draft.amount} error={errors.amount} disabled={!enabled} room={Math.min(windowWidth - spacing.lg * 2 - spacing.sm, heroRoom)}
          onChange={(amount) => update({ amount })} onBlur={() => validateField('amount')} />
        {(aiShown || templateShown || splitShown) && <View pointerEvents={templatesPending ? 'none' : 'auto'} aria-hidden={templatesPending || undefined}
          style={[styles.shortcuts, rowFade, { opacity: templatesPending ? 0 : 1 }]}>
          {aiShown && <Button mode="contained-tonal" buttonColor={colors.tertiaryContainer} textColor={colors.onTertiaryContainer} disabled={!enabled || templatesPending} compact={crowded}
            icon={({ size: iconSize, color }) => <SvgIcon shape={iconShapes.sparkles} size={iconSize} color={color} />}
            onPress={() => setChat(true)} style={styles.shortcut}>{t("AI")}</Button>}
          {templateShown && <TemplatePicker style={styles.shortcut} plain={crowded || narrow} chevron={!(crowded && narrow)} templates={templates} categories={categories} disabled={!enabled}
            value={templates.some((item) => item.id === templateId) ? templateId : ''} onChange={applyTemplate} />}
          {/* One tap splits in equal parts among the whole group (26 December, on request); again, it does not. One-off only: a subscription is not split. */}
          {splitShown && <Button mode={splitOn ? 'contained' : 'contained-tonal'} disabled={!enabled || templatesPending || draft.repeat || (!splitOn && !split?.ready)} compact={crowded} style={styles.shortcut}
            accessibilityLabel={splitOn ? (severalGroups && splitGroup ? t("Diviso con {p0}. Cambia gruppo", { p0: splitGroup.name }) : t("Non dividere")) : t("Dividi in parti uguali con un gruppo")}
            icon={({ size: iconSize, color }) => <SvgIcon shape={splitOn ? iconShapes.check : iconShapes.users} size={iconSize} color={color} />}
            onPress={() => { if (severalGroups) setChoosingGroup(true); else chooseSplit(splitOn ? '' : split?.groups[0]?.id ?? ''); }}>{severalGroups && splitGroup ? splitGroup.name : t("Dividi")}</Button>}
          {choosingGroup && split && <ChoiceScreen whole selectedSuffix={t(", selezionato")} label={t("Dividi con")} value={splitId} onChoose={chooseSplit} onClose={() => setChoosingGroup(false)}
            options={[{ value: '', label: t("Non dividere") }, ...split.groups.map((group) => ({ value: group.id, label: group.name }))]} />}
        </View>}
      </View>
      <View>
        <NewExpenseFields key={formKey} values={current} errors={errors} categories={categories} dataState={dataState} disabled={!enabled} columns={size !== 'compact'}
          fund={fundField ?? undefined} merchant={draft.merchant ?? ''} merchants={merchants} merchantError={errors.merchant} descriptions={descriptions}
          onChange={(field, value) => update({ [field]: value })} onMerchant={(merchant) => update({ merchant })} onBlur={validateField} />
        {/* On the first row. On desktop it lies on the panel alone. */}
        <SnowPile radius={radius.input} />
      </View>
      {repeat}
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
            <Button mode="contained" onPress={() => { haptic(); save(); }} disabled={!enabled || splitWaiting} loading={submission.status === 'sending' || splitting}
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
// The widest the amount gets on large windows.
const heroRoom = 560;

// Scan and Template appear together, with a short fade, once the templates are known.
const rowFade = transition(['opacity']);

const styles = StyleSheet.create({
  // As tall as the page: "Salva spesa" stays at its foot.
  page: { width: '100%', flexGrow: 1 },
  form: { width: '100%', flexGrow: 1, gap: spacing.sm },
  hero: { alignItems: 'center', gap: spacing.sm, paddingBottom: spacing.lg },
  // Phones: on a Pixel 8 with its system bars "Salva spesa" ended against the navigation (26 December, user's report).
  heroTight: { paddingBottom: spacing.xs },
  heroRoomy: { paddingVertical: spacing.xl, gap: spacing.md },
  // All as long as one another (26 December, on request), in one row at every width.
  shortcuts: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, width: '100%' },
  shortcut: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, maxWidth: 192, borderRadius: radius.pill },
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
