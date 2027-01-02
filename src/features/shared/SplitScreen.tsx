import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { ActionRow, ListGroup } from '../../components/ActionList';
import { Button } from '../../components/Button';
import { Portal } from '../../components/Portal';
import { ScreenLayer } from '../../components/ScreenLayer';
import { iconShapes } from '../../components/SvgIcon';
import { currencyStep } from '../../domain/currency';
import type { SharedGroup } from '../../domain/sharedExpense';
import { leftOut, moveShare, shareSnap, toggleShare, typeShare, viewSplit, type SplitState, type SplitView } from '../../domain/splitState';
import { useI18n } from '../../i18n/I18nProvider';
import { mixColors, ringTints } from '../../theme/palette';
import { layout, radius, spacing } from '../../theme/tokens';
import { personGrid } from './PersonTile';
import { PicturesContext } from './pictures';
import { ShareCard } from './ShareCard';
import { debtText, personName } from './sharedText';
import { SplitRing } from './SplitRing';

// "Dividi" of Nuova spesa on a screen of its own (2 January 2027, on request: inside the form it pushed the other fields down), with Back on phones too:
// the amount as a ring to drag and a card for each person, chosen the same day among six drawings (docs/funzionalita.md). Every change is kept
// at once, so Back and "Fatto" do the same. `onGroup`: with more than one group.
export function SplitScreen({ group, state, view: saved, pictures, disabled, error, onGroup, onChange, onRemove, onClose }: {
  group: SharedGroup; state: SplitState; view: SplitView; pictures: ReadonlyMap<string, string> | null; disabled: boolean; error: string | null;
  onGroup?: () => void; onChange: (state: SplitState) => void; onRemove: () => void; onClose: () => void;
}) {
  const { t, formatAmount, typedAmount, currency } = useI18n();
  const { colors, dark } = useTheme();
  const step = currencyStep(currency);
  // While a handle is held the parts move only here: the form under this screen and its draft get them when it is let go.
  const [held, setHeld] = useState<SplitState | null>(null);
  const latest = useRef<SplitState | null>(null);
  const hold = (next: SplitState | null) => { latest.current = next; setHeld(next); };
  const letGo = (commit: boolean) => { const next = latest.current; hold(null); if (commit && next) onChange(next); };
  const now = held ?? state;
  const view = held ? viewSplit(group, held, saved.total, step) : saved;
  const { total, left, custom, debts } = view;
  const tints = ringTints(colors.primary);
  const people = view.people.map((person, index) => ({ ...person, name: personName(group, person.id, t), out: leftOut(now, person),
    tint: index === 0 ? { background: colors.primary, label: colors.onPrimary } : tints[(index - 1) % tints.length]! }));
  const parts = people.filter((person) => person.included).map(({ id, name, tint, amount }, index) => ({ id, name, amount: amount ?? 0,
    // The pale tints are lost on a light page.
    color: dark || (index === 0 && id === group.self_id) ? tint.background : mixColors(tint.background, tint.label, 0.72) }));
  const sharing = people.filter((person) => !person.out).length;
  // Who owes whom, in one line: with more debts, what the owner gets or gives.
  const own = debts.filter((debt) => debt.amount_minor > 0);
  const result = total === null ? t("Scrivi l’importo della spesa per cambiare le quote.")
    : left !== 0 ? (left > 0 ? t("Da assegnare: {p0}", { p0: formatAmount(left) }) : t("Di troppo: {p0}", { p0: formatAmount(-left) }))
    : own.length > 1 && view.mine ? t("Devi ricevere {p0}", { p0: formatAmount(own.reduce((sum, debt) => sum + debt.amount_minor, 0)) })
    : own.filter((debt) => own.length === 1 || debt.from === group.self_id).map((debt) => debtText(group, debt, t, formatAmount))[0] ?? '';
  return <Portal><ScreenLayer label={t("Dividi")} title={t("Dividi")} backLabel={t("Indietro")} onBack={onClose} onEscape={onClose}
    headerActions={<Button mode="text" disabled={disabled} onPress={onRemove}>{t("Non dividere")}</Button>}
    footer={<View style={styles.footer}><Button mode="contained" onPress={onClose} style={styles.done} contentStyle={styles.button}>{t("Fatto")}</Button></View>}>
    <View style={styles.content}>
      {onGroup && <ListGroup><ActionRow icon={iconShapes.users} title={t("Gruppo")} value={group.name} label={t("Gruppo: {p0}. Cambia gruppo", { p0: group.name })} disabled={disabled} onPress={onGroup} /></ListGroup>}
      <SplitRing key={group.id} parts={parts} even={!custom} total={total} caption={group.name} snap={total === null ? step : shareSnap(total, step)}
        movable={!disabled && total !== null && left === 0 && people.every((person) => person.amount !== null)}
        onMove={(from, to, wanted) => hold(moveShare(state, saved, from, to, wanted, step, typedAmount))} onDone={letGo} />
      <Text variant="bodySmall" style={[styles.text, { color: colors.onSurfaceVariant }]}>{t("Tocca chi ha pagato")}</Text>
      <PicturesContext.Provider value={pictures}>
        <View role="list" aria-label={t("Chi partecipa")} style={personGrid}>
          {people.map((person) => <ShareCard key={person.id} id={person.id} name={person.name} tint={person.tint} owner={person.id === group.self_id} payer={person.payer} out={person.out} onlyOne={!person.out && sharing === 1}
            text={total === null ? null : now.typed ? now.typed[person.id] ?? '' : person.amount === null ? '' : typedAmount(person.amount)} invalid={custom && person.amount === null} disabled={disabled}
            onPay={() => onChange({ ...state, payer: person.id, previous: null })} onToggle={() => onChange(toggleShare(state, saved, person.id))}
            onType={(text) => onChange(typeShare(state, saved, person.id, text, typedAmount))} />)}
        </View>
      </PicturesContext.Provider>
      <Text variant="bodyMedium" accessibilityLiveRegion="polite" style={[styles.text, { color: colors.onSurfaceVariant }]}>{result}</Text>
      {error && <HelperText type="error" accessibilityRole="alert" style={styles.text}>{t(error)}</HelperText>}
      {custom && <Button mode="text" disabled={disabled} onPress={() => onChange({ ...state, typed: null })}>{t("Parti uguali")}</Button>}
    </View>
  </ScreenLayer></Portal>;
}

const styles = StyleSheet.create({
  // As wide as a form on large windows.
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: spacing.md, paddingTop: spacing.sm },
  text: { textAlign: 'center' },
  footer: { width: '100%', maxWidth: 560, alignSelf: 'center', flexDirection: 'row' },
  done: { flexGrow: 1, borderRadius: radius.pill },
  button: { minHeight: layout.controlHeight },
});
