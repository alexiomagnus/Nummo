import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AmountField, TextField } from '../../components/TextField';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionsRow } from '../../components/Button';
import { DateField } from '../../components/DateField';
import { SelectField } from '../../components/SelectField';
import { normalizeDescription } from '../../domain/expense';
import { fundPolicy, parseMoneyMinor, type Fund, type MovementData, type MovementKind } from '../../domain/funds';
import { civilToday } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { FundAvatar } from './FundAvatar';

type Props = {
  // Where the money can go, and the funds it can be taken from (transfers).
  funds: readonly Fund[];
  sources: readonly Fund[];
  balances: ReadonlyMap<string, number>;
  kind: MovementKind;
  to?: string;
  ready: boolean;
  error: string | null;
  onCreate: (id: string, data: MovementData) => Promise<boolean>;
  close: () => void;
};

// Money added by hand to a fund, or moved between two funds. One ID per opening of the screen: pressing again after a
// failure repeats the same request, so the server never records the movement twice.
// A screen of its own at full height with Back (no dragging to close or shrink), like the fund editor.
export function MovementDialog({ funds, sources, balances, kind: initialKind, to: initialTo, ready, error, onCreate, close }: Props) {
  const { t, formatAmount, currencyName } = useI18n();
  const { colors } = useTheme();
  const id = useRef(crypto.randomUUID()).current;
  // Two screens, one for each button (4 December, on request): "Aggiungi denaro" and "Trasferisci tra fondi", each whole with Back; the kind
  // is the button it was opened from.
  const kind = initialKind;
  const [from, setFrom] = useState(kind === 'transfer' ? sources.find((f) => f.id !== initialTo)?.id ?? '' : '');
  const [to, setTo] = useState(initialTo ?? funds.find((f) => f.id !== from)?.id ?? '');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'amount' | 'to' | 'from' | 'note', string>>>({});
  const [busy, setBusy] = useState(false);
  const blocked = busy || !ready;
  const optionsOf = (list: readonly Fund[]) => list.map((fund) => ({ value: fund.id, label: fund.name, icon: <FundAvatar fund={fund} size={24} /> }));
  const save = async () => {
    if (blocked) return;
    const next: typeof errors = {};
    const value = parseMoneyMinor(amount);
    if (value === null) next.amount = amount.trim() ? 'Importo non valido (es. 12,50).' : 'Inserisci l’importo.';
    if (!funds.some((f) => f.id === to)) next.to = 'Scegli il fondo.';
    if (kind === 'transfer' && !sources.some((f) => f.id === from)) next.from = 'Scegli il fondo di origine.';
    if (kind === 'transfer' && from === to) next.to = 'Scegli due fondi diversi.';
    const text = normalizeDescription(note);
    if (Array.from(text).length > fundPolicy.maxNoteLength) next.note = `Usa al massimo ${fundPolicy.maxNoteLength} caratteri.`;
    if (Object.keys(next).length) { setErrors(next); return; }
    setBusy(true);
    try {
      if (await onCreate(id, { kind, amount_minor: value!, date: date || civilToday(), to_fund_id: to, from_fund_id: kind === 'transfer' ? from : null, note: text })) close();
    } finally { setBusy(false); }
  };
  const fromBalance = balances.get(from) ?? 0;
  const value = parseMoneyMinor(amount);
  return <Portal>
    <Dialog visible fastScroll={false} onDismiss={() => { if (!busy) close(); }}>
      <Dialog.Title>{kind === 'income' ? t("Aggiungi denaro") : t("Trasferisci tra fondi")}</Dialog.Title>
      <View style={[styles.area, styles.content]}>
        <View>
          <AmountField label={t("Importo")} value={amount}
            disabled={blocked} error={Boolean(errors.amount)}
            accessibilityLabel={t("Importo in {p0}, obbligatorio", { p0: currencyName })} onChangeText={(next) => { setAmount(next); setErrors({ ...errors, amount: undefined }); }} />
          {errors.amount && <HelperText type="error" accessibilityRole="alert">{t(errors.amount)}</HelperText>}
        </View>
        {kind === 'transfer' && <View style={styles.field}>
          <SelectField panel whole keepLabel label={t("Dal fondo")} value={from} options={optionsOf(sources)} disabled={blocked} error={errors.from}
            onChange={(next) => { setFrom(next); setErrors({ ...errors, from: undefined, to: undefined }); }} />
          {value !== null && from && value > fromBalance && <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>
            {t("Il fondo di origine scenderà sotto zero ({p0}).", { p0: formatAmount(fromBalance - value) })}</Text>}
        </View>}
        <SelectField panel whole keepLabel={kind === 'transfer'} label={kind === 'transfer' ? t("Al fondo") : t("Fondo")} value={to} options={optionsOf(funds)} disabled={blocked} error={errors.to}
          onChange={(next) => { setTo(next); setErrors({ ...errors, to: undefined }); }} />
        <DateField value={date} disabled={blocked} name={t("Data del movimento")} onChange={setDate} />
        <View>
          <TextField label={t("Nota (facoltativa)")} accessibilityLabel={t("Nota (facoltativa)")} value={note} disabled={blocked}
            error={Boolean(errors.note)} onChangeText={(next) => { setNote(next); setErrors({ ...errors, note: undefined }); }} />
          {errors.note && <HelperText type="error" accessibilityRole="alert">{t(errors.note)}</HelperText>}
        </View>
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      <Dialog.Actions style={dialogActionsRow}>
        <CancelButton disabled={busy} onPress={close}>{t("Annulla")}</CancelButton>
        <ConfirmButton disabled={blocked} loading={busy} onPress={() => void save()}>{kind === 'transfer' ? t("Trasferisci") : t("Aggiungi")}</ConfirmButton>
      </Dialog.Actions>
    </Dialog>
  </Portal>;
}

const styles = StyleSheet.create({
  area: { minHeight: 0, paddingHorizontal: spacing.xl },
  content: { paddingVertical: spacing.sm, gap: spacing.lg },
  field: { gap: spacing.xs },
});
