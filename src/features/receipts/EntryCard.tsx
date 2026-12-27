import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { ActionRow, ListGroup, RowBody } from '../../components/ActionList';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { ChoiceScreen, type Choice } from '../../components/ChoiceScreen';
import { DatePickerDialog } from '../../components/DateField';
import { SelectField } from '../../components/SelectField';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { AmountField, TextField } from '../../components/TextField';
import { amountInputFits, parseAmountMinor } from '../../domain/expense';
import type { RankedMerchant } from '../../domain/merchant';
import { clipToLength, expensePolicy, civilToday } from '../../domain/policy';
import { prepareQuickWrite, rowAmount, type QuickContext, type QuickRow } from '../../domain/quickAi';
import type { ReceiptField } from '../../domain/receipt';
import { recurrences, recurrenceLabels } from '../../domain/recurrence';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { MerchantField } from '../expenses/MerchantField';
import { FundAvatar, NoFundAvatar } from '../funds/FundAvatar';
import { noFund, type FundChoice } from '../funds/FundField';
import type { Currency } from '../../domain/currency';
import { moneyOf } from '../trips/tripText';

// What is typed in the entry itself.
type Written = 'amount' | 'description' | 'merchant';
const doubtLabels: Partial<Record<ReceiptField, string>> = { amount: 'Importo', date: 'Data', merchant: 'Esercente' };
type Detail = {
  key: string; icon: string; leading?: ReactNode; label: string; value: string; missing: boolean;
  // Without choices: the date, which has its own picker.
  choices?: readonly Choice<string>[]; current: string; choose: (value: string) => void;
  // Still to choose, and not a mistake: said without the colour of the errors.
  calm?: boolean;
};

