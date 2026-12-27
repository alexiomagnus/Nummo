import { StyleSheet } from 'react-native';
import type { Category } from '../../domain/category';
import type { TemplateData } from '../../domain/template';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { useFundsShown } from '../funds/fundsShown';

// Shared by the page Templates and the choice of a template in Nuova spesa, whose cards are the same (27 December, on request).
// Fund and merchant; the category only when there is neither, so the line is never empty.
export function useTemplateDetails(categories: readonly Category[], fundNames: ReadonlyMap<string, string>): (template: TemplateData) => string {
  const { t } = useI18n();
  const fundsShown = useFundsShown();
  return (template) => [fundsShown && template.fund_id ? fundNames.get(template.fund_id) ?? t("Fondo eliminato") : null, template.merchant].filter(Boolean).join(' • ')
    || (categories.find((category) => category.id === template.category_id)?.label ?? t("Categoria eliminata"));
}

export const templateGrid = StyleSheet.create({
  // Rows as tall as their tallest card.
  grid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: spacing.md } as object,
  // Beyond a phone, as many small cards as fit in a row (25 December, on request).
  wide: { gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' } as object,
});
