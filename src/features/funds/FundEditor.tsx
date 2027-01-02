import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AmountField, TextField } from '../../components/TextField';
import { ListGroup } from '../../components/ActionList';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionPair, dialogActionsRow } from '../../components/Button';
import { Disclosure } from '../../components/Disclosure';
import { DeleteAction } from '../../components/DeleteAction';
import { KindCards } from '../../components/KindCards';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { SwitchRow } from '../../components/SwitchRow';
import type { CategoryIcon } from '../../domain/category';
import { parseAmountMinor } from '../../domain/expense';
import type { SyncedFund } from '../../domain/firestore';
import { budgetFor, currentRecharge, fundFromForm, fundNameError, fundPolicy, hasBalanceData, monthOf, nextFundColor, parseMoneyMinor, type Fund, type FundData } from '../../domain/funds';
import { civilToday } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import { paletteColor } from '../../theme/chartPalette';
import { radius, spacing } from '../../theme/tokens';
import { useReducedMotion } from '../../theme/useSizeClass';
import { IconPicker } from '../categories/IconPicker';
import { glassSurface } from '../../theme/theme';
import { FundAvatar } from './FundAvatar';

type Props = {
  record?: SyncedFund;
  funds: readonly Fund[];
  ready: boolean;
  error: string | null;
  // The fund has received recharges or has movements (`balanceSettled`): it cannot go back to spending only.
  settled?: boolean;
  onSave: (data: FundData) => Promise<boolean>;
  close: () => void;
  // Editing an existing fund: "Elimina" on the row of the actions (22 November, user's request: before, in the card). `blocked`
  // says why a fund in use cannot be deleted (the dialog then offers only "Chiudi").
  remove?: { blocked?: string; onDelete: () => Promise<boolean> };
};
type Errors = Partial<Record<'name' | 'budgetAmount' | 'initial' | 'rechargeAmount' | 'rechargeDay' | 'form', string>>;


