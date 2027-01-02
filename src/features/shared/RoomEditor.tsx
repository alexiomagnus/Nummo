import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText } from 'react-native-paper';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionPair, dialogActionsRow } from '../../components/Button';
import { DeleteAction } from '../../components/DeleteAction';
import { Portal } from '../../components/Portal';
import { useSnackbar } from '../../components/SnackbarHost';
import { TextField } from '../../components/TextField';
import { normalizeCategoryName } from '../../domain/category';
import { clipToLength } from '../../domain/policy';
import { sharedNameError, sharedPolicy } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { closeRoom, renameRoom } from '../../services/rooms';
import { spacing } from '../../theme/tokens';
import type { Room } from './useRooms';

// "Modifica" of a synced group, for its host (2 January 2027, on request): the name and the deletion. The people are in "Partecipanti".
export function RoomEditor({ room: { db, group }, close }: { room: Room; close: () => void }) {
  const { t } = useI18n();
  const notify = useSnackbar();
  // As it was on opening: a newer name from another device is a conflict.
  const [seen] = useState(group.name);
  const [name, setName] = useState(seen);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const save = async () => {
    if (busy) return;
    const next = normalizeCategoryName(name);
    const problem = sharedNameError(next);
    setInvalid(problem); setFailed(false);
    if (problem) return;
    if (next === seen) { close(); return; }
    setBusy(true);
    try { await renameRoom(db, group.id, seen, next); notify("Gruppo aggiornato."); close(); } catch { setFailed(true); } finally { setBusy(false); }
  };
  const remove = async () => {
    setFailed(false);
    try { await closeRoom(db, group.id); } catch { notify("Operazione non riuscita. Verifica accesso, connessione e dati aggiornati.", 'error'); return false; }
    notify("Gruppo eliminato."); close();
    return true;
  };
  return <Portal><Dialog visible fastScroll={false} unsaved={!busy && !deleting && name !== seen} onDismiss={() => { if (!busy && !deleting) close(); }}>
    <Dialog.Title>{t("Modifica gruppo")}</Dialog.Title>
    <View style={styles.content}>
      <TextField label={t("Nome del gruppo")} accessibilityLabel={t("Nome del gruppo, obbligatorio")} value={name} disabled={busy} error={invalid !== null}
        onChangeText={(value) => { setName(clipToLength(value, sharedPolicy.maxNameLength)); setInvalid(null); }} />
      {invalid && <HelperText type="error" accessibilityRole="alert">{t(invalid)}</HelperText>}
      {failed && <HelperText type="error" accessibilityRole="alert">{t("Nome non salvato. Controlla la connessione e che le regole Firebase siano aggiornate.")}</HelperText>}
    </View>
    <Dialog.Actions style={dialogActionsRow}>
      <View style={styles.remove}><DeleteAction labeled="wide" name={group.name} disabled={busy} onOpenChange={setDeleting} title={t("Eliminare il gruppo {p0}?", { p0: group.name })} confirmLabel={t("Elimina gruppo")}
        description={t("Il gruppo sparisce per tutti e non si può recuperare dall’app. Restano le quote e i movimenti personali già sincronizzati, e i dati nel tuo progetto Firebase.")} onDelete={remove} /></View>
      <View style={dialogActionPair}>
        <CancelButton narrowOnPhone disabled={busy || deleting} onPress={close}>{t("Annulla")}</CancelButton>
        <ConfirmButton narrowOnPhone disabled={busy || deleting} loading={busy} onPress={() => void save()}>{t("Salva")}</ConfirmButton>
      </View>
    </Dialog.Actions>
  </Dialog></Portal>;
}

const styles = StyleSheet.create({
  content: { minHeight: 0, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm },
  remove: { flexGrow: 1, alignItems: 'flex-start', marginRight: 0 },
});
