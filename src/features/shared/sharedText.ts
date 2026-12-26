import type { SharedDebt, SharedGroupData } from '../../domain/sharedExpense';
import type { useI18n } from '../../i18n/I18nProvider';

type Translate = ReturnType<typeof useI18n>['t'];
type FormatAmount = ReturnType<typeof useI18n>['formatAmount'];

export const personName = (group: SharedGroupData, id: string, t: Translate): string =>
  id === group.self_id ? t("Tu") : group.people.find((p) => p.id === id)?.name ?? t("Persona rimossa");

export function debtText(group: SharedGroupData, debt: SharedDebt, t: Translate, formatAmount: FormatAmount): string {
  const amount = formatAmount(debt.amount_minor);
  if (debt.to === group.self_id) return t("{p0} ti deve {p1}", { p0: personName(group, debt.from, t), p1: amount });
  if (debt.from === group.self_id) return t("Devi {p0} a {p1}", { p0: amount, p1: personName(group, debt.to, t) });
  return t("{p0} deve {p1} a {p2}", { p0: personName(group, debt.from, t), p1: amount, p2: personName(group, debt.to, t) });
}
