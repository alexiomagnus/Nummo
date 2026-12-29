import type { entryRemoval, SharedDebt, SharedEntry, SharedGroupData } from '../../domain/sharedExpense';
import type { useI18n } from '../../i18n/I18nProvider';

type Translate = ReturnType<typeof useI18n>['t'];
type FormatAmount = ReturnType<typeof useI18n>['formatAmount'];

export const personName = (group: SharedGroupData, id: string, t: Translate): string =>
  id === group.self_id ? t("Tu") : group.people.find((p) => p.id === id)?.name ?? t("Persona rimossa");

// Who asks to join a synced group, on its card and on "Condivise".
export const pendingRequests = (count: number, t: Translate): string =>
  count === 1 ? t("1 richiesta di accesso in attesa") : t("{p0} richieste di accesso in attesa", { p0: count });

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

// The confirmation of deleting an expense in a group with repayments: they stay, and what everybody owes then.
export function removalText(group: SharedGroupData, { repayments, linked, debts }: Omit<ReturnType<typeof entryRemoval>, 'repayments'> & { repayments: readonly Pick<SharedEntry, 'amount_minor'>[] },
  t: Translate, formatAmount: FormatAmount): string {
  const total = formatAmount(repayments.reduce((sum, r) => sum + r.amount_minor, 0));
  const then = debts.length === 0 ? t("Siete in pari") : debts.map((debt) => debtText(group, debt, t, formatAmount)).join('. ');
  return linked ? (repayments.length === 1 ? t("Questa spesa ha un rimborso di {p0}. Se lo tieni: {p1}.", { p0: total, p1: then })
    : t("Questa spesa ha rimborsi per {p0}. Se li tieni: {p1}.", { p0: total, p1: then }))
    : t("I rimborsi del gruppo restano. Dopo: {p0}.", { p0: then });
}
