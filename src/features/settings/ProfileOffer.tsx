import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { CancelButton, ConfirmButton } from '../../components/Button';
import { DialogFrame, dialogFrameStyles } from '../../components/DialogFrame';
import { useI18n } from '../../i18n/I18nProvider';
import { ProfileAvatar, accountAvatarSize, localProfileScope } from './ProfileImageCard';
import { profileOfferKey } from './profileImage';
import { saveProfileImage, useProfileImage } from './useProfileImage';

// Storage denied reads as already offered: the question would come back at every start.
const wasOffered = (uid: string) => { try { return localStorage.getItem(profileOfferKey(uid)) !== null; } catch { return true; } };

// Advanced mode: the picture chosen in Standard on this device, offered once per account that has none of its own. Each mode keeps
// its picture, so without this the one chosen seemed lost. `ready`: the first page is in place, with no question or tour over it.
export function ProfileOffer({ uid, ready }: { uid: string; ready: boolean }) {
  const { t } = useI18n();
  const standard = useProfileImage(localProfileScope);
  const own = useProfileImage(uid);
  const [offered, setOffered] = useState(() => wasOffered(uid));
  const [error, setError] = useState(false);
  const close = () => {
    try { localStorage.setItem(profileOfferKey(uid), '1'); } catch { /* asked again at the next start */ }
    setOffered(true);
  };
  const title = t("Usare la stessa immagine del profilo?");
  return (
    <DialogFrame visible={ready && !offered && standard.kind !== 'none' && own.kind === 'none'} title={title} onDismiss={close} actions={<>
      <CancelButton style={dialogFrameStyles.equal} onPress={close}>{t("Non ora")}</CancelButton>
      <ConfirmButton style={dialogFrameStyles.equal} onPress={() => { if (saveProfileImage(standard, uid)) close(); else setError(true); }}>{t("Usa questa")}</ConfirmButton>
    </>}>
      <View style={styles.picture}><ProfileAvatar image={standard} size={accountAvatarSize * 2} /></View>
      <Text variant="bodyMedium">{t("È quella che hai scelto in Standard su questo dispositivo. Puoi cambiarla quando vuoi da Impostazioni → Profilo.")}</Text>
      {error && <Text variant="bodySmall" accessibilityRole="alert">{t("Il browser non ha salvato l’immagine: lo spazio per i dati del sito è pieno o bloccato.")}</Text>}
    </DialogFrame>
  );
}

const styles = StyleSheet.create({ picture: { alignItems: 'center' } });
