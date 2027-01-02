import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { Portal } from '../../components/Portal';
import { ScreenActionsContext } from '../../components/screenActions';
import { ScreenLayer } from '../../components/ScreenLayer';
import { SelectField } from '../../components/SelectField';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { categoryNameError, findCategoryByName, type Category } from '../../domain/category';
import { proposedCategory } from '../../domain/roomLedger';
import { ownShare, type SharedEntry, type SyncedSharedEntry, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { personTints } from '../../theme/palette';
import { radius, spacing } from '../../theme/tokens';
import { FundField, noFund, type FundChoice } from '../funds/FundField';
import { DetailHero, DetailMarks, DetailMerchant, InfoGroup, InfoRow, Mark, PrimaryAction, detailActions, outlinedActionContent, primaryActionLabel } from '../history/DetailScreen';
import { PersonCircle } from './PersonTile';
import { personName, repaymentText } from './sharedText';

// Detail of an expense or a repayment of a synced group, drawn like the other details (1 January 2027, on request: it was a list of bare
// lines): what it is and how much, the people, then the category and the fund, which stay with this person and never reach the group.
export function SyncedEntryDetail({ group, entry, line, suggestion, categories, funds, failed, onCreateCategory, onAssign, onEdit, close }: {
  group: SyncedSharedGroup; entry: SyncedSharedEntry; failed: string;
  // What this device recorded of the entry; absent when it does not count for this person.
  line?: Pick<SharedEntry, 'category_id' | 'fund_id'>;
  suggestion?: string; categories: readonly Category[]; funds: readonly FundChoice[];
  onCreateCategory: (id: string, label: string) => Promise<void>; onAssign: (fundId: string | null, categoryId: string | null) => Promise<void>;
  // Absent: an entry this person cannot change.
  onEdit?: () => void; close: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const repayment = entry.kind === 'settlement' ? repaymentText(group, entry, t) : null;
  const [fund, pick] = useState(line?.fund_id && (funds.length === 0 || funds.some((choice) => choice.fund.id === line.fund_id)) ? line.fund_id : noFund);
  const [selection, choose] = useState<string>();
  const category = selection ?? proposedCategory(categories, line?.category_id ?? null, suggestion);
  const [creationId] = useState(() => crypto.randomUUID());
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const act = async (action: () => Promise<void>) => {
    if (busy) return;
    wait(true); fail(false);
    try { await action(); } catch { fail(true); } finally { wait(false); }
  };
  const title = entry.description || t("Rimborso");
  const mine = ownShare(group, entry);
  const repay = !repayment && entry.payer_id !== group.self_id;
  const fundable = (!repay || mine > 0) && funds.length > 0;
  const choices = line !== undefined && (repayment === null || fundable);
  const missing = suggestion && !findCategoryByName(categories, suggestion) && !categoryNameError(suggestion, categories) ? suggestion : undefined;
  const muted = { color: colors.onSurfaceVariant };
  const longDate = formatDate(entry.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const person = (id: string, detail?: string, amount?: number) => {
    // The colours of the debts of the group, by position; the owner's takes the accent.
    const own = id === group.self_id, tint = personTints[Math.max(0, group.people.findIndex((p) => p.id === id)) % personTints.length]!;
    const name = personName(group, id, t);
    return <View key={id} style={styles.person}>
      <PersonCircle small person={id} name={name} background={own ? colors.primary : tint.background} label={own ? colors.onPrimary : tint.label} />
      <View style={styles.text}>
        <Text variant="bodyLarge">{name}</Text>
        {detail !== undefined && <Text variant="bodySmall" style={muted}>{detail}</Text>}
      </View>
      {amount !== undefined && <Text variant="titleMedium" style={styles.amount}>{formatAmount(amount)}</Text>}
    </View>;
  };
  // Who paid comes first, also when the expense is not split with them.
  const shares = new Map(entry.shares.map((s) => [s.person_id, s.amount_minor]));
  const people = repayment ? [person(entry.payer_id, t("Chi paga")), person(entry.shares[0]!.person_id, t("Chi riceve"))]
    : [person(entry.payer_id, entry.payer_id === group.self_id ? t("Hai pagato tu") : t("Ha pagato"), shares.get(entry.payer_id) ?? 0),
      ...entry.shares.filter((s) => s.person_id !== entry.payer_id).map((s) => person(s.person_id, undefined, s.amount_minor))];
  const heading = (text: string) => <Text variant="titleSmall" accessibilityRole="header" aria-level={2} style={[styles.heading, muted]}>{text}</Text>;
  // The main action is on the right, as "Fatto" in "Dividi" (2 January 2027, on request).
  const footer = choices || onEdit ? <ScreenActionsContext.Provider value><View style={detailActions.line}>
    {onEdit && (choices ? <View style={[styles.row, detailActions.part]}><Button mode="outlined" style={styles.half} contentStyle={outlinedActionContent} labelStyle={primaryActionLabel}
      accessibilityLabel={t("Modifica {p0}", { p0: title })} onPress={onEdit} icon={({ size, color }) => <SvgIcon shape={iconShapes.pencil} size={size} color={color} />}>{t("Modifica")}</Button></View>
      : <PrimaryAction label={t("Modifica")} accessibilityLabel={t("Modifica {p0}", { p0: title })} icon={iconShapes.pencil} onPress={onEdit} style={detailActions.part} />)}
    {choices && <PrimaryAction label={t("Salva")} icon={iconShapes.check} style={detailActions.part}
      onPress={() => void act(async () => { await onAssign(fund === noFund ? null : fund, category || null); close(); })} />}
  </View></ScreenActionsContext.Provider> : undefined;
  return <Portal><ScreenLayer label={t("Dettagli di {p0}", { p0: title })} backLabel={t("Torna al gruppo")} onBack={close} onEscape={close} footer={footer}>
    <DetailHero largeIconTile icon={categories.find((c) => c.id === category)?.icon ?? null} shape={repayment ? iconShapes.wallet : undefined} title={title} amount={formatAmount(entry.amount_minor)}>
      {entry.merchant && <DetailMerchant name={entry.merchant} label={t("Esercente")} />}
      <DetailMarks><Mark icon={iconShapes.users} background={colors.secondaryContainer} color={colors.onSecondaryContainer}
        label={repayment ? repayment.label : mine === 0 ? t("Non partecipi") : t("Tua quota: {p0}", { p0: formatAmount(mine) })} /></DetailMarks>
    </DetailHero>
    <InfoGroup rows={[<InfoRow icon={<SvgIcon shape={iconShapes.calendar} size={28} color={colors.onSurfaceVariant} />} label={t("Data")}
      value={longDate.charAt(0).toLocaleUpperCase() + longDate.slice(1)} />, ...(repayment ? people : [])]} />
    {!repayment && <View style={styles.section}>{heading(t("Quote"))}<InfoGroup rows={people} /></View>}
    {choices && <View style={styles.section}>
      {heading(t("Scelte personali su questo dispositivo"))}
      {!repayment && <SelectField panel whole search={t("Cerca categoria")} label={t("Categoria")} value={category} disabled={busy} emptyLabel={t("Nessuna")} emptyValue="" onChange={choose}
        options={[{ value: '', label: t("Senza categoria"), icon: <SvgIcon shape={iconShapes.tag} size={20} color={colors.onSurfaceVariant} /> },
          ...categories.map(({ id, label, icon }) => ({ value: id, label, icon: icon ? <CategoryGlyph icon={icon} size={20} /> : undefined }))]} />}
      {!repayment && missing && <View style={styles.suggestion}>
        <Mark icon={iconShapes.tag} label={t("Categoria suggerita: {p0}", { p0: missing })} background={colors.secondaryContainer} color={colors.onSecondaryContainer} />
        <Button disabled={busy} onPress={() => void act(async () => { await onCreateCategory(creationId, missing); choose(creationId); })}>{t("Crea categoria personale")}</Button>
      </View>}
      {fundable && <FundField repay={repay} choices={funds} value={fund} disabled={busy} onChange={pick} />}
    </View>}
    {error && <Text variant="bodyMedium" accessibilityRole="alert" style={{ color: colors.error }}>{t(failed)}</Text>}
  </ScreenLayer></Portal>;
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  heading: { paddingHorizontal: spacing.md },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  text: { flex: 1, minWidth: 0 },
  amount: { flexShrink: 0, fontVariant: ['tabular-nums'] },
  suggestion: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  row: { flexDirection: 'row' },
  half: { flexGrow: 1, borderRadius: radius.pill },
});
