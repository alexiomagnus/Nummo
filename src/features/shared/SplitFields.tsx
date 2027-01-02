import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import type { SharedGroupData } from '../../domain/sharedExpense';
import { tapSplit, toggleCustomSplit, type SplitState, type SplitView } from '../../domain/splitState';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { DebtTable } from './DebtTable';
import { ShareTiles } from './ShareTiles';
import { SplitPeople } from './SplitPeople';
import { personName } from './sharedText';

// Who paid and how an expense is split: on the screen of "Dividi" in Nuova spesa (SplitScreen) and in the editor of a shared expense (2 January 2027, on request:
// one place to write expenses). `table`: who owes whom, in the editor; in Nuova spesa, shorter, the part is under each name.
export function SplitFields({ group, state, view, disabled, table = false, error, onChange }: {
  group: SharedGroupData; state: SplitState; view: SplitView; disabled: boolean; table?: boolean; error?: string | null; onChange: (state: SplitState) => void;
}) {
  const { t, formatAmount, typedAmount } = useI18n();
  const { colors } = useTheme();
  const { custom, left } = view;
  const name = (person: string) => personName(group, person, t);
  return <View style={styles.split}>
    <SplitPeople disabled={disabled} parts={!table && !custom} hint={custom ? t("Chi ha pagato?") : t("1 tocco: paga • 2 tocchi: non divide")} onPress={(person) => onChange(tapSplit(state, view, person))}
      people={view.people.map((person) => ({ ...person, name: name(person.id) }))} />
    {table && view.debts.length > 0 && <DebtTable group={group} debts={view.debts} />}
    <Button mode="text" disabled={disabled} onPress={() => onChange(toggleCustomSplit(state, view, typedAmount))}>{custom ? t("Parti uguali") : t("Importi diversi")}</Button>
    {custom && <ShareTiles disabled={disabled} shares={view.people.map(({ id, amount }) => ({ id, name: name(id), text: state.typed?.[id] ?? '', invalid: amount === null }))}
      onChange={(person, value) => onChange({ ...state, typed: { ...state.typed, [person]: value } })} />}
    {left !== 0 && <Text variant="bodyMedium" accessibilityLiveRegion="polite" style={[styles.center, { color: colors.onSurfaceVariant }]}>
      {left > 0 ? t("Da assegnare: {p0}", { p0: formatAmount(left) }) : t("Di troppo: {p0}", { p0: formatAmount(-left) })}</Text>}
    {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
  </View>;
}

const styles = StyleSheet.create({
  split: { gap: spacing.md, paddingTop: spacing.sm },
  center: { textAlign: 'center' },
});
