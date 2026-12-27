import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { DeleteBox, StatusRow } from '../../components/ActionList';
import { DeleteDialog } from '../../components/DeleteAction';
import { iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import type { DataStore } from '../../services/dataStore';
import { clearDeviceKeys, localRoomResetKey } from '../../services/deviceReset';
import { disablePush, pushSupport, takeSnoozes } from '../../services/pushNotifications';
import { spacing } from '../../theme/tokens';
import { BackupThenWord, useStartOver, type SaveBackup } from './useStartOver';

// "Ripristina Nummo" (27 December, on request). Standard: the archive of this device, offered also when it cannot be read, which is when
// starting again helps most. Advanced: the archive in the user's Firebase project, for every device, after a backup; the project, its owner and
// the sign-in stay.
export function DeviceReset({ store, scope, disabled, save, onBackupDownloaded, style }: { store: DataStore; scope: string; disabled: boolean; save: SaveBackup; style?: StyleProp<ViewStyle>; onBackupDownloaded?: (at: string) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const cloud = store.kind === 'firestore';
  const state = useStartOver({ store, save, required: cloud, onBackupDownloaded });
  // Only once the archive is empty. Offline the push service cannot be told, but the browser drops the subscription anyway.
  const stopPush = async () => {
    if (pushSupport() === 'supported') await Promise.race([Promise.allSettled([disablePush(), takeSnoozes()]), new Promise((done) => setTimeout(done, 3000))]);
  };
  return <>
    <DeleteBox label={t("Ripristina Nummo")} style={style} disabled={disabled} onDelete={state.start}>
      <StatusRow icon={iconShapes.rotateCcw} title={t(cloud ? "Ripristina Nummo su tutti i dispositivi" : "Ripristina Nummo su questo dispositivo")}
        subtitle={t(cloud ? "Cancella l’archivio dal tuo Firebase e ricomincia da zero." : "Cancella l’archivio e le impostazioni e ricomincia dalla scelta iniziale.")} />
    </DeleteBox>
    <DeleteDialog visible={state.open} name="Nummo" title={t("Ripristinare Nummo?")} confirmLabel={t("Ripristina")}
      description={t(cloud ? "Si cancella tutto l’archivio dal tuo progetto Firebase, per tutti i dispositivi. Da questo si cancellano anche impostazioni, profilo, chiavi AI e blocco. Restano il progetto e il tuo accesso."
        : "Si cancellano da questo dispositivo tutto l’archivio, le impostazioni, il profilo, le chiavi AI e il blocco. Senza un backup non si recuperano.")}
      confirmDisabled={!state.ready} onDismiss={state.close} onConfirm={() => state.run(() => store.erase(() => {
        if (!cloud) localStorage.setItem(localRoomResetKey, String(Date.now()));
        clearDeviceKeys(scope);
      }), stopPush)}>
      <View style={styles.content}>
        {state.counts !== '' && <Text variant="titleSmall">{state.counts}</Text>}
        {cloud && <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Prima sincronizza gli altri dispositivi: uno senza connessione potrebbe rimandare dati vecchi. Il backup è obbligatorio.")}</Text>}
        <Text variant="bodyMedium">{t("I gruppi sincronizzati restano attivi con tutto lo storico. Nei tuoi conteggi personali entreranno solo le spese e i rimborsi registrati dopo il ripristino.")}</Text>
        <BackupThenWord state={state} />
      </View>
    </DeleteDialog>
  </>;
}

const styles = StyleSheet.create({ content: { gap: spacing.md } });
