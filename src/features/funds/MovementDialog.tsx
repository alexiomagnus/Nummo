import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AmountField, TextField } from '../../components/TextField';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionPair, dialogActionsRow } from '../../components/Button';
import { DateField } from '../../components/DateField';
import { DialogFrame, dialogFrameStyles } from '../../components/DialogFrame';
import { DeleteAction } from '../../components/DeleteAction';
import { SelectField } from '../../components/SelectField';
import { normalizeDescription } from '../../domain/expense';
import { fundPolicy, parseMoneyMinor, type Fund, type Movement, type MovementData, type MovementKind } from '../../domain/funds';
import { civilToday } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { FundAvatar } from './FundAvatar';
import { movementRemoval } from './movementText';

type Props = {
  // Where the money can go, and the funds it can be taken from (transfers).
  funds: readonly Fund[];
  sources: readonly Fund[];
  balances: ReadonlyMap<string, number>;
  // The funds that keep a balance: a transfer to another one gives it a balance, said first (2 January 2027, on request).
  holding: ReadonlySet<string>;
  kind: MovementKind;
  to?: string;
  // The movement being changed: its kind stays.
  record?: Movement;
  onDelete?: () => Promise<boolean>;
  ready: boolean;
  error: string | null;
  onSave: (id: string, data: MovementData) => Promise<boolean>;
  close: () => void;
};