// An entry read by the AI (26 December, on request, chosen among six drawings): the amount in a large tile, then a tile per detail, each opening
// its own choice; what is missing is dashed. Amount and type, and the description, are written under the tiles. `single`: the only entry
// of the chat, with its tiles in the page; among several each one is a row that opens a screen of its own with the tiles and "Rimuovi" (27 December, on request).
// The merchant is there for every entry but the shared ones (27 December, on request). `doubts`: what the scan asks to check.
export function EntryCard({ row, ctx, choices, merchants, doubts = [], single, disabled, tripName, home, update, remove }: {
  row: QuickRow; ctx: QuickContext; choices: readonly FundChoice[]; merchants: readonly RankedMerchant[]; doubts?: readonly ReceiptField[]; single: boolean;
  // The trip it was read with; `home`: the archive's currency (the amount may be in another).
  tripName?: string; home: Currency;
  disabled: boolean; update: (patch: Partial<QuickRow>) => void; remove: () => void;
}) {
  const { t, language, formatAmount, formatDate, currencyName } = useI18n();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState<Written | null>(null);
  const wide = useSizeClass() !== 'compact';
  const [picking, setPicking] = useState<string | null>(null);
  const checked = prepareQuickWrite(row, ctx);
  const issue = typeof checked === 'string' ? checked : null;
  const group = ctx.groups.find(g => g.id === row.groupId);
  const payer = group?.people.find(p => p.id === row.payerId);
  const category = ctx.categories.find(c => c.id === row.categoryId);
  const fund = choices.find(c => c.fund.id === row.fundId)?.fund;
  const amount = parseAmountMinor(row.amount);
  const name = row.description || t("Senza descrizione");
  const types = [
    { value: 'expense', label: t("Spesa") }, { value: 'subscription', label: t("Abbonamento") },
    { value: 'shared', label: t("Spesa condivisa") },
  ] as const;
  // One read before the subscriptions were switched off keeps its kind.
  const offered = types.filter((type) => type.value !== 'subscription' || ctx.subscriptions !== false || row.kind === 'subscription');
  const kind = types.find(x => x.value === row.kind)!.label;

  const detail = (key: string, icon: string, label: string, options: readonly Choice<string>[], current: string, choose: (value: string) => void, leading?: ReactNode): Detail => {
    const chosen = options.find(option => option.value === current);
    return { key, icon, label, leading, choices: options, current, choose, missing: !chosen, value: chosen?.label ?? t("Scegli") };
  };
  const details: Detail[] = [];
  if (row.kind === 'subscription') details.push(detail('recurrence', iconShapes.rotateCcw, t("Frequenza"), recurrences.map(value => ({ value, label: t(recurrenceLabels[value]) })), row.recurrence,
    value => update({ recurrence: value as QuickRow['recurrence'] })));
  if (row.kind === 'shared' && ctx.groups.length) {
    details.push({ ...detail('group', iconShapes.users, t("Gruppo"), ctx.groups.map(g => ({ value: g.id, label: g.name })), row.groupId, groupId => update({ groupId, payerId: '' })), calm: true });
    if (group) details.push({ ...detail('payer', iconShapes.wallet, t("Chi ha pagato?"), [{ value: group.self_id, label: t("Tu") }, ...group.people.map(p => ({ value: p.id, label: p.name }))],
      row.payerId, payerId => update({ payerId })), calm: true });
  }
  details.push({ key: 'date', icon: iconShapes.calendar, label: row.kind === 'subscription' ? t("Prima data") : t("Data"), missing: !row.date,
    value: row.date ? formatDate(row.date) : t("Scegli"), current: row.date, choose: date => update({ date: date || civilToday() }) });
  details.push(detail('category', iconShapes.tag, t("Categoria"), ctx.categories.map(c => ({ value: c.id, label: c.label, icon: c.icon ? <CategoryGlyph icon={c.icon} size={20} /> : undefined })),
    row.categoryId, categoryId => update({ categoryId }), category?.icon ? <CategoryGlyph icon={category.icon} size={20} color={colors.primary} /> : undefined));
  // Someone else paid: no fund of ours does.
  if (!payer && choices.length) details.push(detail('fund', iconShapes.wallet, t("Fondo"), [
    { value: noFund, label: t("Nessun fondo"), icon: <NoFundAvatar size={24} /> },
    ...choices.map(({ fund: f }) => ({ value: f.id, label: f.archived ? t("{p0} (archiviato)", { p0: f.name }) : f.name, icon: <FundAvatar fund={f} size={24} /> })),
  ], row.fundId, fundId => update({ fundId }), fund ? <FundAvatar fund={fund} size={24} /> : undefined));

  const noGroups = row.kind === 'shared' && !ctx.groups.length;
  // The group and who paid are choices left to the user (27 December, on request).
  const choosing = row.kind === 'shared' && (!group || (!payer && row.payerId !== group.self_id));
  // The date is read in the entry itself (27 December, on request).
  const summary = [kind, ...details.filter(d => d.key !== 'payer' && d.key !== 'date').map(d => d.missing ? '' : d.value)];
  const value = amount === null ? '—' : formatAmount(amount);
  // What it becomes in the archive, and the trip it goes to.
  const worth = rowAmount(row, home);
  const money = row.trip && row.trip.currency !== home ? moneyOf(row.trip.currency, home, language) : null;
  const converted = [row.kind === 'expense' && row.trip && tripName, money && worth !== null && `≈ ${money.home(worth)}`, money && money.rate(row.trip!.rate)].filter(Boolean).join(' · ');
  const picked = details.find(d => d.key === picking);
  // A tile still to be filled says it by itself.
  const told = !row.description.trim() || details.some(d => d.missing);
  const check = doubts.map(field => t(doubtLabels[field] ?? '')).filter(Boolean).join(', ');
  const notesFor = (tiled: boolean) => (noGroups || check || (issue && !(tiled && told)) || row.foreign || converted || (row.kind === 'shared' && group)) ? <RowBody tight>
    {!!converted && <Text>{converted}</Text>}
    {!!check && <Text>{t("Da controllare: {p0}", { p0: check })}</Text>}
    {!!row.foreign && <Text>{t("Totale originale: {p0}. Inserisci il valore addebitato in {p1}.", { p0: row.foreign, p1: currencyName })}</Text>}
    {row.kind === 'shared' && group && <Text>{t("{p0} · Paga {p1} · Quote uguali per {p2}", {
      p0: group.name, p1: payer?.name ?? (row.payerId === group.self_id ? t("Tu") : '—'), p2: group.people.length + 1,
    })}</Text>}
    {noGroups ? <Text style={{ color: colors.error }}>{t("Attiva le spese condivise e crea un gruppo prima di registrarle.")}</Text>
      : issue && !(tiled && told) && <Text style={{ color: choosing ? colors.onSurfaceVariant : colors.error }}>{t(issue)}</Text>}
  </RowBody> : null;
  const toggle = (part: Written) => setWriting(writing === part ? null : part);
  // Optional, and not kept by a shared expense.
  const shop = row.kind !== 'shared';
  const tiles = details.length + (shop ? 2 : 1);
  const tile = (key: string, leading: ReactNode, label: string, text: string, missing: boolean, last: boolean, onPress: () => void, expanded?: boolean, accent = colors.error) =>
    <StateLayerPressable key={key} layerColor={colors.onSurface} radius={radius.control} accessibilityRole="button" aria-expanded={expanded} accessibilityLabel={`${label}: ${text}`}
      disabled={disabled} onPress={onPress} style={[styles.tile, glassSurface(colors), missing && [styles.missing, { borderColor: accent }], last && tiles % 2 === 1 && styles.pair]}>
      {leading}
      <View style={styles.tileText}>
        <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{label}</Text>
        <Text variant="titleMedium" numberOfLines={2} style={[styles.name, missing && { color: accent }]}>{text}</Text>
      </View>
    </StateLayerPressable>;
  const unwritten = !row.description.trim();
  const close = () => { setOpen(false); setWriting(null); };
  const notes = notesFor(true);
  const fields = <>
    <View style={[styles.grid, wide && styles.gridWide]}>
      <StateLayerPressable layerColor={colors.onPrimaryContainer} radius={radius.control} accessibilityRole="button" aria-expanded={writing === 'amount'} disabled={disabled}
        accessibilityLabel={t("Modifica {p0}, {p1}", { p0: kind, p1: value })} onPress={() => toggle('amount')}
        style={[styles.total, { backgroundColor: colors.primaryContainer }, wide ? { gridRow: `span ${Math.ceil(tiles / 2)}` } as object : styles.pair]}>
        <View style={styles.totalHead}>
          <Text variant="titleMedium" style={[styles.text, { color: colors.onPrimaryContainer }]}>{kind}</Text>
          <SvgIcon shape={iconShapes.pencil} size={20} color={colors.onPrimaryContainer} />
        </View>
        <Text variant={wide ? 'displaySmall' : 'headlineLarge'} style={[styles.amount, { color: colors.onPrimaryContainer }]}>{value}</Text>
      </StateLayerPressable>
      {tile('description', <SvgIcon shape={iconShapes.pencil} size={22} color={unwritten ? colors.error : colors.primary} />, t("Descrizione"), unwritten ? t("Aggiungi") : row.description,
        unwritten, false, () => toggle('description'), writing === 'description')}
      {shop && tile('merchant', <SvgIcon shape={iconShapes.store} size={22} color={colors.primary} />, t("Esercente"), row.merchant || t("Aggiungi"), false, false, () => toggle('merchant'), writing === 'merchant')}
      {details.map((d, i) => tile(d.key, d.leading ?? <SvgIcon shape={d.icon} size={22} color={d.missing && !d.calm ? colors.error : colors.primary} />, d.label, d.value, d.missing,
        i === details.length - 1, () => setPicking(d.key), undefined, d.calm ? colors.primary : undefined))}
    </View>
    {/* What is written by hand opens under the tiles, one thing at a time. */}
    {writing === 'amount' && <View style={styles.fields}>
      <AmountField autoFocus label={t("Importo")} accessibilityLabel={t("Importo in {p0}, obbligatorio", { p0: currencyName })} value={row.amount} disabled={disabled} onSubmitEditing={() => setWriting(null)}
        onChangeText={next => { if (amountInputFits(next)) update({ amount: next }); }} />
      <SelectField panel keepLabel disabled={disabled} label={t("Tipo")} value={row.kind} options={offered}
        onChange={next => update({ kind: next, repeat: next === 'subscription', recurrence: '', groupId: '', payerId: '' })} />
    </View>}
    {writing === 'description' && <TextField autoFocus label={t("Descrizione")} accessibilityLabel={t("Descrizione, obbligatoria")} value={row.description} disabled={disabled}
      onSubmitEditing={() => setWriting(null)} onChangeText={next => update({ description: clipToLength(next, expensePolicy.maxDescriptionLength) })} />}
    {shop && writing === 'merchant' && <MerchantField value={row.merchant ?? ''} merchants={merchants} disabled={disabled} onChange={merchant => update({ merchant })} />}
    {notes && <ListGroup>{notes}</ListGroup>}
    {/* Short lists open as tall as their rows; names of the user's own can be many. */}
    {picked?.choices && <ChoiceScreen whole={picked.key === 'category' || picked.key === 'fund' || picked.key === 'group'} label={picked.label} options={picked.choices} value={picked.current} selectedSuffix={t(", selezionata")}
      onChoose={picked.choose} onClose={() => setPicking(null)} />}
    <DatePickerDialog visible={picking === 'date'} value={row.date} minDate={expensePolicy.minDate} maxDate={civilToday()} onDismiss={() => setPicking(null)}
      onConfirm={date => { setPicking(null); update({ date: date || civilToday() }); }} />
  </>;
  if (single) return <View style={styles.entry}>{fields}</View>;
  return <>
    <ListGroup>
      <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" aria-haspopup="dialog" disabled={disabled} onPress={() => setOpen(true)}
        accessibilityLabel={t("Modifica {p0}, {p1}", { p0: name, p1: value })} style={styles.head}>
        <View style={[styles.glyph, { backgroundColor: colors.primaryContainer }]}>
          {category?.icon ? <CategoryGlyph icon={category.icon} size={24} color={colors.onPrimaryContainer} /> : <SvgIcon shape={iconShapes.receipt} size={24} color={colors.onPrimaryContainer} />}
        </View>
        <View style={styles.text}>
          <Text variant="titleMedium" style={styles.name}>{name}</Text>
          <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{summary.filter(Boolean).join(' · ')}</Text>
        </View>
        <Text variant="titleLarge" style={[styles.amount, { color: amount === null ? colors.error : colors.primary }]}>{value}</Text>
        <SvgIcon shape={iconShapes.chevronRight} size={20} color={colors.onSurfaceVariant} />
      </StateLayerPressable>
      {notesFor(false)}
    </ListGroup>
    {/* What is changed is kept at once: Back returns to the entries. */}
    {open && <Portal><Dialog visible fastScroll={false} onDismiss={close}>
      <Dialog.Title>{name}</Dialog.Title>
      <Dialog.Content style={styles.screen}>
        {fields}
        <ListGroup>
          <ActionRow icon={iconShapes.trash} tone="error" arrow={false} title={t("Rimuovi")} label={t("Rimuovi {p0}", { p0: name })} disabled={disabled} onPress={remove} />
        </ListGroup>
      </Dialog.Content>
    </Dialog></Portal>}
  </>;
}

