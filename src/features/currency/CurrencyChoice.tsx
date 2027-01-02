import { useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { ListGroup } from '../../components/ActionList';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionsRow } from '../../components/Button';
import { ChoiceScreen } from '../../components/ChoiceScreen';
import { SelectField } from '../../components/SelectField';
import { Spinner } from '../../components/Spinner';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useSlowBusy } from '../../components/useSlowBusy';
import { currencies, currencyLocked, defaultCurrency, mainCurrencies, type Currency } from '../../domain/currency';
import { useI18n } from '../../i18n/I18nProvider';
import type { Language } from '../../i18n/translate';
import { currencyName, currencyUnit } from '../../i18n/translate';
import { layout, radius, spacing } from '../../theme/tokens';
import { message } from '../expenses/useRemoteExpenses';

// `trip`: every currency; without it, those an archive can be kept in.
function useCurrencyOptions(trip = false) {
  const { language, locale } = useI18n();
  return useMemo(() => (trip ? currencies : mainCurrencies).map((code) => ({ value: code, label: `${properName(code, language, locale)} (${code})` }))
    .sort((a, b) => a.label.localeCompare(b.label, locale)), [language, locale, trip]);
}
const properName = (code: Currency, language: Language, locale: string) => {
  const name = currencyName(code, language);
  return `${name.charAt(0).toLocaleUpperCase(locale)}${name.slice(1)}`;
};

export function CurrencyField({ value, disabled, error, trip = false, onChange }: { trip?: boolean; value: Currency | ''; disabled: boolean; error?: string; onChange: (currency: Currency) => void }) {
  const { t } = useI18n();
  const options = useCurrencyOptions(trip);
  return <SelectField panel whole label={t("Valuta")} options={options} value={value} disabled={disabled} error={error} onChange={onChange} search={t("Cerca valuta")} />;
}

// First start of an empty archive, before the tour. It has no "skip": every amount written afterwards is in the chosen currency.
// Only a save that failed can be put off (the archive then stays in euros and the question comes back at the next start).
export function CurrencyWelcome({ visible, onSave, onClose }: { visible: boolean; onSave: (currency: Currency) => Promise<void>; onClose: () => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState<Currency>(defaultCurrency);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const slow = useSlowBusy(busy && visible);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true); setError(null);
    // Saved: it stays busy while the dialog leaves, "Continua" does not light up again on its way out.
    try { await onSave(value); onClose(); }
    catch (reason) {
      const text = message(reason);
      // Amounts arrived meanwhile from another device: that archive has its currency.
      if (text === currencyLocked) { onClose(); return; }
      setError(text); setBusy(false); saving.current = false;
    }
  };
  return <Portal>
    <Dialog variant="alert" label={t("Che valuta usi ogni giorno?")} visible={visible} dismissable={false} onDismiss={onClose} style={{ maxWidth: 440 }}>
      <Dialog.Title>{t("Che valuta usi ogni giorno?")}</Dialog.Title>
      <Dialog.Content>
        <View style={{ gap: spacing.lg }}>
          <Text variant="bodyMedium">{t("Nummo la userà per spese, fondi e totali. Potrai cambiarla dalle Impostazioni solo finché non registri un importo.")}</Text>
          <CurrencyField value={value} disabled={slow} onChange={setValue} />
          {error && <HelperText type="error" accessibilityRole="alert" padding="none">{t(error)}</HelperText>}
        </View>
      </Dialog.Content>
      <Dialog.Actions style={dialogActionsRow}>
        {error && <CancelButton disabled={slow} onPress={onClose}>{t("Più tardi")}</CancelButton>}
        <ConfirmButton loading={slow} disabled={slow} onPress={() => void save()}>{t(error ? "Riprova" : "Continua")}</ConfirmButton>
      </Dialog.Actions>
    </Dialog>
  </Portal>;
}

// Row of Impostazioni (27 December, on request, chosen among six drawings): the sign in a tile, the name, and a lock in place of the arrow once
// it can no longer change. `locked`: the archive holds amounts; `available` false: offline, or a project with older Rules.
// `restart`: the row that starts again in another one.
export function CurrencyCard({ locked, available, onSave, restart }: { restart?: ReactNode; locked: boolean; available: boolean; onSave: (currency: Currency) => Promise<void> }) {
  const { t, currency, language, locale } = useI18n();
  const { colors } = useTheme();
  const options = useCurrencyOptions();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = async (next: Currency) => {
    if (busy || next === currency) return;
    setBusy(true); setError(null);
    try { await onSave(next); } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
  };
  const name = properName(currency, language, locale);
  const sign = currencyUnit(currency, language);
  const fixed = locked || !available;
  const row = <>
    <View style={[styles.sign, { backgroundColor: colors.primaryContainer }]}>
      <Text aria-hidden variant={sign.length > 2 ? 'titleMedium' : 'headlineSmall'} style={[styles.strong, { color: colors.onPrimaryContainer }]}>{sign}</Text>
    </View>
    <View style={styles.name}>
      <Text variant="titleMedium" style={styles.strong}>{name}</Text>
      <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{currency}</Text>
    </View>
    {busy ? <Spinner size={20} label={t("Valuta")} /> : locked ? <View style={[styles.lock, { backgroundColor: colors.primaryContainer }]}>
      <SvgIcon shape={iconShapes.lock} size={16} color={colors.onPrimaryContainer} />
      <Text variant="labelLarge" style={[styles.strong, { color: colors.onPrimaryContainer }]}>{t("Bloccata")}</Text>
    </View> : available && <SvgIcon shape={iconShapes.chevronRight} size={22} color={colors.onSurfaceVariant} />}
  </>;
  return <ListGroup icon={iconShapes.wallet} label={t("Valuta")} footer={<View style={styles.note}>
    <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{!available ? t("Per cambiarla servono la connessione e le regole Firestore aggiornate.")
      : locked ? t("L’archivio contiene già importi: per cambiarla si riparte da zero.") : t("Si può cambiare finché non registri un importo.")}</Text>
    {error && <HelperText type="error" accessibilityRole="alert" padding="none">{t(error)}</HelperText>}
  </View>}>
    {/* Nothing to press once fixed: plain content, not a disabled button. */}
    {fixed ? <View style={styles.row}>{row}</View>
      : <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" aria-haspopup="dialog" accessibilityLabel={`${t("Valuta")}: ${name} (${currency})`}
        disabled={busy} onPress={() => setOpen(true)} style={styles.row}>{row}</StateLayerPressable>}
    {locked && available && restart}
    {open && !fixed && <ChoiceScreen whole label={t("Valuta")} options={options} value={currency} selectedSuffix={t(", selezionata")} search={t("Cerca valuta")}
      onChoose={(next) => void change(next)} onClose={() => setOpen(false)} />}
  </ListGroup>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md + 2, paddingHorizontal: spacing.lg + 2 },
  sign: { minWidth: layout.fieldBoxHeight, height: layout.fieldBoxHeight, paddingHorizontal: spacing.xs, borderRadius: radius.tile, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, minWidth: 0, gap: 2 },
  strong: { fontWeight: '600' },
  lock: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, borderRadius: radius.pill, paddingVertical: spacing.xs + 2, paddingLeft: spacing.sm + 2, paddingRight: spacing.md },
  note: { paddingHorizontal: spacing.lg + 2 },
});
