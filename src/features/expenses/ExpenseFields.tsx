import { AmountField } from '../../components/TextField';
import { SuggestField } from './SuggestField';
import { FieldRow } from '../../components/FieldRow';
import { ArchiveCurrency, useI18n } from '../../i18n/I18nProvider';
import { currencyName } from '../../i18n/translate';
import type { Currency } from '../../domain/currency';
import { useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import type { Category } from '../../domain/category';
import { clipToLength, expensePolicy } from '../../domain/policy';
import { amountInputFits } from '../../domain/expense';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { DateField } from '../../components/DateField';
import { SelectField } from '../../components/SelectField';
import { iconShapes } from '../../components/SvgIcon';
import { radius, spacing } from '../../theme/tokens';
import { useSizeClass, useWindowWidth } from '../../theme/useSizeClass';
import type { RankedMerchant } from '../../domain/merchant';
import { suggestDescriptions, type RankedDescription } from '../../domain/description';
import { AmountHero } from './AmountHero';
import { MerchantField } from './MerchantField';

export type BaseField = 'amount' | 'description' | 'categoryId' | 'date';
type Props = {
  values: Record<BaseField, string>;
  errors: Partial<Record<BaseField, string>>;
  categories: readonly Category[];
  dataState?: 'loading' | 'ready' | 'error';
  disabled?: boolean;
  // A shorter, denser form: the receipt review and the editors (expense, series, template, list).
  dense?: boolean;
  // Rendered below the category picker (the repeat switch and its options).
  extra?: ReactNode;
  // Rendered to the right of the category picker, in halves (from medium up: the fund field).
  // Fondo: beside Categoria, in halves, or (`fundBelow`, phones) on its own row below it.
  fund?: ReactNode;
  fundBelow?: boolean;
  // "Esercente", after the description: only the expense editor shows it.
  merchant?: { value: string; merchants: readonly RankedMerchant[]; error?: string; onChange: (value: string) => void };
  // Descriptions already used, best first (rankDescriptions), proposed while typing: the same two places as "Esercente".
  descriptions?: readonly RankedDescription[];
  // Templates: no date field (22 November, on request); the amount takes the whole first row.
  withoutDate?: boolean;
  // Shared expenses: the amount large and centred, as in Nuova spesa, and the date beside the category (below it on phones). The fund goes below.
  hero?: boolean;
  // The editors (expense, series, template): 'tall' gives the description one more line, only "Modifica spesa" of a one-off expense,
  // which has room to spare (user's request, 25 November).
  editor?: boolean | 'tall';
  // The currency of the amount, when it is not the archive's (paid on a trip).
  amountCurrency?: Currency;
  onChange: (field: BaseField, value: string) => void;
  onBlur: (field: BaseField) => void;
};

// Shared by the editors and the templates (Nuova spesa has its own rows: NewExpenseFields). One column,
// amount + date on the first row (also on phones, where they share it in halves), then description, merchant (optional), category and `extra` (repeat).
// Every other field is required; the screen does not star them one by one.
export function ExpenseFields({ values, errors, categories, dataState = 'ready', disabled, dense = false, extra, fund, fundBelow = false, merchant, descriptions, withoutDate = false, hero = false, editor = false, amountCurrency, onChange, onBlur }: Props) {
  const { t, language, currency } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  const windowWidth = useWindowWidth();
  const matches = useMemo(() => descriptions ? suggestDescriptions(descriptions, values.description) : [], [descriptions, values.description]);
  // Only real categories (26 December, on request): an empty choice shows "Scegli", never the first one of the list, and saving asks for one.
  const options = useMemo(() => categories.map((category) => ({
    value: category.id, label: category.label, icon: category.icon ? <CategoryGlyph icon={category.icon} size={20} /> : undefined,
  })), [categories]);
  const merchantField = merchant ? <MerchantField value={merchant.value} merchants={merchant.merchants} error={merchant.error} disabled={disabled} onChange={merchant.onChange} /> : null;
  return (
    <View style={[styles.layout, (dense || fundBelow) && styles.denseLayout]} aria-busy={dataState === 'loading'}>
      {hero ? <AmountHero tight value={values.amount} error={errors.amount} disabled={disabled} room={Math.min(windowWidth - spacing.xl * 2, 480)}
        onChange={(value) => onChange('amount', value)} onBlur={() => onBlur('amount')} /> : <View>
        <View style={[styles.firstRow, compact && styles.firstRowCompact]}>
          <View style={[styles.amount, compact && styles.amountCompact]}>
            <ArchiveCurrency currency={amountCurrency ?? currency}><AmountField label={t("Importo")} accessibilityLabel={t("Importo in {p0}, obbligatorio", { p0: currencyName(amountCurrency ?? currency, language) })} value={values.amount} error={Boolean(errors.amount)} disabled={disabled}
              onChangeText={(value) => { if (amountInputFits(value)) onChange('amount', value); }} onBlur={() => onBlur('amount')} /></ArchiveCurrency>
          </View>
          {!withoutDate && <View style={[styles.date, compact && styles.dateCompact]}>
            <DateField value={values.date} disabled={disabled} error={Boolean(errors.date)} onChange={(date) => onChange('date', date)} />
          </View>}
        </View>
        {errors.amount && <HelperText type="error" accessibilityRole="alert">{t(errors.amount)}</HelperText>}
        {!withoutDate && errors.date && <HelperText type="error" accessibilityRole="alert">{t(errors.date)}</HelperText>}
      </View>}
      <SuggestField label={t("Descrizione")} accessibilityLabel={t("Descrizione, obbligatoria")} value={values.description} error={errors.description} disabled={disabled}
        lines={!dense || editor === 'tall' ? 3 : 2} max={expensePolicy.maxDescriptionLength} suggestions={matches} suggestionsLabel={t("Descrizioni già usate")} suggestionsIcon={iconShapes.clock}
        onChange={(value) => onChange('description', clipToLength(value, expensePolicy.maxDescriptionLength))} onBlur={() => onBlur('description')} />
      {merchantField}
      <View style={hero ? (compact ? styles.heroColumn : styles.categoryRow) : fund ? (fundBelow ? styles.categoryColumn : styles.categoryRow) : undefined}>
        <View style={(hero && !compact) || (!hero && fund && !fundBelow) ? styles.half : undefined}>
        {dataState !== 'ready' ? (
          // Keep the category field's footprint while reading: [] is not an empty archive yet.
          <View role="group" aria-label={dataState === 'loading' ? t("Categoria: caricamento in corso") : t("Categoria: dati non disponibili")}>
            <FieldRow label={t("Categoria")} value={dataState === 'loading' ? t("Caricamento…") : t("Dati non disponibili")} disabled />
          </View>
        ) : categories.length === 0 ? (
          <View style={[styles.empty, { backgroundColor: colors.elevation.level2 }]} role="group" aria-label={t("Categoria")}>
            <View style={styles.emptyText}>
              <Text variant="titleSmall">{t("Nessuna categoria")}</Text>
              <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Serve almeno una categoria per salvare la spesa: creala nella pagina Categorie.")}</Text>
            </View>
            {errors.categoryId && <HelperText type="error" accessibilityRole="alert" style={styles.helper}>{t(errors.categoryId)}</HelperText>}
          </View>
        ) : (
          <SelectField panel whole label={t("Categoria")} options={options} value={values.categoryId} onChange={(id) => onChange('categoryId', id)}
            disabled={disabled} error={errors.categoryId} />
        )}
        </View>
        {hero ? <View style={compact ? undefined : styles.half}>
          <DateField value={values.date} disabled={disabled} error={Boolean(errors.date)} onChange={(date) => onChange('date', date)} />
          {errors.date && <HelperText type="error" accessibilityRole="alert">{t(errors.date)}</HelperText>}
        </View> : fund ? <View style={fundBelow ? undefined : styles.half}>{fund}</View> : null}
      </View>
      {hero && fund}
      {extra ? <View style={[styles.extra, dense && styles.denseExtra]}>{extra}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  layout: { gap: spacing.lg },
  denseLayout: { gap: spacing.md },
  denseExtra: { marginTop: 0 },
  // Layout gap (16) + 8 = the 24 dp used between repeat and promo price.
  extra: { marginTop: spacing.sm },
  firstRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  categoryRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  categoryColumn: { gap: spacing.lg },
  // Half a phone does not hold "Categoria" with its value.
  heroColumn: { gap: spacing.md },
  half: { flex: 1, minWidth: 0 },
  amount: { flex: 1, minWidth: 0 },
  // Same length as the amount from medium too (user's request, 23 November; it was 200 wide beside a stretched amount).
  date: { flex: 1, minWidth: 0 },
  // Phones: date to the right of the amount in two equal halves; where a half would not hold its value (2 × 140 + gap) the row wraps.
  firstRowCompact: { flexWrap: 'wrap', rowGap: spacing.md },
  amountCompact: { flexGrow: 1, flexShrink: 1, flexBasis: 140 },
  dateCompact: { flexGrow: 1, flexShrink: 1, flexBasis: 140, width: 'auto', minWidth: 0 },
  helper: { flex: 1, paddingBottom: 0, minHeight: 20 },
  empty: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, borderRadius: radius.card, padding: spacing.lg },
  emptyText: { flex: 1, minWidth: 180, gap: spacing.xs },
});
