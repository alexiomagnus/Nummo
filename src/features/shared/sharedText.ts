import type { SharedDebt, SharedEntry, SharedGroupData } from '../../domain/sharedExpense';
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

// A repayment in the group's list (26 December, chosen by the user in place of "Emma → Tu"): the other person, then a short label with
// the direction of the money.
export function repaymentText(group: SharedGroupData, entry: Pick<SharedEntry, 'payer_id' | 'shares'>, t: Translate): { person: string; label: string; way: 'received' | 'given' | 'others' } {
  const from = personName(group, entry.payer_id, t), to = entry.shares[0]!.person_id;
  if (to === group.self_id) return { person: from, label: t("Ti ha rimborsato"), way: 'received' };
  if (entry.payer_id === group.self_id) return { person: personName(group, to, t), label: t("Rimborso dato"), way: 'given' };
  return { person: from, label: t("Ha rimborsato {p0}", { p0: personName(group, to, t) }), way: 'others' };
}
