import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Fund, FundEntry } from '../../domain/funds';
import type { SharedEntry, SharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { DetailHero, DetailScreen, InfoGroup, InfoRow, PrimaryAction } from '../history/DetailScreen';
import { personName } from '../shared/sharedText';
import { FundAvatar } from './FundAvatar';

// Where the money of a shared expense or of a repayment comes from: changed here (`onEdit`), or in its synced group (`onOpenGroup`).
export type SharedCashDetail = Readonly<{ entry: SharedEntry; group: SharedGroup; onEdit?: () => void; onOpenGroup?: () => void }>;

// Detail of a transaction of a fund that is not an expense (1 January 2027, on request), on the shell of the other details: an income or a
// transfer, the money of the shared expenses, and the opening balance and the recharges, which follow from the fund. As for the expenses,
// "Modifica" opens the editor and "Elimina" is there.
export function FundEntryDetail({ entry, icon, label, title, note, amount, fund, other, shared, canWrite, onEditMovement, onEditFund, onClose }: {
  entry: FundEntry; icon: string; label: string; title: string; note: string; amount: string; fund: Fund; other?: Fund; shared?: SharedCashDetail;
  canWrite: boolean; onEditMovement: (id: string) => void; onEditFund?: () => void; onClose: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const muted = colors.onSurfaceVariant;
  const glyph = (shape: string) => <SvgIcon shape={shape} size={28} color={muted} />;
  const longDate = formatDate(entry.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const rows: ReactNode[] = [<InfoRow icon={glyph(iconShapes.calendar)} label={t("Data")} value={longDate.charAt(0).toLocaleUpperCase() + longDate.slice(1)} />];
  if (title !== label) rows.push(<InfoRow icon={glyph(icon)} label={t("Tipo")} value={label} />);
  const fundRow = (name: string, value: Fund | undefined) => <InfoRow icon={value ? <FundAvatar fund={value} size={32} /> : glyph(iconShapes.wallet)} label={name} value={value?.name ?? t("Fondo eliminato")} />;
  if (entry.kind === 'transfer-in') rows.push(fundRow(t("Dal fondo"), other), fundRow(t("Al fondo"), fund));
  else if (entry.kind === 'transfer-out') rows.push(fundRow(t("Dal fondo"), fund), fundRow(t("Al fondo"), other));
  else rows.push(fundRow(t("Fondo"), fund));
  if (note) rows.push(<InfoRow icon={glyph(iconShapes.pencil)} label={t("Nota")} value={note} />);
  if (shared) {
    const { entry: source, group } = shared;
    rows.push(<InfoRow icon={glyph(iconShapes.users)} label={t("Gruppo")} value={group.name} />);
    if (source.kind === 'settlement') rows.push(<InfoRow icon={glyph(iconShapes.users)} label={source.payer_id === group.self_id ? t("Chi riceve") : t("Chi paga")}
      value={personName(group, source.payer_id === group.self_id ? source.shares[0]!.person_id : source.payer_id, t)} />);
    else rows.push(<InfoRow icon={glyph(iconShapes.wallet)} label={t("Totale pagato da te")} value={formatAmount(source.amount_minor)} />);
  }
  const fromFund = entry.kind === 'recharge' || entry.kind === 'initial';
  const edit = entry.movementId ? () => onEditMovement(entry.movementId!) : shared?.onEdit;
  const hint = entry.kind === 'recharge' ? t("Le ricariche seguono il piano del fondo. Se lo cambi, quelle già ricevute restano.")
    : entry.kind === 'initial' ? t("Il saldo iniziale si cambia modificando il fondo.")
      : shared && !shared.onEdit ? t("Questa voce si modifica nel suo gruppo sincronizzato.")
        : entry.movementId && !canWrite ? t("Le modifiche ai fondi richiedono la connessione e dati sincronizzati.") : '';
  return <DetailScreen value={entry} cardId={(shown) => shown.key} label={() => t("Dettagli di {p0}", { p0: title })} backLabel={t("Torna alle transazioni")} onClose={onClose}>
    {() => <>
      <DetailHero largeIconTile icon={null} shape={icon} title={shared?.entry.description || title} amount={amount} />
      <InfoGroup rows={rows} />
      {!!hint && <Text variant="bodyMedium" style={[styles.hint, { color: muted }]}>{hint}</Text>}
      {edit && <PrimaryAction label={t("Modifica")} accessibilityLabel={t("Modifica {p0}", { p0: title })} icon={iconShapes.pencil} onPress={edit} />}
      {fromFund && onEditFund && <PrimaryAction label={t("Modifica fondo")} icon={iconShapes.pencil} onPress={onEditFund} />}
      {shared?.onOpenGroup && <PrimaryAction label={t("Apri il gruppo")} icon={iconShapes.users} onPress={shared.onOpenGroup} />}
    </>}
  </DetailScreen>;
}

const styles = StyleSheet.create({ hint: { textAlign: 'center' } });
