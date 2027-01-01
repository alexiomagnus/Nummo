import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { ListGroup, PlainRow } from '../../components/ActionList';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionsRow } from '../../components/Button';
import { Portal } from '../../components/Portal';
import { iconShapes } from '../../components/SvgIcon';
import { TextField } from '../../components/TextField';
import { useI18n } from '../../i18n/I18nProvider';
import { invitation } from '../../services/roomInvitation';
import { isGuard } from '../../theme/backStack';
import { spacing } from '../../theme/tokens';
import { useProfileName } from './useProfileName';

// Once used or given up, the invitation leaves the address: a reload must not propose it again. The screen of the invitation added the
// entry of Back (backStack.ts) with the same address, so the other of the two entries is cleaned when the page moves onto it: otherwise
// closing the screen would open it again.
export function leaveInvitation() {
  const clean = () => history.replaceState(history.state, '', '/');
  if (!invitation(location.href)) return;
  const left = location.href, other = !isGuard(history.state);
  clean();
  const arrive = () => {
    if (isGuard(history.state) !== other) return;
    window.removeEventListener('popstate', arrive);
    if (location.href === left) clean();
  };
  window.addEventListener('popstate', arrive);
}

// Asking to join a group, from its link: who receives the request is on screen before signing in.
export function RoomJoin({ url, onChangeUrl, busy, error, profile, saveProfile, onJoin, close }: {
  url: string; onChangeUrl: (url: string) => void; busy: boolean; error: string | null;
  profile: string; saveProfile: (name: string) => void; onJoin: (name: string) => Promise<void>; close: () => void;
}) {
  const { t, currency } = useI18n();
  const { colors } = useTheme();
  const joining = useProfileName(profile, saveProfile);
  const input = invitation(url);
  const wrong = !input && url.trim() !== '';
  const foreign = input !== null && input.currency !== currency;
  const ask = async () => {
    if (busy || !input || foreign) return;
    const name = input.recover ? '' : joining.confirm();
    if (name !== null) await onJoin(name);
  };
  return <Portal><Dialog visible onDismiss={() => { if (!busy) close(); }}>
    <Dialog.Title>{t("Partecipa a un gruppo")}</Dialog.Title>
    <View style={styles.form}>
      <View>
        <TextField label={t("Link di invito")} value={url} onChangeText={onChangeUrl} disabled={busy} error={wrong || foreign} />
        {!input && <HelperText type={wrong ? 'error' : 'info'} accessibilityRole={wrong ? 'alert' : undefined}>
          {wrong ? t("Link non valido. Copialo di nuovo per intero.") : t("Incolla il link ricevuto da chi ospita il gruppo.")}</HelperText>}
        {foreign && <HelperText type="error" accessibilityRole="alert">{t("La valuta del gruppo è diversa da quella del tuo archivio.")} ({input.currency})</HelperText>}
      </View>
      {input && !input.recover && joining.field}
      {input && <ListGroup footer={<Text variant="bodySmall" style={[styles.note, { color: colors.onSurfaceVariant }]}>{t("L’accesso resta attivo su questo dispositivo finché non ti disconnetti o scade la sessione.")}</Text>}>
        <PlainRow icon={iconShapes.cloud} title={input.config.projectId} subtitle={t("Progetto Firebase di chi ospita")} />
        {input.recover ? <PlainRow icon={iconShapes.key} title={t("Stesso account Google")} subtitle={t("Usa quello già autorizzato nel gruppo.")} />
          : <PlainRow icon={iconShapes.shieldCheck} title={t("Approva chi ospita")} subtitle={t("Vedrà la tua email Google. Continua solo se conosci chi ti invita.")} />}
      </ListGroup>}
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    </View>
    <Dialog.Actions style={dialogActionsRow}>
      <CancelButton disabled={busy} onPress={close}>{t("Annulla")}</CancelButton>
      <ConfirmButton disabled={busy || !input || foreign} loading={busy} onPress={() => void ask()}>{input?.recover ? t("Continua con Google") : t("Accedi e chiedi accesso")}</ConfirmButton>
    </Dialog.Actions>
  </Dialog></Portal>;
}

const styles = StyleSheet.create({
  form: { minHeight: 0, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm, gap: spacing.lg },
  note: { paddingHorizontal: spacing.lg },
});
