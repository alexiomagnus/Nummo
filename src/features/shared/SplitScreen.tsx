import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { ActionRow, ListGroup } from '../../components/ActionList';
import { Button } from '../../components/Button';
import { Portal } from '../../components/Portal';
import { ScreenLayer } from '../../components/ScreenLayer';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { SharedGroup } from '../../domain/sharedExpense';
import type { SplitState, SplitView } from '../../domain/splitState';
import { useI18n } from '../../i18n/I18nProvider';
import { layout, radius, spacing } from '../../theme/tokens';
import { PicturesContext } from './pictures';
import { SplitFields } from './SplitFields';

// "Dividi" of Nuova spesa on a screen of its own (2 January 2027, on request: inside the form it pushed the other fields down), with Back on phones too.
// Every change is kept at once, so Back and "Fatto" do the same. "Non dividere" sits beside "Fatto" (2 January, on request: as text in the top bar it was hard to see), outlined in the main colour with
// an icon (later the same day, chosen among six drawings: the tonal fill was lost on the dark page). `onGroup`: with more than one group.
export function SplitScreen({ group, state, view, pictures, disabled, error, onGroup, onChange, onRemove, onClose }: {
  group: SharedGroup; state: SplitState; view: SplitView; pictures: ReadonlyMap<string, string> | null; disabled: boolean; error: string | null;
  onGroup?: () => void; onChange: (state: SplitState) => void; onRemove: () => void; onClose: () => void;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return <Portal><ScreenLayer label={t("Dividi")} title={t("Dividi")} backLabel={t("Indietro")} onBack={onClose} onEscape={onClose}
    footer={<View style={styles.footer}>
      <Button mode="outlined" disabled={disabled} onPress={onRemove} textColor={disabled ? undefined : colors.primary} style={[styles.action, !disabled && { borderColor: colors.primary }]} contentStyle={styles.button}
        icon={({ size, color }) => <SvgIcon shape={iconShapes.userX} size={size} color={color} />}>{t("Non dividere")}</Button>
      <Button mode="contained" onPress={onClose} style={[styles.action, { borderColor: colors.primary }]} contentStyle={styles.button}>{t("Fatto")}</Button>
    </View>}>
    <View style={styles.content}>
      {onGroup && <ListGroup><ActionRow icon={iconShapes.users} title={t("Gruppo")} value={group.name} label={t("Gruppo: {p0}. Cambia gruppo", { p0: group.name })} disabled={disabled} onPress={onGroup} /></ListGroup>}
      <PicturesContext.Provider value={pictures}>
        <SplitFields key={group.id} group={group} state={state} view={view} disabled={disabled} error={error} onChange={onChange} />
      </PicturesContext.Provider>
    </View>
  </ScreenLayer></Portal>;
}

const styles = StyleSheet.create({
  // The whole width on large windows too (2 January, on request).
  content: { width: '100%', gap: spacing.md },
  footer: { width: '100%', flexDirection: 'row', gap: spacing.md },
  // Two halves of the same width, whatever the label: both with the border, so the labels line up too.
  action: { borderWidth: 2, flexGrow: 1, flexBasis: 0, borderRadius: radius.pill },
  button: { minHeight: layout.controlHeight - 4 },
});
