import { ListGroup, RowBody } from '../../components/ActionList';
import { transition } from '../../theme/motion';
import { useI18n } from '../../i18n/I18nProvider';
import { existingCategory } from '../categories/preferredCategories';
import { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text } from 'react-native-paper';
import { Button, compactIconPadding } from '../../components/Button';
import { useHaptics } from '../../components/Haptics';
import { useSnackbar } from '../../components/SnackbarHost';
import { layout, radius, spacing } from '../../theme/tokens';
import { useShortWindow, useSizeClass, useWindowWidth } from '../../theme/useSizeClass';
import { newDraft, validateDraft, type ExpenseDraft, type FieldErrors } from '../../domain/expense';
import type { Category } from '../../domain/category';
import { isEmptyDraft, readExpenseDraft, writeExpenseDraft } from '../../services/expenseDraft';
import { ExpenseFields, type BaseField } from './ExpenseFields';
import type { ExpenseStore } from './expenseStore';
import { PromoField } from './PriceSchedule';
import { TrialField } from './TrialField';
import { RepeatField } from './RepeatField';
import { todayInRome } from '../../domain/policy';
import { FundField, type FundChoice } from '../funds/FundField';
import { noFund, resolveFund } from '../../domain/funds';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { ScanReceiptDialog } from '../receipts/ScanReceiptDialog';
import { useReceiptAi } from '../receipts/aiSettings';
import type { RankedDescription } from '../../domain/description';
import type { RankedMerchant } from '../../domain/merchant';
import { draftOfTemplate, templateOptionalFields, type TemplateFill, type TemplateRecord } from '../../domain/template';
import type { ScannedReceiptData } from '../../domain/scannedReceipt';
import { TemplatePicker } from '../templates/TemplatePicker';
import { resolvePrefill, type PrefillLink } from '../../domain/prefillLink';

// `fundChoices`: funds that can pay a new expense (active ones); none = the fund field is not shown.
// Categories are created only in the Categories page, never from this form.
type Props = {
  // The archive (`local` or the UID): the unsaved form is kept on this device for it.
  scope: string;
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
  // The template pressed in the Templates page, a new object at each press: fills the form once, whether or not `templates` is given.
  chosenTemplate?: { template: TemplateRecord } | null;
};


export const ExpenseForm = memo(ExpenseFormView);

const noMerchants: readonly RankedMerchant[] = [];