// Create or edit a fund: name, spending only or with a balance (opening balance, monthly recharge), an optional monthly budget, colour
// and icon. Fields the form does not show (start date, per-month budget exceptions) are written back exactly as they were.
// Budget and recharge change from now on only (fundFromForm); recharges already received are never deleted.
export function FundEditor({ record, funds, ready, error, settled = false, onSave, close, remove }: Props) {
  const { t, typedAmount, formatDate } = useI18n();
  const { colors, dark } = useTheme();
  const [deleting, setDeleting] = useState(false);
  const today = civilToday();
  const recurring = record ? budgetFor({ ...record, budget_exceptions: [] }, monthOf(today)) : null;
  const [name, setName] = useState(record?.name ?? '');
  const [icon, setIcon] = useState<CategoryIcon | null>(record?.icon ?? null);
  const [styling, setStyling] = useState(false);
  const [color, setColor] = useState(record?.color ?? nextFundColor(funds));
  const [budgetOn, setBudgetOn] = useState(recurring !== null);
  const [budgetAmount, setBudgetAmount] = useState(recurring !== null ? typedAmount(recurring) : '');
  // Only a recharge that is on fills its fields: one that is off starts empty when turned on (24 December, on request). Its entry
  // keeps the last amount, or one cent when there never was one (setRecharge), and that cent showed up here.
  const last = record ? currentRecharge(record) : null;
  const recharge = last?.active ? last : null;
  const [withBalance, setWithBalance] = useState(settled || Boolean(record && hasBalanceData(record, [])));
  const [initial, setInitial] = useState(record && record.initial_minor > 0 ? typedAmount(record.initial_minor) : '');
  const [rechargeOn, setRechargeOn] = useState(recharge !== null);
  const [rechargeAmount, setRechargeAmount] = useState(recharge ? typedAmount(recharge.amount_minor) : '');
  const [rechargeDay, setRechargeDay] = useState(String(recharge?.day ?? 1));
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const blocked = busy || !ready;
  const keptExceptions = (record?.budget_exceptions ?? []).filter((c) => c.month >= monthOf(today)).length;
  // A switch turned on reveals its amount: bring it wholly into view instead of leaving it under the bottom edge.
  const reduced = useReducedMotion();
  const rechargeFields = useRevealOnEnable(rechargeOn, reduced);
  const budgetFields = useRevealOnEnable(budgetOn, reduced);

  const save = async () => {
    if (blocked) return;
    const next: Errors = {};
    const nameError = fundNameError(name, funds, record?.id);
    if (nameError) next.name = nameError;
    const budgetMinor = parseAmountMinor(budgetAmount);
    if (budgetOn && budgetMinor === null) next.budgetAmount = budgetAmount.trim() ? 'Importo non valido (es. 12,50).' : 'Inserisci l’importo del budget.';
    // Empty = no opening balance (0). A balance needs something to start from: nothing else tells it from spending only.
    const initialMinor = !withBalance || initial.trim() === '' ? 0 : parseMoneyMinor(initial, true);
    if (initialMinor === null) next.initial = 'Importo non valido (es. 12,50).';
    else if (withBalance && !settled && !rechargeOn && initialMinor === 0) next.initial = 'Scrivi il saldo o attiva la ricarica mensile.';
    const rechargeMinor = parseAmountMinor(rechargeAmount);
    const day = /^\d{1,2}$/.test(rechargeDay.trim()) ? Number(rechargeDay) : 0;
    if (withBalance && rechargeOn && rechargeMinor === null) next.rechargeAmount = rechargeAmount.trim() ? 'Importo non valido (es. 12,50).' : 'Inserisci l’importo della ricarica.';
    if (withBalance && rechargeOn && (day < 1 || day > 31)) next.rechargeDay = 'Indica un giorno da 1 a 31.';
    if (Object.keys(next).length) { setErrors(next); return; }
    // Recharge off = none from now on (a fund that never had one keeps none).
    const balance = { initial_minor: initialMinor!, recharge: withBalance && rechargeOn ? { amount_minor: rechargeMinor!, day } : null };
    const data = fundFromForm(record, { name, icon, color, budget: budgetOn ? budgetMinor : null, balance }, today);
    if (!data) { setErrors({ form: 'Troppe modifiche programmate per questo fondo: crea un nuovo fondo per continuare.' }); return; }
    setBusy(true);
    try { if (await onSave(data)) close(); } finally { setBusy(false); }
  };

  const field = (key: keyof Errors) => errors[key] ? <HelperText type="error" accessibilityRole="alert">{t(errors[key]!)}</HelperText> : null;
  return <Portal>
    <Dialog visible fastScroll={false} onDismiss={() => { if (!busy) close(); }} focusTextEntry={!record}>
      <Dialog.Title>{record ? t("Modifica fondo") : t("Nuovo fondo")}</Dialog.Title>
      <View style={[styles.area, styles.content]}>
        {/* The fund as it will look, beside its name: it follows the colour and the icon chosen below. */}
        <View style={styles.identity}>
          <FundAvatar fund={{ icon, color }} size={52} />
          <View style={styles.name}>
            <TextField label={t("Nome del fondo")} value={name} disabled={blocked}
              accessibilityLabel={t("Nome del fondo, obbligatorio")} error={Boolean(errors.name)}
              onChangeText={(value) => { setName(value); setErrors({ ...errors, name: undefined }); }} />
            {field('name')}
          </View>
        </View>
        {/* What the fund is for (2 January 2027, on request, chosen among six drawings): spending only, or money that goes down. Not saved as
            such: a fund keeps a balance when it has an opening balance, a recharge or a movement (`hasBalanceData`). */}
        <View>
          <KindCards label={t("Cosa vuoi sapere dal fondo")} second={withBalance} disabled={blocked} onChange={(value) => { setWithBalance(value); setErrors({}); }} choices={[
            { icon: iconShapes.receipt, title: t("Solo spese"), line: settled ? t("Il fondo ha già ricariche o altri movimenti.") : t("Vedi quanto spendi nel mese e in totale."), disabled: settled },
            { icon: iconShapes.wallet, title: t("Con saldo"), line: t("Parti da una somma: le spese la fanno scendere.") },
          ]} />
          <Disclosure open={withBalance} grow gentle appear={false}><View style={styles.balance}>
            <View>
              <AmountField label={record ? t("Saldo iniziale") : t("Quanto c’è adesso")} accessibilityLabel={t("Importo del saldo iniziale")} value={initial}
                disabled={blocked} error={Boolean(errors.initial)}
                onChangeText={(value) => { setInitial(value); setErrors({ ...errors, initial: undefined }); }} />
              {field('initial')}
              {record && !errors.initial && <HelperText type="info">{t("Il saldo del {p0}. Tutte le spese del fondo lo fanno scendere.", { p0: formatDate(record.start_date) })}</HelperText>}
            </View>
            <ListGroup>
              <View>
                <SwitchRow label={t("Ricarica mensile")} supporting={t("Denaro aggiunto al fondo ogni mese, ad esempio una paghetta o uno stipendio.")}
                  value={rechargeOn} disabled={blocked} onChange={(value) => { setRechargeOn(value); setErrors({ ...errors, initial: undefined }); }} />
                {rechargeOn && <View ref={rechargeFields} style={[styles.optionFields, styles.row]}>
                  <View style={styles.grow}>
                    <AmountField label={t("Importo")} accessibilityLabel={t("Importo della ricarica")} value={rechargeAmount}
                      disabled={blocked} error={Boolean(errors.rechargeAmount)}
                      onChangeText={(value) => { setRechargeAmount(value); setErrors({ ...errors, rechargeAmount: undefined }); }} />
                    {field('rechargeAmount')}
                  </View>
                  <View style={styles.day}>
                    <TextField keepLabel label={t("Giorno")} value={rechargeDay} inputMode="numeric"
                      disabled={blocked} error={Boolean(errors.rechargeDay)} accessibilityLabel={t("Giorno del mese dell'accredito, da 1 a 31")}
                      onChangeText={(value) => { setRechargeDay(value); setErrors({ ...errors, rechargeDay: undefined }); }} />
                    {field('rechargeDay')}
                  </View>
                </View>}
              </View>
            </ListGroup>
          </View></Disclosure>
        </View>
        <ListGroup>
          <View>
            <SwitchRow label={t("Budget mensile")} supporting={t("Facoltativo: un limite indicativo per il mese su spese e trasferimenti inviati, non blocca nulla.")}
              value={budgetOn} disabled={blocked} onChange={setBudgetOn} />
            {budgetOn && <View ref={budgetFields} style={styles.optionFields}>
              <AmountField label={t("Importo")} accessibilityLabel={t("Importo del budget")} value={budgetAmount}
                disabled={blocked} error={Boolean(errors.budgetAmount)}
                onChangeText={(value) => { setBudgetAmount(value); setErrors({ ...errors, budgetAmount: undefined }); }} />
              {field('budgetAmount')}
            </View>}
            {keptExceptions > 0 && <Text variant="bodySmall" style={[styles.optionFields, { color: colors.onSurfaceVariant }]}>
              {t("Eccezioni programmate per singoli mesi: {p0}. Restano attive.", { p0: keptExceptions })}</Text>}
          </View>
        </ListGroup>
        {/* The look last, closed: a new fund already has a colour of its own. */}
        <View style={[styles.look, glassSurface(colors)]}>
          <StateLayerPressable layerColor={colors.onSurface} radius={radius.group} disabled={blocked} onPress={() => setStyling(!styling)}
            accessibilityRole="button" aria-expanded={styling} accessibilityLabel={t("Colore e icona")} style={styles.lookRow}>
            <SvgIcon shape={iconShapes.palette} size={24} color={colors.onSurfaceVariant} />
            <Text variant="titleMedium" style={styles.lookTitle}>{t("Colore e icona")}</Text>
            <SvgIcon shape={styling ? iconShapes.chevronUp : iconShapes.chevronDown} size={24} color={colors.onSurfaceVariant} />
          </StateLayerPressable>
          <Disclosure open={styling} grow gentle><View style={styles.lookBody}>
            <View style={styles.swatches} role="radiogroup" aria-label={t("Colore del fondo")}>
              {Array.from({ length: fundPolicy.colorSlots }, (_, slot) => (
                <StateLayerPressable key={slot} layerColor={colors.onSurface} radius={radius.pill} disabled={blocked} onPress={() => setColor(slot)}
                  accessibilityRole="radio" aria-checked={slot === color} accessibilityLabel={t("Colore {p0}", { p0: slot + 1 })} style={styles.swatchTarget}>
                  <View style={[styles.swatch, { backgroundColor: paletteColor(slot, dark) }, slot === color && { borderColor: colors.onSurface, borderWidth: 3 }]}>
                    {slot === color && <SvgIcon shape={iconShapes.check} size={18} color={colors.surface} />}
                  </View>
                </StateLayerPressable>
              ))}
            </View>
            <IconPicker value={icon} onChange={setIcon} disabled={blocked} />
          </View></Disclosure>
        </View>
        {field('form')}
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      {/* Buttons (or Views) as direct children of Dialog.Actions (it clones each one): never a Fragment. */}
      {record && remove ? <Dialog.Actions style={dialogActionsRow}>
        <View style={styles.remove}><DeleteAction labeled="wide" disabled={busy || !ready} name={record.name} onOpenChange={setDeleting}
          title={remove.blocked ? t("Il fondo {p0} è in uso", { p0: record.name }) : t("Eliminare il fondo {p0}?", { p0: record.name })}
          description={t("Il fondo non ha spese collegate. L’operazione non può essere annullata.")} blocked={remove.blocked}
          onDelete={async () => { const removed = await remove.onDelete(); if (removed) close(); return removed; }} /></View>
        <View style={dialogActionPair}>
          <CancelButton narrowOnPhone disabled={busy || deleting} onPress={close}>{t("Annulla")}</CancelButton>
          <ConfirmButton narrowOnPhone disabled={blocked || deleting} loading={busy} onPress={() => void save()}>{t("Salva")}</ConfirmButton>
        </View>
      </Dialog.Actions> : <Dialog.Actions style={dialogActionsRow}>
        <CancelButton disabled={busy} onPress={close}>{t("Annulla")}</CancelButton>
        <ConfirmButton disabled={blocked} loading={busy} onPress={() => void save()}>{record ? t("Salva") : t("Crea")}</ConfirmButton>
      </Dialog.Actions>}
    </Dialog>
  </Portal>;
}

