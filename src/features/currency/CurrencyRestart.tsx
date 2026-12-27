import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { ActionRow } from '../../components/ActionList';
import { DeleteDialog } from '../../components/DeleteAction';
import { iconShapes } from '../../components/SvgIcon';
import type { Currency } from '../../domain/currency';
import { useI18n } from '../../i18n/I18nProvider';
import type { DataStore } from '../../services/dataStore';
import { writeExpenseDraft } from '../../services/expenseDraft';
import { spacing } from '../../theme/tokens';
import { BackupThenWord, useStartOver, type SaveBackup } from '../backup/useStartOver';
import { CurrencyField } from './CurrencyChoice';

// "Cambia valuta" once the archive holds amounts (27 December, on request): never a conversion, a new start in the other currency. It waits
// for a backup saved from here and for the word typed.
export function CurrencyRestart({ store, scope, save, onBackupDownloaded }: { store: DataStore; scope: string; save: SaveBackup; onBackupDownloaded?: (at: string) => void }) {
  const { t, currency } = useI18n();
  const { colors } = useTheme();
  const cloud = store.kind === 'firestore';
  const state = useStartOver({ store, save, required: true, onBackupDownloaded });
  const [value, setValue] = useState<Currency | ''>('');
  const restart = async () => {
    if (!value) return false;
    // The amount of the draft was in the old currency.
    return state.run(async () => { await store.startOver(value); writeExpenseDraft(scope, null); });
  };
  return <>
    <ActionRow icon={iconShapes.swap} title={t("Cambia valuta")} subtitle={t("Hai cambiato nazione? Riparti da zero con un’altra valuta.")} onPress={() => { setValue(''); state.start(); }} />
    <DeleteDialog visible={state.open} name="Nummo" title={t("Ripartire da zero?")} confirmLabel={t("Riparti da zero")}
      description={t("Gli importi non si convertono. Si cancellano spese, abbonamenti, fondi, budget, viaggi, liste, template, scansioni, esercenti e spese condivise. Restano le categorie e le impostazioni.")}
      confirmDisabled={!state.ready || !value || value === currency} onDismiss={state.close} onConfirm={restart}>
      <View style={styles.content}>
        {state.counts !== '' && <Text variant="titleSmall">{state.counts}</Text>}
        {cloud && <Text variant="bodyMedium">{t("Vale per tutti i dispositivi. Prima sincronizzali: uno senza connessione potrebbe rimandare dati vecchi.")}</Text>}
        <CurrencyField value={value} disabled={state.saving} onChange={setValue} />
        <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Il backup è obbligatorio e conserva lo storico nella vecchia valuta. Importandolo torni a quella.")}</Text>
        <BackupThenWord state={state} />
      </View>
    </DeleteDialog>
  </>;
}

const styles = StyleSheet.create({ content: { gap: spacing.md } });
