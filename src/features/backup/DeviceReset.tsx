import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { DeleteBox, StatusRow } from '../../components/ActionList';
import { Button } from '../../components/Button';
import { DeleteDialog } from '../../components/DeleteAction';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { TextField } from '../../components/TextField';
import { useI18n } from '../../i18n/I18nProvider';
import { clearDeviceKeys } from '../../services/deviceReset';
import type { LocalStore } from '../../services/localStore';
import { disablePush, pushSupport, takeSnoozes } from '../../services/pushNotifications';
import { radius, spacing } from '../../theme/tokens';
import { message } from '../expenses/useRemoteExpenses';

// Typed to confirm in any case, the same in both languages (27 December, on request).
const confirmWord = 'Nummo';

// "Ripristina Nummo su questo dispositivo" (27 December, on request): Standard only, where the archive lives on the device alone. Advanced has
// "Esci" and the change of project instead, and nothing in the cloud is ever deleted. Offered also when the archive cannot be read: that is
// when starting again helps most.
export function DeviceReset({ store, download, onBackupDownloaded, style }: { store: LocalStore; download: (store: LocalStore) => Promise<string>; style?: StyleProp<ViewStyle>; onBackupDownloaded?: (at: string) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState('');
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const start = () => {
    setTyped(''); setSaved(false); setError(''); setCounts(''); setOpen(true);
    store.exportSnapshot().then((data) => setCounts(([["Spese", data.expenses.length], ["Spese condivise", data.shared.entries.length], ["Fondi", data.funds.length],
      ["Viaggi", data.trips.length], ["Liste", data.lists.length], ["Templates", data.templates.length]] as const)
      .filter(([, count]) => count > 0).map(([label, count]) => `${t(label)}: ${count}`).join(' · ')), () => { /* unreadable: no figures */ });
  };
  const backup = async () => {
    if (saving) return;
    setSaving(true); setError('');
    try { const at = await download(store); setSaved(true); onBackupDownloaded?.(at); } catch (reason) { setError(message(reason)); } finally { setSaving(false); }
  };
  const reset = async () => {
    setError('');
    try {
      await store.erase(() => clearDeviceKeys());
    } catch (reason) { setError(message(reason)); return false; }
    // Only once the archive is empty. Offline the push service cannot be told, but the browser drops the subscription anyway.
    if (pushSupport() === 'supported') await Promise.race([Promise.allSettled([disablePush(), takeSnoozes()]), new Promise((done) => setTimeout(done, 3000))]);
    window.location.replace('/');
    // The dialog stays, busy, until the page goes.
    return new Promise<boolean>(() => {});
  };

  return <>
    <DeleteBox label={t("Ripristina Nummo")} style={style} onDelete={start}>
      <StatusRow icon={iconShapes.rotateCcw} title={t("Ripristina Nummo su questo dispositivo")} subtitle={t("Cancella l’archivio e le impostazioni e ricomincia dalla scelta iniziale.")} />
    </DeleteBox>
    <DeleteDialog visible={open} name="Nummo" title={t("Ripristinare Nummo?")} confirmLabel={t("Ripristina")}
      description={t("Si cancellano da questo dispositivo tutto l’archivio, le impostazioni, il profilo, le chiavi AI e il blocco. Senza un backup non si recuperano.")}
      confirmDisabled={saving || typed.trim().toLowerCase() !== confirmWord.toLowerCase()}
      onDismiss={() => { if (!saving) setOpen(false); }} onConfirm={reset}>
      <View style={styles.content}>
        {counts !== '' && <Text variant="titleSmall">{counts}</Text>}
        <Button mode="contained-tonal" style={styles.pill} loading={saving} disabled={saving || saved} onPress={() => void backup()}
          icon={({ size, color }) => <SvgIcon shape={saved ? iconShapes.check : iconShapes.download} size={size} color={color} />}>
          {saved ? t("Backup scaricato") : t("Scarica backup (JSON)")}</Button>
        <TextField label={t("Scrivi {p0} per confermare", { p0: confirmWord })} value={typed} onChangeText={setTyped} autoCapitalize="words" autoCorrect={false} autoComplete="off" />
        {error !== '' && <Text accessibilityRole="alert" style={{ color: colors.error }}>{t(error)}</Text>}
      </View>
    </DeleteDialog>
  </>;
}

const styles = StyleSheet.create({
  content: { gap: spacing.md },
  pill: { borderRadius: radius.pill },
});
