import { useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { DateField } from '../../components/DateField';
import { FieldBox, FieldLabel, FieldRow, fieldRowHeight } from '../../components/FieldRow';
import { SelectField } from '../../components/SelectField';
import { iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import { suggestDescriptions, type RankedDescription } from '../../domain/description';
import { merchantPolicy, suggestMerchants, type RankedMerchant } from '../../domain/merchant';
import { clipToLength, expensePolicy } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { NoFundAvatar } from '../funds/FundAvatar';
import type { BaseField } from './ExpenseFields';
import { useSuggestions, type Suggestion } from './useSuggestions';

const noDescriptions: readonly RankedDescription[] = [];

// The rows under the amount of Nuova spesa (25 December, on request, after a drawing): the name on the left, the value on the right, in two
// columns where there is room. The editors keep their own form (ExpenseFields). `fund`: the fund row, when there are funds.
export function NewExpenseFields({ values, errors, categories, dataState, disabled, columns, fund, merchant, merchants, merchantError, descriptions = noDescriptions, onChange, onMerchant, onBlur }: {
  values: Record<BaseField, string>; errors: Partial<Record<BaseField, string>>; categories: readonly Category[]; dataState: 'loading' | 'ready' | 'error'; disabled: boolean;
  columns: boolean; fund?: ReactNode; merchant: string; merchants: readonly RankedMerchant[]; merchantError?: string; descriptions?: readonly RankedDescription[];
  onChange: (field: BaseField, value: string) => void; onMerchant: (value: string) => void; onBlur: (field: BaseField) => void;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const merchantMatches = useMemo(() => suggestMerchants(merchants, merchant), [merchants, merchant]);
  const descriptionMatches = useMemo(() => suggestDescriptions(descriptions, values.description), [descriptions, values.description]);
  const options = useMemo(() => [
    { value: '', label: t("Nessuna categoria"), icon: <NoFundAvatar size={24} /> },
    ...categories.map(({ id, label, icon }) => ({ value: id, label, icon: icon ? <CategoryGlyph icon={icon} size={20} /> : undefined })),
  ], [categories, t]);
  const cell = columns ? styles.cell : undefined;
  return (
    <View style={[styles.rows, columns && styles.columns]} aria-busy={dataState === 'loading'}>
      <View style={cell}>
        <DateField row value={values.date} disabled={disabled} error={Boolean(errors.date)} onChange={(date) => onChange('date', date)} />
        {errors.date && <HelperText type="error" accessibilityRole="alert">{t(errors.date)}</HelperText>}
      </View>
      <View style={cell}>
        <TextRow label={t("Esercente")} accessibilityLabel={t("Esercente, facoltativo")} value={merchant} error={merchantError} disabled={disabled}
          suggestions={merchantMatches} suggestionsLabel={t("Esercenti già usati")} suggestionsIcon={iconShapes.store} autoCapitalize="words" autoCorrect={false}
          onChange={(text) => onMerchant(clipToLength(text, merchantPolicy.maxTypedLength))} />
      </View>
      <View style={cell}>
        {dataState !== 'ready' ? <View role="group" aria-label={dataState === 'loading' ? t("Categoria: caricamento in corso") : t("Categoria: dati non disponibili")}>
          <FieldRow label={t("Categoria")} value={dataState === 'loading' ? t("Caricamento…") : t("Dati non disponibili")} disabled />
        </View> : categories.length === 0 ? <View role="group" aria-label={t("Categoria")}>
          <FieldRow label={t("Categoria")} value={t("Nessuna")} error={Boolean(errors.categoryId)} />
          <HelperText type={errors.categoryId ? 'error' : 'info'} accessibilityRole={errors.categoryId ? 'alert' : undefined} style={{ color: errors.categoryId ? colors.error : colors.onSurfaceVariant }}>
            {t("Serve almeno una categoria per salvare la spesa: creala nella pagina Categorie.")}</HelperText>
        </View> : <SelectField panel whole row emptyLabel={t("Nessuna")} label={t("Categoria")} options={options} value={values.categoryId}
          onChange={(id) => onChange('categoryId', id)} disabled={disabled} error={errors.categoryId} />}
      </View>
      {fund && <View style={cell}>{fund}</View>}
      {/* The whole row with a fund, the free half of the last one without. */}
      <View style={columns ? (fund ? styles.whole : styles.cell) : undefined}>
        <TextRow label={t("Descrizione")} accessibilityLabel={t("Descrizione, obbligatoria")} value={values.description} error={errors.description} disabled={disabled} grows
          max={expensePolicy.maxDescriptionLength} suggestions={descriptionMatches} suggestionsLabel={t("Descrizioni già usate")} suggestionsIcon={iconShapes.clock}
          onChange={(text) => onChange('description', clipToLength(text, expensePolicy.maxDescriptionLength))} onBlur={() => onBlur('description')} />
      </View>
    </View>
  );
}

// A text on the same kind of row, with the names already used under it. `grows`: a long text takes more lines. The count of
// characters shows only near the limit, so the row stays as clean as the others.
function TextRow({ label, accessibilityLabel, value, error, disabled, grows = false, max, suggestions: matches, suggestionsLabel, suggestionsIcon, onChange, onBlur, ...input }: {
  label: string; value: string; error?: string; disabled: boolean; grows?: boolean; max?: number; suggestions: readonly Suggestion[]; suggestionsLabel: string; suggestionsIcon: string;
  onChange: (value: string) => void; onBlur?: () => void;
} & Pick<TextInputProps, 'accessibilityLabel' | 'autoCapitalize' | 'autoCorrect'>) {
  const { t } = useI18n();
  const { colors, fonts } = useTheme();
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const suggestions = useSuggestions({ value, suggestions: matches, label: suggestionsLabel, icon: suggestionsIcon, disabled, onPick: onChange });
  const length = Array.from(value).length;
  return (
    <View>
      <FieldBox error={Boolean(error)} focused={focused} disabled={disabled} style={styles.textRow}>
        {/* The name is part of the field: pressing it writes there. The field already has its accessible name. */}
        <Pressable aria-hidden tabIndex={-1} onPress={() => field.current?.focus()} style={styles.name}><FieldLabel error={Boolean(error)}>{label}</FieldLabel></Pressable>
        <TextInput ref={field} {...input} value={value} multiline={grows} rows={grows ? 1 : undefined} autoComplete="off" readOnly={disabled} aria-disabled={disabled} aria-invalid={Boolean(error)}
          accessibilityLabel={accessibilityLabel} onChangeText={(text) => { onChange(text); suggestions.changed(); }}
          onFocus={() => { setFocused(true); suggestions.focus(); }} onBlur={() => { setFocused(false); suggestions.blur(); onBlur?.(); }}
          onKeyPress={suggestions.onKeyPress} {...{ role: 'combobox', 'aria-expanded': suggestions.open }} {...suggestions.aria}
          style={[fonts.bodyLarge as object, styles.input, grows && styles.growing, { color: colors.onSurface, caretColor: colors.primary } as object]} />
      </FieldBox>
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      {max !== undefined && length >= max * 0.8 && <Text variant="bodySmall" style={[styles.count, { color: colors.onSurfaceVariant }]}>{length}/{max}</Text>}
      {suggestions.list}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { gap: spacing.sm },
  columns: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing.md },
  // Two in a row whatever the width: more than a third, less than a half with the gap.
  cell: { flexGrow: 1, flexShrink: 1, flexBasis: '40%', minWidth: 0 },
  whole: { flexBasis: '100%' },
  textRow: { flexDirection: 'row', alignItems: 'stretch' },
  name: { justifyContent: 'center', paddingLeft: spacing.lg, paddingRight: spacing.lg },
  input: { flex: 1, minWidth: 0, minHeight: fieldRowHeight - 2, paddingVertical: 0, paddingLeft: 0, paddingRight: spacing.lg, borderWidth: 0, textAlign: 'right', outlineStyle: 'none' } as object,
  growing: { paddingVertical: 13, maxHeight: 122, resize: 'none', fieldSizing: 'content' } as object,
  count: { textAlign: 'right', paddingRight: spacing.lg, paddingTop: 2 },
});
