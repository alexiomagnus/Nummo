import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, CancelButton, ConfirmButton, dialogActionsRow } from '../../components/Button';
import { ChoiceScreen } from '../../components/ChoiceScreen';
import { ShortcutTile } from '../../components/ShortcutTile';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Currency } from '../../domain/currency';
import { toHome } from '../../domain/exchange';
import type { Trip } from '../../domain/trip';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing } from '../../theme/tokens';
import { RateField, rateInvalid, useRateDraft } from './RateField';
import type { Money } from './tripText';

// "Viaggio" of Nuova spesa, beside AI, Template and Dividi: filled and with the name of the trip once one is chosen.
export function TripPicker({ trips, value, onChange, disabled, compact, tile = false, style }: { trips: readonly Trip[]; value: string; onChange: (id: string) => void; disabled: boolean; compact: boolean; tile?: boolean; style?: StyleProp<ViewStyle> }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const chosen = trips.find((trip) => trip.id === value);
  // A single trip is a switch, like "Dividi" with a single group (27 December, on request): its name stays, a tap takes it on and off.
  const only = trips.length === 1 ? trips[0] : undefined;
  const name = (only ?? chosen)?.name ?? t("Viaggio");
  const label = only ? (chosen ? t("Viaggio: {p0}. Togli viaggio", { p0: only.name }) : t("Aggiungi al viaggio {p0}", { p0: only.name }))
    : chosen ? t("Viaggio: {p0}. Cambia viaggio", { p0: chosen.name }) : t("Scegli un viaggio");
  const icon = only && chosen ? iconShapes.check : iconShapes.compass;
  const press = () => { if (only) onChange(chosen ? '' : only.id); else setOpen(true); };
  return <>
    {tile ? <ShortcutTile selected={chosen !== undefined} icon={iconShapes.compass} label={name} dialog={!only} disabled={disabled} accessibilityLabel={label} onPress={press} />
      : <Button mode={chosen ? 'contained' : 'contained-tonal'} disabled={disabled} compact={compact} style={style} aria-haspopup={only ? undefined : 'dialog'}
      onPress={press} accessibilityLabel={label}
      icon={({ size, color }) => <SvgIcon shape={icon} size={size} color={color} />}>{name}</Button>}
    {open && !only && <ChoiceScreen whole label={t("Viaggio")} value={chosen?.id ?? ''} selectedSuffix={t(", selezionato")} onChoose={onChange} onClose={() => setOpen(false)}
      options={[{ value: '', label: t("Nessun viaggio") }, ...trips.map((trip) => ({ value: trip.id, label: trip.name, icon: <SvgIcon shape={iconShapes.compass} size={20} color={colors.onSurfaceVariant} />, trailing: <Text variant="bodyMedium">{trip.currency}</Text> }))]} />}
  </>;
}

// Under the amount in the currency of a trip: "≈ 28,69 € · 1 £ = 1,1955 €". A tap changes the rate of this expense.
export function RateLine({ amount, currency, home, rate, money, disabled, onRate }: { amount: number | null; currency: Currency; home: Currency; rate: string; money: Money; disabled: boolean; onRate: (rate: string) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const worth = amount === null ? null : toHome(amount, rate, home);
  const text = [...(worth === null ? [] : [`≈ ${money.home(worth)}`]), money.rate(rate)].join(' · ');
  return <>
    <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} accessibilityRole="button" aria-haspopup="dialog" disabled={disabled} accessibilityLabel={t("{p0}. Cambia il cambio", { p0: text })}
      onPress={() => setOpen(true)} style={styles.line}>
      <Text variant="bodyMedium" style={[styles.number, { color: colors.onSurfaceVariant }]}>{text}</Text>
      <SvgIcon shape={iconShapes.pencil} size={16} color={colors.onSurfaceVariant} />
    </StateLayerPressable>
    {open && <RateDialog {...{ currency, home, rate, money }} onSave={onRate} onClose={() => setOpen(false)} />}
  </>;
}

function RateDialog({ currency, home, rate, money, onSave, onClose }: { currency: Currency; home: Currency; rate: string; money: Money; onSave: (rate: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const draft = useRateDraft(rate, home);
  const save = () => { if (!draft.rate) { draft.setError(rateInvalid); return; } onSave(draft.rate); onClose(); };
  return <Portal><Dialog visible variant="sheet" onDismiss={onClose}>
    <Dialog.Title>{t("Cambio")}</Dialog.Title>
    <View style={styles.dialog}>
      <RateField draft={draft} currency={currency} home={home} money={money} disabled={false} note={t("Vale solo per questa spesa. Quello del viaggio si cambia dalla sua pagina.")} />
    </View>
    <Dialog.Actions style={dialogActionsRow}>
      <CancelButton onPress={onClose}>{t("Annulla")}</CancelButton>
      <ConfirmButton disabled={draft.busy} onPress={save}>{t("Salva")}</ConfirmButton>
    </Dialog.Actions>
  </Dialog></Portal>;
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 40, maxWidth: '100%', paddingHorizontal: spacing.md },
  number: { flexShrink: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  dialog: { paddingHorizontal: spacing.xl, paddingVertical: spacing.sm },
});
