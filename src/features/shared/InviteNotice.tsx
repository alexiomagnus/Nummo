import { useEffect, useState } from 'react';
import { Text } from 'react-native-paper';
import { AppDialog } from '../../components/AppDialog';
import { Button } from '../../components/Button';
import { Portal } from '../../components/Portal';
import { useI18n } from '../../i18n/I18nProvider';
import { invitation } from '../../services/roomInvitation';
import { inAppleBrowser } from '../../services/roomSignIn';

// iPhone and iPad open links and QR codes in the browser, never in the app on the Home Screen, which has its own data. Whoever has it
// takes the link there. Shown before a mode is chosen too.
export function InviteNotice() {
  const { t } = useI18n();
  const invited = () => inAppleBrowser() && invitation(location.href) !== null;
  const [visible, setVisible] = useState(invited);
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => {
    const receive = () => { if (invited()) { setCopied(null); setVisible(true); } };
    window.addEventListener('hashchange', receive);
    return () => window.removeEventListener('hashchange', receive);
  }, []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); } catch { setCopied(false); }
  };
  return <Portal><AppDialog variant="alert" visible={visible} onDismiss={() => setVisible(false)}>
    <AppDialog.Title>{t("Hai Nummo nella schermata Home?")}</AppDialog.Title>
    <AppDialog.Content>
      <Text>{t("Su iPhone e iPad gli inviti si aprono nel browser, che ha dati separati dall’app. Copia il link, apri Nummo dalla schermata Home e incollalo in Uscite → Condivise → Partecipa con un link.")}</Text>
      {copied !== null && <Text role="status">{copied ? t("Link copiato.") : t("Copia non riuscita. Copia l’indirizzo dalla barra del browser.")}</Text>}
    </AppDialog.Content>
    <AppDialog.Actions>
      <Button onPress={() => setVisible(false)}>{t("Continua qui")}</Button>
      <Button mode="contained" onPress={() => void copy()}>{t("Copia link")}</Button>
    </AppDialog.Actions>
  </AppDialog></Portal>;
}
