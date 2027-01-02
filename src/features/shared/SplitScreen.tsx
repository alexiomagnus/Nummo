import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { ActionRow, ListGroup } from '../../components/ActionList';
import { Button } from '../../components/Button';
import { Portal } from '../../components/Portal';
import { ScreenLayer } from '../../components/ScreenLayer';
import { iconShapes } from '../../components/SvgIcon';
import type { SharedGroup } from '../../domain/sharedExpense';
import type { SplitState, SplitView } from '../../domain/splitState';
import { useI18n } from '../../i18n/I18nProvider';
import { layout, radius, spacing } from '../../theme/tokens';
import { PicturesContext } from './pictures';
import { SplitFields } from './SplitFields';

// "Dividi" of Nuova spesa on a screen of its own (2 January 2027, on request: inside the form it pushed the other fields down): the amount,
// the group, who paid and the parts. Every change is kept at once, so Back and "Fatto" do the same. `onGroup`: with more than one group.
export function SplitScreen({ group, state, view, pictures, disabled, error, onGroup, onChange, onRemove, onClose }: {
  group: SharedGroup; state: SplitState; view: SplitView; pictures: ReadonlyMap<string, string> | null; disabled: boolean; error: string | null;
  onGroup?: () => void; onChange: (state: SplitState) => void; onRemove: () => void; onClose: () => void;
}) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  return <Portal><ScreenLayer label={t("Dividi")} title={t("Dividi")} backLabel={t("Indietro")} onBack={onClose} onEscape={onClose} detents="panel"
    footer={<View style={styles.footer}><Button mode="contained" onPress={onClose} style={styles.done} contentStyle={styles.button}>{t("Fatto")}</Button></View>}>
    <View style={styles.content}>
      {view.total !== null && <Text variant="displaySmall" style={[styles.amount, { color: colors.primary }]}>{formatAmount(view.total)}</Text>}
      {onGroup && <ListGroup><ActionRow icon={iconShapes.users} title={t("Gruppo")} value={group.name} label={t("Gruppo: {p0}. Cambia gruppo", { p0: group.name })} disabled={disabled} onPress={onGroup} /></ListGroup>}
      <PicturesContext.Provider value={pictures}>
        <SplitFields group={group} state={state} view={view} disabled={disabled} error={error} onChange={onChange} />
      </PicturesContext.Provider>
      <Button mode="text" disabled={disabled} onPress={onRemove}>{t("Non dividere")}</Button>
    </View>
  </ScreenLayer></Portal>;
}

const styles = StyleSheet.create({
  // As wide as a form on large windows.
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: spacing.md },
  amount: { textAlign: 'center', fontWeight: '600', fontVariant: ['tabular-nums'] },
  footer: { width: '100%', maxWidth: 560, alignSelf: 'center', flexDirection: 'row' },
  done: { flexGrow: 1, borderRadius: radius.pill },
  button: { minHeight: layout.controlHeight },
});
