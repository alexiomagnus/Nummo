import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { ActionRow } from '../../components/ActionList';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, CancelButton, ConfirmButton, dialogActionsRow } from '../../components/Button';
import { Portal } from '../../components/Portal';
import { useSnackbar } from '../../components/SnackbarHost';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { currencyDecimals, type Currency } from '../../domain/currency';
import { correctionError } from '../../domain/currencyCorrection';
import { useI18n } from '../../i18n/I18nProvider';
import { formatCurrency } from '../../i18n/translate';
import type { ArchiveSnapshot } from '../../services/dataStore';
import type { LocalStore } from '../../services/localStore';
import { radius, spacing } from '../../theme/tokens';
import { message } from '../expenses/useRemoteExpenses';
import { CurrencyField } from './CurrencyChoice';

// "Correggi la valuta" (27 December, on request): for a currency chosen by mistake, once the archive holds amounts. Standard only: there it
// is one transaction. The confirmation waits for a backup saved from here.
export function CurrencyCorrection({ store, download, onBackupDownloaded }: { store: LocalStore; download: (store: LocalStore) => Promise<string>; onBackupDownloaded?: (at: string) => void }) {
  const { t, currency, language } = useI18n();
  const { colors } = useTheme();
  const notify = useSnackbar();
  const [open, setOpen] = useState(false);
  const [archive, setArchive] = useState<ArchiveSnapshot | null>(null);
  const [value, setValue] = useState<Currency | ''>('');
  const [working, setWorking] = useState<'backup' | 'save' | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const start = () => {
    setArchive(null); setValue(''); setSaved(false); setError(''); setOpen(true);
    store.exportSnapshot().then(setArchive, (reason) => setError(message(reason)));
  };
  const close = () => { if (!working) setOpen(false); };
  const backup = async () => {
    if (working) return;
    setWorking('backup'); setError('');
    try { const at = await download(store); setSaved(true); onBackupDownloaded?.(at); } catch (reason) { setError(message(reason)); } finally { setWorking(null); }
  };
  const save = async () => {
    if (working || !value) return;
    setWorking('save'); setError('');
    try { await store.correctCurrency(currency, value); setOpen(false); notify("Valuta corretta."); }
    catch (reason) { setError(message(reason)); } finally { setWorking(null); }
  };
  const never = archive && correctionError(archive);
  const refused = archive && value && value !== currency ? correctionError(archive, value) : null;
  const next = value && value !== currency && !refused ? value : null;
  const sample = next && [currency, next].some((code) => currencyDecimals(code) === 0) ? 120000 : 1250;

  return <>
    <ActionRow icon={iconShapes.pencil} title={t("Correggi la valuta")} subtitle={t("Se l’hai scelta per sbaglio. Gli importi non vengono convertiti.")} onPress={start} />
    <Portal>
      <Dialog variant="alert" label={t("Correggi la valuta")} visible={open} dismissable={!working} onDismiss={close} style={{ maxWidth: 440 }}>
        <Dialog.Title>{t("Correggi la valuta")}</Dialog.Title>
        <Dialog.Content>
          <View style={styles.content}>
            {never ? <Text variant="bodyMedium">{t(never)}</Text> : <>
              <Text variant="bodyMedium">{t("I numeri restano uguali e cambia solo la valuta di tutto l’archivio.")}</Text>
              <CurrencyField value={value} disabled={!archive || working !== null} onChange={(choice) => { setValue(choice); setError(''); }} />
              {refused && <HelperText type="error" accessibilityRole="alert" padding="none">{t(refused)}</HelperText>}
              {next && <Text variant="titleSmall" role="status">{t("Per esempio, {p0} diventa {p1}.", { p0: formatCurrency(sample, language, currency, true), p1: formatCurrency(sample, language, next, true) })}</Text>}
              <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Prima scarica un backup: serve per tornare indietro.")}</Text>
              <Button mode="contained-tonal" style={styles.pill} loading={working === 'backup'} disabled={working !== null || saved} onPress={() => void backup()}
                icon={({ size, color }) => <SvgIcon shape={saved ? iconShapes.check : iconShapes.download} size={size} color={color} />}>
                {saved ? t("Backup scaricato") : t("Scarica backup (JSON)")}</Button>
            </>}
            {error !== '' && <HelperText type="error" accessibilityRole="alert" padding="none">{t(error)}</HelperText>}
          </View>
        </Dialog.Content>
        <Dialog.Actions style={dialogActionsRow}>
          <CancelButton disabled={working !== null} onPress={close}>{t(never ? "Chiudi" : "Annulla")}</CancelButton>
          {!never && <ConfirmButton loading={working === 'save'} disabled={!next || !saved || working !== null} onPress={() => void save()}>{t("Correggi")}</ConfirmButton>}
        </Dialog.Actions>
      </Dialog>
    </Portal>
  </>;
}

const styles = StyleSheet.create({
  content: { gap: spacing.lg },
  pill: { borderRadius: radius.pill },
});
