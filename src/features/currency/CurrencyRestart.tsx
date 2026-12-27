import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { ActionRow } from '../../components/ActionList';
import { Button } from '../../components/Button';
import { DeleteDialog } from '../../components/DeleteAction';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { TextField } from '../../components/TextField';
import type { Currency } from '../../domain/currency';
import { useI18n } from '../../i18n/I18nProvider';
import { writeExpenseDraft } from '../../services/expenseDraft';
import type { LocalStore } from '../../services/localStore';
import { radius, spacing } from '../../theme/tokens';
import { archiveCounts, confirmWord, wordTyped } from '../backup/startOver';
import { message } from '../expenses/useRemoteExpenses';
import { CurrencyField } from './CurrencyChoice';

// "Cambia valuta" once the archive holds amounts (27 December, on request): never a conversion, a new start in the other currency. Standard
// only: there it is one transaction. It waits for a backup saved from here and for the word typed.
export function CurrencyRestart({ store, download, onBackupDownloaded }: { store: LocalStore; download: (store: LocalStore) => Promise<string>; onBackupDownloaded?: (at: string) => void }) {
  const { t, currency } = useI18n();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState('');
  const [value, setValue] = useState<Currency | ''>('');
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  // Changed meanwhile, here or in another tab: that backup is no longer the whole archive.
  useEffect(() => open ? store.onChange(() => setSaved(false)) : undefined, [open, store]);

  const start = () => {
    setValue(''); setTyped(''); setSaved(false); setError(''); setCounts(''); setOpen(true);
    store.exportSnapshot().then((data) => setCounts(archiveCounts(data, t)), (reason) => setError(message(reason)));
  };
  const backup = async () => {
    if (saving) return;
    setSaving(true); setError('');
    try { const at = await download(store); setSaved(true); onBackupDownloaded?.(at); } catch (reason) { setError(message(reason)); } finally { setSaving(false); }
  };
  const restart = async () => {
    if (!value) return false;
    setError('');
    try { await store.startOver(value); } catch (reason) { setError(message(reason)); return false; }
    // Its amount was in the old currency.
    writeExpenseDraft('local', null);
    window.location.replace('/');
    // The dialog stays, busy, until the page goes.
    return new Promise<boolean>(() => {});
  };

  return <>
    <ActionRow icon={iconShapes.swap} title={t("Cambia valuta")} subtitle={t("Hai cambiato nazione? Riparti da zero con un’altra valuta.")} onPress={start} />
    <DeleteDialog visible={open} name="Nummo" title={t("Ripartire da zero?")} confirmLabel={t("Riparti da zero")}
      description={t("Gli importi non si convertono. Si cancellano spese, abbonamenti, fondi, budget, viaggi, liste, template, scansioni, esercenti e spese condivise. Restano le categorie e le impostazioni.")}
      confirmDisabled={saving || !saved || !value || value === currency || !wordTyped(typed)}
      onDismiss={() => { if (!saving) setOpen(false); }} onConfirm={restart}>
      <View style={styles.content}>
        {counts !== '' && <Text variant="titleSmall">{counts}</Text>}
        <CurrencyField value={value} disabled={saving} onChange={setValue} />
        <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Il backup è obbligatorio e conserva lo storico nella vecchia valuta. Importandolo torni a quella.")}</Text>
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