function ExpenseFormView({ scope, categories, store, fundChoices = [], defaultFundId, defaultCategoryId = '', merchants = noMerchants, descriptions, templates, templatesPending = false, prefill = null, chosenTemplate = null }: Props) {
  const { t } = useI18n();
  const haptic = useHaptics();
  const size = useSizeClass();
  const windowWidth = useWindowWidth();
  const desktop = size === 'expanded';
  // Laptop windows (23 December, on request): tighter sections and a two-line description, so "Salva spesa" stays inside the panel.
  const shortWindow = useShortWindow(comfortableHeight);
  const roomy = desktop && !shortWindow;
  // Half of a phone narrower than 380 px cannot hold "Scansiona acquisto" (measured: truncated at 360 px).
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
  // What the last applied scan read: saved with the expense as its receipt ("Lista scansioni") when "Salva" is pressed, and
  // forgotten once the form is cleared (saved expense, "Nessun template") or replaced by the next scan.
  const [scanned, setScanned] = useState<ScannedReceiptData | null>(restored?.scanned ?? null);
  // The template the form was filled from (shown in its field until saved); the fields stay editable afterwards.
  const [templateId, setTemplateId] = useState(restored?.templateId ?? '');
  // Amount and merchant as the last template put them: the next template takes them back if still untouched.
  const [templateFill, setTemplateFill] = useState<TemplateFill>(restored?.templateFill ?? {});
  // "Scansiona acquisto" exists only once the scan is switched on in Scan list (off by default, 21 November).
  const scanEnabled = useReceiptAi().settings.enabled;
  // Locked while sending and while the outcome is uncertain: a retry must resend the same data.
  const busy = submission.status === 'sending' || submission.status === 'uncertain';
  const dataState = store.ready ? 'ready' : store.error ? 'error' : 'loading';
  const enabled = dataState === 'ready' && !busy;

  const notify = useSnackbar();
  const clear = () => {
    setDraft(newDraft());
    setErrors({});
    setFormKey((key) => key + 1);
    setTemplateId('');
    setTemplateFill({});
    setScanned(null);
    setRecovered(false);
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
  const editable = submission.status === 'draft' || submission.status === 'rejected';
  useEffect(() => { writeExpenseDraft(scope, editable ? { draft, scanned, templateId, templateFill } : null); },
    [scope, editable, draft, scanned, templateId, templateFill]);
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
    fillFrom(template);
  };
  const fillFrom = (template: TemplateRecord) => {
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
  const used = useRef<typeof chosenTemplate>(null);
  useEffect(() => {
    if (!chosenTemplate || chosenTemplate === used.current || !enabled) return;
    used.current = chosenTemplate;
    fillFrom(chosenTemplate.template);
  }, [chosenTemplate, enabled]);
  // Leaving a field empty is not an error yet: missing values are reported on save.
  const validateField = (field: BaseField) => {
    if (!current[field].trim()) return;
    const result = validateDraft(current, categories, undefined, funds, merchants);
    setErrors((previous) => ({ ...previous, [field]: result.ok ? undefined : result.errors[field] }));
  };
  const categoryMissing = categories.length === 0 ? "Crea prima una categoria nella sezione Categorie." : "Seleziona una categoria.";
  const save = () => {
    // Today is resolved here, at save time, so a form left open past midnight is not stale.
    const result = validateDraft(current, categories, undefined, funds, merchants);
    if (!result.ok) {
      setErrors({ ...result.errors, ...(current.categoryId ? {} : { categoryId: categoryMissing }), ...fundMissing });
      return;
    }
    if (!current.categoryId || fundMissing.fundId) {
      setErrors({ ...(current.categoryId ? {} : { categoryId: categoryMissing }), ...fundMissing });
      return;
    }
    writeExpenseDraft(scope, null);
    store.submit(result.data, result.merchant, scanned);
  };

  const startDate = draft.date || todayInRome();
  const billingStart = draft.trial && draft.firstPaymentDate ? draft.firstPaymentDate : startDate;
  // Fondo follows Categoria: beside it, in halves, from medium; on its own row below it on phones (user's requests,
  // 17 November), where the shorter description keeps "Salva" whole above the navigation.
  const fundField = fundChoices.length > 0 ? <FundField choices={fundChoices} value={fundValue} error={errors.fundId} disabled={!enabled}
    onChange={(fundId) => update({ fundId })} /> : null;
  const repeat = (
    <RepeatField repeat={draft.repeat} recurrence={draft.recurrence}
      error={errors.recurrence} disabled={!enabled} onRepeatChange={(value) => update({ repeat: value })}
      onRecurrenceChange={(recurrence) => update({ recurrence })}>
      <ListGroup><TrialField enabled={draft.trial} firstPaymentDate={draft.firstPaymentDate} startDate={startDate}
        error={errors.firstPaymentDate} disabled={!enabled} onChange={update} /></ListGroup>
      <ListGroup><PromoField value={draft.promo} amount={draft.promoAmount} after={draft.promoAfter} firstAmount={draft.amount}
        recurrence={draft.recurrence} startDate={billingStart} disabled={!enabled}
        errors={{ amount: errors.promoAmount, after: errors.promoAfter }} onChange={update} /></ListGroup>
    </RepeatField>
  );

  return (
    <View style={styles.page}>
    <View style={[styles.form, roomy && styles.formDesktop]}>
      {/* "Scansiona acquisto" and "Template" share the first row (user's request, 21 November: the Template field above the
          repeat pushed "Salva" under the navigation on phones); without the scan, Template takes its place. At every size each
          is half of the row. In a box of its own, with the outline (user's request, 27 November). A scan only fills the fields after a review:
          saving stays on "Salva". */}
      {recovered && !isEmptyDraft(draft) && <View role="status" style={styles.recovered}>
        <Text variant="bodyMedium" style={styles.recoveredText}>{t("Bozza recuperata: non è ancora salvata.")}</Text>
        <Button mode="text" disabled={!enabled} onPress={clear}>{t("Svuota")}</Button>
      </View>}
      {(scanEnabled || templateShown) && <ListGroup><RowBody tight><View pointerEvents={templatesPending ? 'none' : 'auto'} aria-hidden={templatesPending || undefined}
        style={[styles.scan, size === 'compact' && styles.scanCompact, rowFade, { opacity: templatesPending ? 0 : 1 }]}>
        {scanEnabled && <Button mode="contained-tonal" disabled={!enabled || templatesPending} onPress={() => setScanning(true)} style={styles.scanHalf}
          compact={size === 'compact'} contentStyle={size === 'compact' && compactIconPadding.snug.content} labelStyle={size === 'compact' && compactIconPadding.snug.label}
          accessibilityLabel={t("Scansiona acquisto")}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.receipt} size={size} color={color} />}>{narrow && templateShown ? t("Scansiona") : t("Scansiona acquisto")}</Button>}
        {templateShown && <TemplatePicker templates={templates} categories={categories} disabled={!enabled}
          value={templates.some((item) => item.id === templateId) ? templateId : ''} onChange={applyTemplate}
          style={styles.scanHalf} />}
      </View></RowBody></ListGroup>}
      {/* The fields in one grouped box, like the other pages, with its label from medium up: on phones it went (27 November) so "Salva spesa" fits above the navigation. */}
      <ListGroup icon={iconShapes.receipt} label={size === 'compact' ? undefined : t("Dettagli della spesa")}><RowBody tight={!roomy}>
      {scanEnabled && scanning && <ScanReceiptDialog categories={categories} merchants={merchants} onClose={() => setScanning(false)}
        draft={{ amount: draft.amount, date: draft.date, description: draft.description, merchant: draft.merchant ?? '', categoryId: draft.categoryId }}
        onApply={(patch, read) => { update(patch); setScanned(read); }} />}
      <ExpenseFields key={formKey} values={current} errors={errors} categories={categories} dataState={dataState} disabled={!enabled}
        fund={fundField ?? undefined} fundBelow={size === 'compact'} inlineRow={desktop} short={desktop && shortWindow} descriptions={descriptions}
        merchant={{ value: draft.merchant ?? '', merchants, error: errors.merchant, onChange: (merchant) => update({ merchant }) }}
        onChange={(field, value) => update({ [field]: value })} onBlur={validateField} />
      </RowBody></ListGroup>
      {repeat}
      {store.error && <HelperText type="error" accessibilityRole="alert">{t(store.error)}</HelperText>}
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
          <View style={[styles.actions, !desktop && styles.compactSubmitGap]}>
            <Button mode="contained" onPress={() => { haptic(); save(); }} disabled={!enabled} loading={submission.status === 'sending'}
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

// Below this window height the roomy desktop form (767 dp from the panel's top to the end of "Salva spesa") does not fit.
const comfortableHeight = 820;

// Scan and Template appear together, with a short fade, once the templates are known.
const rowFade = transition(['opacity']);

const styles = StyleSheet.create({
  page: { width: '100%' },
  form: { width: '100%', gap: spacing.md },
  formDesktop: { gap: spacing.xl },
  footer: { gap: spacing.md },
  recovered: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.sm },
  recoveredText: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row' },
  compactSubmitGap: { marginTop: spacing.sm },
  scan: { flexDirection: 'row', gap: spacing.md },
  scanCompact: {},
  scanHalf: { flex: 1, minWidth: 0 },
  // Full width at every size, pill-shaped (user's request, 21 November): the one primary action of the page.
  submit: { flexGrow: 1, borderRadius: radius.pill },
  label: { fontSize: 16, fontWeight: '600', letterSpacing: 0.1 },
  button: { minHeight: layout.controlHeight },
});
