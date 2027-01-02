import { useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, useTheme } from 'react-native-paper';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { DateField } from '../../components/DateField';
import { FieldRow } from '../../components/FieldRow';
import { SelectField } from '../../components/SelectField';
import { iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import { suggestDescriptions, type RankedDescription } from '../../domain/description';
import type { RankedMerchant } from '../../domain/merchant';
import { clipToLength, expensePolicy } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import type { BaseField } from './ExpenseFields';
import { MerchantField } from './MerchantField';
import { SuggestField } from './SuggestField';

const noDescriptions: readonly RankedDescription[] = [];

// The rows under the amount of Nuova spesa (25 December, on request, after a drawing): in two
// columns where there is room; also of a template (27 December, on request), `withoutDate`. The other editors keep their own form (ExpenseFields).
// `fund`: the fund row, when there are funds. `textOnly`: only description and merchant, one under the other and larger; the
// choices are beside them (OpenChoices), but for the categories not there yet. `optionalCategory`: it can be left out.
export function NewExpenseFields({ values, errors, categories, dataState, disabled, columns, textOnly = false, withoutDate = false, optionalCategory = false, fund, merchant, merchants, merchantError, descriptions = noDescriptions, onChange, onMerchant, onBlur }: {
  values: Record<BaseField, string>; errors: Partial<Record<BaseField, string>>; categories: readonly Category[]; dataState: 'loading' | 'ready' | 'error'; disabled: boolean;
  columns: boolean; textOnly?: boolean; withoutDate?: boolean; optionalCategory?: boolean; fund?: ReactNode; merchant: string; merchants: readonly RankedMerchant[]; merchantError?: string; descriptions?: readonly RankedDescription[];
  onChange: (field: BaseField, value: string) => void; onMerchant: (value: string) => void; onBlur: (field: BaseField) => void;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const descriptionMatches = useMemo(() => suggestDescriptions(descriptions, values.description), [descriptions, values.description]);
  const options = useMemo(() => [...(optionalCategory ? [{ value: '', label: t("Senza categoria") }] : []), ...categories.map(({ id, label, icon }) => ({ value: id, label, icon: icon ? <CategoryGlyph icon={icon} size={20} /> : undefined }))], [categories, optionalCategory, t]);
  const cell = columns ? styles.cell : undefined;
  return (
    <View style={[styles.rows, columns && styles.columns]} aria-busy={dataState === 'loading'}>
      {/* First, on a row of its own (25 December, on request). */}
      <View style={columns ? styles.whole : undefined}>
        <SuggestField label={t("Descrizione")} accessibilityLabel={t("Descrizione, obbligatoria")} value={values.description} error={errors.description} disabled={disabled} lines={textOnly ? 2 : 1} large={textOnly}
          max={expensePolicy.maxDescriptionLength} suggestions={descriptionMatches} suggestionsLabel={t("Descrizioni già usate")} suggestionsIcon={iconShapes.clock}
          onChange={(text) => onChange('description', clipToLength(text, expensePolicy.maxDescriptionLength))} onBlur={() => onBlur('description')} />
      </View>
      {!withoutDate && !textOnly && <View style={cell}>
        <DateField value={values.date} disabled={disabled} error={Boolean(errors.date)} onChange={(date) => onChange('date', date)} />
        {errors.date && <HelperText type="error" accessibilityRole="alert">{t(errors.date)}</HelperText>}
      </View>}
      {/* Without the date, across the row: category and fund stay side by side. */}
      <View style={columns && withoutDate && fund ? styles.whole : cell}>
        <MerchantField large={textOnly} value={merchant} merchants={merchants} error={merchantError} disabled={disabled} onChange={onMerchant} />
      </View>
      {!(textOnly && dataState === 'ready' && categories.length > 0) && <View style={cell}>
        {dataState !== 'ready' ? <View role="group" aria-label={dataState === 'loading' ? t("Categoria: caricamento in corso") : t("Categoria: dati non disponibili")}>
          <FieldRow label={t("Categoria")} value={dataState === 'loading' ? t("Caricamento…") : t("Dati non disponibili")} disabled />
        </View> : categories.length === 0 && !optionalCategory ? <View role="group" aria-label={t("Categoria")}>
          <FieldRow label={t("Categoria")} value={t("Nessuna")} error={Boolean(errors.categoryId)} />
          <HelperText type={errors.categoryId ? 'error' : 'info'} accessibilityRole={errors.categoryId ? 'alert' : undefined} style={{ color: errors.categoryId ? colors.error : colors.onSurfaceVariant }}>
            {t("Serve almeno una categoria per salvare la spesa: creala nella pagina Categorie.")}</HelperText>
        </View> : <SelectField panel whole search={t("Cerca categoria")} label={t("Categoria")} emptyLabel={t("Nessuna")} options={options} value={values.categoryId}
          onChange={(id) => onChange('categoryId', id)} disabled={disabled} error={errors.categoryId} />}
      </View>}
      {fund && <View style={cell}>{fund}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { gap: spacing.sm },
  columns: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing.md },
  // Two in a row whatever the width: more than a third, less than a half with the gap.
  cell: { flexGrow: 1, flexShrink: 1, flexBasis: '40%', minWidth: 0 },
  whole: { flexBasis: '100%' },
});