// The tiles before there is an entry: what a text turns into.
export function EntryOutline({ fund }: { fund: boolean }) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const wide = useSizeClass() !== 'compact';
  const frame = [styles.missing, styles.outline, { borderColor: colors.outlineVariant }];
  const quiet = { color: colors.onSurfaceVariant };
  const items = [[iconShapes.pencil, t("Descrizione")], [iconShapes.store, t("Esercente")], [iconShapes.calendar, t("Data")], [iconShapes.tag, t("Categoria")], ...(fund ? [[iconShapes.wallet, t("Fondo")]] : [])] as [string, string][];
  return <View aria-hidden style={[styles.grid, wide && styles.gridWide]}>
    <View style={[styles.total, frame, wide ? { gridRow: `span ${Math.ceil(items.length / 2)}` } as object : styles.pair]}>
      <Text variant="titleMedium" style={quiet}>{t("Importo")}</Text>
      <Text variant={wide ? 'displaySmall' : 'headlineLarge'} style={[styles.amount, { color: colors.outlineVariant }]}>{formatAmount(0)}</Text>
    </View>
    {items.map(([icon, label], i) => <View key={label} style={[styles.tile, frame, i === items.length - 1 && items.length % 2 === 1 && styles.pair]}>
      <SvgIcon shape={icon} size={22} color={colors.onSurfaceVariant} />
      <View style={styles.tileText}>
        <Text variant="bodyMedium" style={quiet}>{label}</Text>
        <View style={[styles.blank, { backgroundColor: colors.outlineVariant }]} />
      </View>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  entry: { gap: spacing.sm },
  // As wide as the page of the entries (QuickEntry).
  screen: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 76, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  glyph: { width: 44, height: 44, borderRadius: radius.tile, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontWeight: '600' },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  // Phones: the amount across, then two tiles a row. From medium: the amount on the left, as tall as the tiles beside it.
  grid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: spacing.sm } as object,
  gridWide: { gridTemplateColumns: 'minmax(0, 1.5fr) repeat(2, minmax(0, 1fr))' } as object,
  pair: { gridColumn: 'span 2' } as object,
  total: { padding: spacing.lg, gap: spacing.sm, justifyContent: 'space-between' },
  totalHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tile: { minHeight: 100, padding: spacing.md + 2, gap: spacing.sm, alignItems: 'flex-start', justifyContent: 'space-between' },
  missing: { borderStyle: 'dashed' },
  outline: { borderWidth: 1, borderRadius: radius.control },
  blank: { width: '60%', height: 8, borderRadius: radius.pill, marginTop: spacing.sm, opacity: 0.6 },
  tileText: { alignSelf: 'stretch' },
  fields: { gap: spacing.sm },
});