// Money added by hand to a fund, or moved between two funds, and the change of one already saved (1 January 2027, on request). One ID per opening of the screen: pressing again after a
// failure repeats the same request, so the server never records the movement twice.
// A screen of its own at full height with Back (no dragging to close or shrink), like the fund editor.
export function MovementDialog({ funds, sources, balances, holding, kind: initialKind, to: initialTo, record, onDelete, ready, error, onSave, close }: Props) {
  const { t, formatAmount, typedAmount, currencyName } = useI18n();
  const { colors } = useTheme();
  const [id] = useState(() => record?.id ?? crypto.randomUUID());
  // Two screens, one for each button (4 December, on request): "Aggiungi denaro" and "Trasferisci tra fondi", each whole with Back; the kind
  // is the button it was opened from.
  const kind = initialKind;
  const [from, setFrom] = useState(record ? record.from_fund_id ?? '' : kind === 'transfer' ? sources.find((f) => f.id !== initialTo)?.id ?? '' : '');
  const [to, setTo] = useState(record?.to_fund_id ?? initialTo ?? funds.find((f) => f.id !== from)?.id ?? '');
  const [amount, setAmount] = useState(record ? typedAmount(record.amount_minor) : '');
  const [date, setDate] = useState(record?.date ?? '');
  const [note, setNote] = useState(record?.note ?? '');
  const [errors, setErrors] = useState<Partial<Record<'amount' | 'to' | 'from' | 'note', string>>>({});
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [opened] = useState({ from, to, amount, date, note });
  const unsaved = record !== undefined && (from !== opened.from || to !== opened.to || amount !== opened.amount || date !== opened.date || note !== opened.note);
  const blocked = busy || deleting || !ready;
  const optionsOf = (list: readonly Fund[]) => list.map((fund) => ({ value: fund.id, label: fund.name, icon: <FundAvatar fund={fund} size={24} /> }));
  const [warning, setWarning] = useState(false);
  const save = async (confirmed = false) => {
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
    if (kind === 'transfer' && to !== record?.to_fund_id && !holding.has(to) && !confirmed) { setWarning(true); return; }
    setWarning(false);
    setBusy(true);
    try {
      if (await onSave(id, { kind, amount_minor: value!, date: date || civilToday(), to_fund_id: to, from_fund_id: kind === 'transfer' ? from : null, note: text })) close();
    } finally { setBusy(false); }
  };
  // What the source would hold without this movement: a change gives its money back first.
  const fromBalance = (balances.get(from) ?? 0) + (record ? (record.from_fund_id === from ? record.amount_minor : 0) - (record.to_fund_id === from ? record.amount_minor : 0) : 0);
  const value = parseMoneyMinor(amount);
  const target = funds.find((fund) => fund.id === to)?.name ?? '';
  const already = balances.get(to) ?? 0;
  const signed = (minor: number) => `${minor < 0 ? '−' : minor > 0 ? '+' : ''}${formatAmount(Math.abs(minor))}`;
  const line = (label: string, minor: number, result = false) => <View style={[styles.line, result && { borderTopWidth: 1, borderTopColor: colors.outlineVariant }]}>
    <Text variant="bodyLarge" style={[styles.lineLabel, result && styles.strong]}>{label}</Text>
    <Text variant="bodyLarge" style={[styles.number, result && styles.strong, result && minor < 0 && { color: colors.error }]}>{signed(minor)}</Text>
  </View>;
  return <Portal>
    <Dialog visible fastScroll={false} unsaved={unsaved && !busy && !deleting} onDismiss={() => { if (!busy && !deleting) close(); }}>
      <Dialog.Title>{record ? (kind === 'income' ? t("Modifica entrata") : t("Modifica trasferimento")) : kind === 'income' ? t("Aggiungi denaro") : t("Trasferisci tra fondi")}</Dialog.Title>
      <View style={[styles.area, styles.content]}>
        <View>
          <AmountField label={t("Importo")} value={amount}
            disabled={blocked} error={Boolean(errors.amount)}
            accessibilityLabel={t("Importo in {p0}, obbligatorio", { p0: currencyName })} onChangeText={(next) => { setAmount(next); setErrors({ ...errors, amount: undefined }); }} />
          {errors.amount && <HelperText type="error" accessibilityRole="alert">{t(errors.amount)}</HelperText>}
        </View>
        {kind === 'transfer' && <View style={styles.field}>
          <SelectField panel whole search={t("Cerca fondo")} keepLabel label={t("Dal fondo")} value={from} options={optionsOf(sources)} disabled={blocked} error={errors.from}
            onChange={(next) => { setFrom(next); setErrors({ ...errors, from: undefined, to: undefined }); }} />
          {value !== null && balances.has(from) && value > fromBalance && <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>
            {t("Il fondo di origine scenderà sotto zero ({p0}).", { p0: formatAmount(fromBalance - value) })}</Text>}
        </View>}
        <SelectField panel whole search={t("Cerca fondo")} keepLabel={kind === 'transfer'} label={kind === 'transfer' ? t("Al fondo") : t("Fondo")} value={to} options={optionsOf(funds)} disabled={blocked} error={errors.to}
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
        {record && onDelete && <View style={styles.remove}><DeleteAction labeled="wide" name={`${kind === 'income' ? t("Entrata") : t("Trasferimento")} ${formatAmount(record.amount_minor)}`} disabled={busy || !ready}
          {...movementRemoval(kind, t)} onOpenChange={setDeleting} onDelete={onDelete} /></View>}
        <View style={dialogActionPair}>
          <CancelButton narrowOnPhone={record !== undefined} disabled={busy || deleting} onPress={close}>{t("Annulla")}</CancelButton>
          <ConfirmButton narrowOnPhone={record !== undefined} disabled={blocked} loading={busy} onPress={() => void save()}>{record ? t("Salva") : kind === 'transfer' ? t("Trasferisci") : t("Aggiungi")}</ConfirmButton>
        </View>
      </Dialog.Actions>
    </Dialog>
    <DialogFrame visible={warning} title={t("{p0} avrà un saldo", { p0: target })} onDismiss={() => setWarning(false)} actions={<>
      <CancelButton style={dialogFrameStyles.equal} onPress={() => setWarning(false)}>{t("Annulla")}</CancelButton>
      <ConfirmButton style={dialogFrameStyles.equal} disabled={!ready} onPress={() => void save(true)}>{record ? t("Salva") : t("Trasferisci")}</ConfirmButton>
    </>}>
      <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{t("Finora questo fondo contava solo le spese. Con il trasferimento terrà un saldo, che comprende anche quelle già registrate.")}</Text>
      <View>
        {line(t("Già registrato"), already)}
        {line(t("Trasferimento"), value ?? 0)}
        {line(t("Saldo di {p0}", { p0: target }), already + (value ?? 0), true)}
      </View>
    </DialogFrame>
  </Portal>;
}

const styles = StyleSheet.create({
  area: { minHeight: 0, paddingHorizontal: spacing.xl },
  content: { paddingVertical: spacing.sm, gap: spacing.lg },
  field: { gap: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  lineLabel: { flex: 1, minWidth: 0 },
  strong: { fontWeight: '600' },
  number: { fontVariant: ['tabular-nums'] },
  remove: { flexGrow: 1, alignItems: 'flex-start' },
});
