import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { currencyStep } from '../../domain/currency';
import type { SharedGroupData } from '../../domain/sharedExpense';
import { leftOut, moveShare, paidBy, shareSnap, toggleShare, typeShare, viewSplit, type SplitState, type SplitView } from '../../domain/splitState';
import { useI18n } from '../../i18n/I18nProvider';
import { mixColors, ringTints } from '../../theme/palette';
import { spacing } from '../../theme/tokens';
import { useShortWindow, useSizeClass } from '../../theme/useSizeClass';
import { DebtTable } from './DebtTable';
import { personGrid } from './PersonTile';
import { ShareCard } from './ShareCard';
import { debtText, personName } from './sharedText';
import { SplitRing } from './SplitRing';

// Who paid and how an expense is split: the amount as a ring to drag and a card for each person (2 January 2027, chosen by the user among six
// drawings, docs/funzionalita.md). The same on the screen of "Dividi" in Nuova spesa and, on request, in the editor of a shared expense.
// `table`: who owes whom row by row, in the editor; else in one line.
export function SplitFields({ group, state, view: saved, disabled, table = false, error, onChange }: {
  group: SharedGroupData; state: SplitState; view: SplitView; disabled: boolean; table?: boolean; error?: string | null; onChange: (state: SplitState) => void;
}) {
  const { t, formatAmount, typedAmount, currency } = useI18n();
  const { colors, dark } = useTheme();
  const step = currencyStep(currency);
  // On a wide and low window the cards are lower (the name beside the picture) and the last line closer to them, so that it stays above the actions.
  const low = useShortWindow(lowWindow);
  const tight = useSizeClass() !== 'compact' && low;
  // While a handle is held the parts move only here: the form and its draft get them when it is let go.
  const [held, setHeld] = useState<SplitState | null>(null);
  const latest = useRef<SplitState | null>(null);
  const hold = (next: SplitState | null) => { latest.current = next; setHeld(next); };
  const letGo = (commit: boolean) => { const next = latest.current; hold(null); if (commit && next) onChange(next); };
  const now = held ?? state;
  const view = held ? viewSplit(group, held, saved.total, step) : saved;
  const { total, left, custom } = view;
  const tints = ringTints(colors.primary);
  const people = view.people.map((person, index) => ({ ...person, name: personName(group, person.id, t), out: leftOut(now, person),
    tint: index === 0 ? { background: colors.primary, label: colors.onPrimary } : tints[(index - 1) % tints.length]! }));
  const parts = people.filter((person) => person.included).map(({ id, name, tint, amount }) => ({ id, name, amount: amount ?? 0,
    // The pale tints are lost on a light page.
    color: dark || id === group.self_id ? tint.background : mixColors(tint.background, tint.label, 0.72) }));
  const sharing = people.filter((person) => !person.out).length;
  // Who owes whom. In one line, with more debts, what the owner gets or gives.
  const debts = view.debts.filter((debt) => debt.amount_minor > 0);
  const result = total === null ? t("Scrivi l’importo della spesa per cambiare le quote.")
    : left !== 0 ? (left > 0 ? t("Da assegnare: {p0}", { p0: formatAmount(left) }) : t("Di troppo: {p0}", { p0: formatAmount(-left) }))
    : debts.length > 1 && view.mine ? t("Devi ricevere {p0}", { p0: formatAmount(debts.reduce((sum, debt) => sum + debt.amount_minor, 0)) })
    : debts.filter((debt) => debts.length === 1 || debt.from === group.self_id).map((debt) => debtText(group, debt, t, formatAmount))[0] ?? '';
  const muted = { color: colors.onSurfaceVariant };
  return <View style={[styles.root, tight && styles.tight]}>
    <SplitRing parts={parts} even={!custom} total={total} caption={group.name} snap={total === null ? step : shareSnap(total, step)}
      movable={!disabled && total !== null && left === 0 && people.every((person) => person.amount !== null)}
      onMove={(from, to, wanted) => hold(moveShare(state, saved, from, to, wanted, step, typedAmount))} onDone={letGo} />
    <Text variant="bodySmall" style={[styles.text, muted, tight && styles.apart]}>{t("Tocca chi ha pagato")}</Text>
    <View role="list" aria-label={t("Chi partecipa")} style={[personGrid, cardGrid(tight ? 210 : 152, people.length === 4)]}>
      {people.map((person) => <ShareCard low={tight} key={person.id} id={person.id} name={person.name} tint={person.tint} owner={person.id === group.self_id} payer={person.payer} out={person.out} onlyOne={!person.out && sharing === 1}
        text={total === null ? null : now.typed ? now.typed[person.id] ?? '' : person.amount === null ? '' : typedAmount(person.amount)} invalid={custom && person.amount === null} disabled={disabled}
        onPay={() => onChange(paidBy(state, person.id))} onToggle={() => onChange(toggleShare(state, saved, person.id))}
        onType={(text) => onChange(typeShare(state, saved, person.id, text, typedAmount))} />)}
    </View>
    {table && total !== null && left === 0 ? debts.length > 0 && <DebtTable group={group} debts={debts} />
      : <Text variant="bodyMedium" accessibilityLiveRegion="polite" style={[styles.text, muted, tight && styles.close]}>{result}</Text>}
    {error && <HelperText type="error" accessibilityRole="alert" style={styles.text}>{t(error)}</HelperText>}
    {custom && <Button mode="text" disabled={disabled} onPress={() => onChange({ ...state, typed: null })}>{t("Parti uguali")}</Button>}
  </View>;
}

// The cards fill the whole width (2 January, on request): no empty place beside two people. Four go in pairs until they fit one row, never three and one.
function cardGrid(least: number, four: boolean) {
  const narrowest = `min(${least}px, calc(50% - 6px))`;
  const width = four ? `max(${narrowest}, min(calc(50% - 6px), calc((${4 * least + 3 * spacing.md}px - 100%) * 999)))` : narrowest;
  return { gridTemplateColumns: `repeat(auto-fit, minmax(${width}, 1fr))` } as object;
}

// Under this height the ring, two cards and the actions do not fit one above the other.
const lowWindow = 800;

const styles = StyleSheet.create({
  root: { width: '100%', gap: spacing.md, paddingTop: spacing.sm },
  tight: { paddingTop: 0 },
  // More space between the ring and the cards (2 January, on request), less under them.
  apart: { marginTop: spacing.sm },
  close: { marginTop: -spacing.sm },
  text: { textAlign: 'center' },
});
