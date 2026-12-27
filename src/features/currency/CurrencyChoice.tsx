import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { HelperText, Portal, Text } from 'react-native-paper';
import { ListGroup, RowBody } from '../../components/ActionList';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionsRow } from '../../components/Button';
import { SelectField } from '../../components/SelectField';
import { iconShapes } from '../../components/SvgIcon';
import { currencies, currencyLocked, mainCurrencies, suggestedCurrency, type Currency } from '../../domain/currency';
import { useI18n } from '../../i18n/I18nProvider';
import { currencyName } from '../../i18n/translate';
import { spacing } from '../../theme/tokens';
import { message } from '../expenses/useRemoteExpenses';

// `trip`: every currency; without it, those an archive can be kept in.
export function CurrencyField({ value, disabled, error, trip = false, onChange }: { trip?: boolean; value: Currency | ''; disabled: boolean; error?: string; onChange: (currency: Currency) => void }) {
  const { t, language, locale } = useI18n();
  const options = useMemo(() => (trip ? currencies : mainCurrencies).map((code) => {
    const name = currencyName(code, language);
    return { value: code, label: `${name.charAt(0).toLocaleUpperCase(locale)}${name.slice(1)} (${code})` };
  }).sort((a, b) => a.label.localeCompare(b.label, locale)), [language, locale, trip]);
  return <SelectField panel whole label={t("Valuta")} options={options} value={value} disabled={disabled} error={error} onChange={onChange} search={t("Cerca valuta")} />;
}

// First start of an empty archive, before the tour. It has no "skip": every amount written afterwards is in the chosen currency.
// Only a save that failed can be put off (the archive then stays in euros and the question comes back at the next start).
export function CurrencyWelcome({ visible, onSave, onClose }: { visible: boolean; onSave: (currency: Currency) => Promise<void>; onClose: () => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState<Currency>(() => suggestedCurrency(navigator.languages));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try { await onSave(value); onClose(); }
    // Amounts arrived meanwhile from another device: that archive has its currency.
    catch (reason) { const text = message(reason); if (text === currencyLocked) onClose(); else setError(text); }
    finally { setBusy(false); }
  };
  return <Portal>
    <Dialog variant="alert" label={t("Che valuta usi ogni giorno?")} visible={visible} dismissable={false} onDismiss={onClose} style={{ maxWidth: 440 }}>
      <Dialog.Title>{t("Che valuta usi ogni giorno?")}</Dialog.Title>
      <Dialog.Content>
        <View style={{ gap: spacing.lg }}>
          <Text variant="bodyMedium">{t("Nummo la userà per spese, fondi e totali. Potrai cambiarla dalle Impostazioni solo finché non registri un importo.")}</Text>
          <CurrencyField value={value} disabled={busy} onChange={setValue} />
          {error && <HelperText type="error" accessibilityRole="alert" padding="none">{t(error)}</HelperText>}
        </View>
      </Dialog.Content>
      <Dialog.Actions style={dialogActionsRow}>
        {error && <CancelButton disabled={busy} onPress={onClose}>{t("Più tardi")}</CancelButton>}
        <ConfirmButton loading={busy} disabled={busy} onPress={() => void save()}>{t(error ? "Riprova" : "Continua")}</ConfirmButton>
      </Dialog.Actions>
    </Dialog>
  </Portal>;
}

// Row of Impostazioni. `locked`: the archive holds amounts; `available` false: offline, or a project with older Rules.
export function CurrencyCard({ locked, available, onSave }: { locked: boolean; available: boolean; onSave: (currency: Currency) => Promise<void> }) {
  const { t, currency } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = async (next: Currency) => {
    if (busy || next === currency) return;
    setBusy(true); setError(null);
    try { await onSave(next); } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
  };
  return <ListGroup icon={iconShapes.wallet} label={t("Valuta")}>
    <RowBody>
      <CurrencyField value={currency} disabled={locked || !available || busy} onChange={(next) => void change(next)} />
      <Text variant="bodySmall">{locked ? t("Non si può più cambiare: l’archivio contiene già importi.")
        : available ? t("Si può cambiare finché non registri un importo.") : t("Per cambiarla servono la connessione e le regole Firestore aggiornate.")}</Text>
      {error && <HelperText type="error" accessibilityRole="alert" padding="none">{t(error)}</HelperText>}
    </RowBody>
  </ListGroup>;
}