// Ref for the fields a switch reveals: when the switch goes from off to on (not at opening), they scroll wholly into view
// within the dialog, the nearest edge only. A callback ref, because Paper's Portal attaches the new node after the effect
// has run. Web target: a View's node is its DOM element.
function useRevealOnEnable(on: boolean, reduced: boolean) {
  const node = useRef<HTMLElement | null>(null);
  const was = useRef(on);
  const pending = useRef(false);
  const reveal = useCallback(() => {
    const element = node.current;
    if (!pending.current || !element) return;
    pending.current = false;
    // After layout, so the scroll area already includes the new fields.
    requestAnimationFrame(() => element.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }));
  }, [reduced]);
  useEffect(() => {
    if (on && !was.current) { pending.current = true; reveal(); }
    was.current = on;
  }, [on, reveal]);
  return useCallback((view: ComponentRef<typeof View> | null) => { node.current = view as unknown as HTMLElement | null; reveal(); }, [reveal]);
}

const styles = StyleSheet.create({
  // As in the other edit dialogs: natural width, so on a narrow phone the row wraps with Elimina above.
  remove: { flexGrow: 1, alignItems: 'flex-start', marginRight: 0 },
  area: { minHeight: 0, paddingHorizontal: spacing.xl },
  content: { paddingVertical: spacing.sm, gap: spacing.xl },
  identity: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  name: { flex: 1, minWidth: 0 },
  // The distance from the cards is inside, so it opens and closes with the fields.
  balance: { paddingTop: spacing.xl, gap: spacing.xl },
  look: { borderRadius: radius.group, overflow: 'hidden' },
  lookRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, padding: spacing.lg },
  lookTitle: { flex: 1, minWidth: 0, fontWeight: '600' },
  lookBody: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.lg },
  optionFields: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  swatchTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, alignItems: 'flex-start' },
  grow: { flexGrow: 1, flexBasis: 160, minWidth: 0 },
  day: { width: 128 },
});
