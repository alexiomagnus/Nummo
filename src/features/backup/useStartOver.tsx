import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { TextField } from '../../components/TextField';
import { makeBackup } from '../../domain/backup';
import { useI18n } from '../../i18n/I18nProvider';
import type { DataStore, ReplacementBackup } from '../../services/dataStore';
import { radius, spacing } from '../../theme/tokens';
import { message } from '../expenses/useRemoteExpenses';
import { archiveCounts, confirmWord, wordTyped } from './startOver';

export type SaveBackup = (store: DataStore) => Promise<ReplacementBackup>;
type Options = { store: DataStore; save: SaveBackup; required: boolean; onBackupDownloaded?: (at: string) => void };

// What "Ripristina Nummo" and "Cambia valuta" share: the figures of the archive, the backup offered or `required`, the word typed.
export function useStartOver({ store, save, required, onBackupDownloaded }: Options) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState('');
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const [copy, setCopy] = useState<ReplacementBackup | null>(null);
  const [error, setError] = useState('');
  // Interrupted half way (Advanced): the copy already saved is the whole one, and the archive no longer matches it.
  const begun = useRef(false);

  const start = () => {
    begun.current = false;
    setTyped(''); setCopy(null); setError(''); setCounts(''); setOpen(true);
    store.exportSnapshot().then((data) => setCounts(archiveCounts(data, t)), () => { /* unreadable: no figures */ });
  };
  const backup = async () => {
    if (saving) return;
    setSaving(true); setError('');
    try { const saved = await save(store); setCopy(saved); onBackupDownloaded?.(saved.at); } catch (reason) { setError(message(reason)); } finally { setSaving(false); }
  };
  // False: not done, and the dialog says why. Otherwise the page reloads, and the dialog stays busy until it goes.
  const run = async (empty: () => Promise<void>, afterwards?: () => Promise<void>): Promise<boolean> => {
    setError('');
    try {
      if (required && !begun.current) {
        if (!copy) return false;
        if (makeBackup(await store.exportSnapshot(), new Date(copy.at)) !== copy.json) {
          setCopy(null);
          setError('L’archivio è cambiato dopo il backup. Scaricane uno nuovo.');
          return false;
        }
        begun.current = true;
      }
      await empty();
    } catch (reason) { setError(message(reason)); return false; }
    await afterwards?.();
    window.location.replace('/');
    return new Promise<boolean>(() => {});
  };
  return { open, start, close: () => { if (!saving) setOpen(false); }, counts, typed, setTyped, saving, saved: copy !== null, backup, error, run,
    ready: !saving && wordTyped(typed) && (!required || copy !== null) };
}

export function BackupThenWord({ state }: { state: ReturnType<typeof useStartOver> }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return <View style={styles.content}>
    <Button mode="contained-tonal" style={styles.pill} loading={state.saving} disabled={state.saving || state.saved} onPress={() => void state.backup()}
      icon={({ size, color }) => <SvgIcon shape={state.saved ? iconShapes.check : iconShapes.download} size={size} color={color} />}>
      {state.saved ? t("Backup scaricato") : t("Scarica backup (JSON)")}</Button>
    <TextField label={t("Scrivi {p0} per confermare", { p0: confirmWord })} value={state.typed} onChangeText={state.setTyped} autoCapitalize="words" autoCorrect={false} autoComplete="off" />
    {state.error !== '' && <Text accessibilityRole="alert" style={{ color: colors.error }}>{t(state.error)}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  content: { gap: spacing.md },
  pill: { borderRadius: radius.pill },
});
