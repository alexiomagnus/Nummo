import { useState } from 'react';
import { View } from 'react-native';
import type { Category } from '../../domain/category';
import { noFund } from '../../domain/funds';
import { civilToday } from '../../domain/policy';
import type { RankedMerchant } from '../../domain/merchant';
import { draftOfTemplate, newTemplateDraft, sameTemplateDraft, validateTemplateDraft, type TemplateData, type TemplateDraft, type TemplateErrors, type TemplateRecord } from '../../domain/template';
import { spacing } from '../../theme/tokens';
import { useSizeClass, useWindowWidth } from '../../theme/useSizeClass';
import { AmountHero } from '../expenses/AmountHero';
import { NewExpenseFields } from '../expenses/NewExpenseFields';
import { useFundsShown } from '../funds/fundsShown';
import { FundField, type FundChoice } from '../funds/FundField';

type Options = {
  categories: readonly Category[];
  // Funds a template may use (active ones); none = the fund field is not shown.
  fundChoices: readonly FundChoice[];
  // Saved merchants ranked by use: the suggestions of "Esercente".
  merchants: readonly RankedMerchant[];
  // Editing: the template to start from; absent = a new one, starting from today.
  initial?: TemplateRecord;
  // Called with the validated data; returns true when it was accepted.
  onSubmit: (data: TemplateData) => boolean;
};

// State of a template form: the draft, its errors and the validated submit. The fields (below) and the buttons are drawn by
// the caller (TemplateEditor), which keeps the buttons outside the fields.
export function useTemplateForm({ categories, fundChoices, merchants, initial, onSubmit }: Options) {
  const funds = fundChoices.map((choice) => choice.fund);
  const fundsShown = useFundsShown();
  // "Nessun fondo" is an explicit choice, like in the expense form; an edited template without a fund already made it.
  // A new template starts on "Nessun fondo" (27 November, on request: the fund is not compulsory, so nothing has to be chosen).
  const blank = (): TemplateDraft => ({ ...newTemplateDraft(), fundId: noFund });
  const start = (): TemplateDraft => {
    if (!initial) return blank();
    const draft = draftOfTemplate(initial);
    return { ...draft, fundId: initial.fund_id === null ? noFund : draft.fundId };
  };
  const [draft, setDraft] = useState<TemplateDraft>(start);
  const [opened] = useState(draft);
  const [errors, setErrors] = useState<TemplateErrors>({});
  const update = (patch: Partial<TemplateDraft>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
    setErrors((previous) => { const next = { ...previous }; for (const key of Object.keys(patch) as (keyof TemplateDraft)[]) delete next[key]; return next; });
  };
  const submit = () => {
    // No date field (22 November, on request): the stored `date` (still required by the data and the Rules) is the day of
    // the save, and "Nuova spesa" never takes it from a template.
    // With the funds hidden, one that can no longer be used is dropped: its error would point at a field that is not there.
    const result = validateTemplateDraft({ ...draft, date: civilToday(), fundId: draft.fundId === noFund || (!fundsShown && !funds.some((fund) => fund.id === draft.fundId)) ? '' : draft.fundId }, categories, funds, { fundChosen: draft.fundId !== '' });
    if (!result.ok) { setErrors(result.errors); return; }
    onSubmit(result.data);
  };
  return { draft, unsaved: !sameTemplateDraft(draft, opened), errors, update, submit, categories, fundChoices, fundsShown, merchants };
}
export type TemplateFormState = ReturnType<typeof useTemplateForm>;

// The fields of a template: the very same ones as "Nuova spesa", also in their look (27 December, on request): the amount large and centred, then
// the rows, minus the date (22 November, on request) and the repeat: a recurring expense already repeats by itself. Only the merchant
// may stay empty (the amount is required since 21 November, on request).
export function TemplateFields({ form }: { form: TemplateFormState }) {
  const { draft, errors, update, categories, fundChoices, fundsShown, merchants } = form;
  const size = useSizeClass();
  const windowWidth = useWindowWidth();
  return <View style={{ gap: size === 'compact' ? spacing.md : spacing.xl }}>
    <AmountHero tight={size === 'compact'} value={draft.amount} error={errors.amount} room={Math.min(windowWidth - spacing.xl * 2, 480)}
      onChange={(amount) => update({ amount })} onBlur={() => {}} />
    <NewExpenseFields values={draft} errors={errors} categories={categories} dataState="ready" disabled={false} columns={size !== 'compact'} withoutDate
      fund={fundsShown && fundChoices.length > 0 ? <FundField choices={fundChoices} value={draft.fundId} error={errors.fundId} onChange={(fundId) => update({ fundId })} /> : undefined}
      merchant={draft.merchant} merchants={merchants} merchantError={errors.merchant} onMerchant={(merchant) => update({ merchant })}
      onChange={(field, value) => update({ [field]: value })} onBlur={() => {}} />
  </View>;
}
