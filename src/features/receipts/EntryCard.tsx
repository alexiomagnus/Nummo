import { useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { ActionRow, ListGroup, RowBody } from '../../components/ActionList';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { ChoiceScreen, type Choice } from '../../components/ChoiceScreen';
import { DatePickerDialog } from '../../components/DateField';
import { InSidePanel } from '../../components/sidePanel';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { parseAmountMinor } from '../../domain/expense';
import { merchantPolicy, suggestMerchants, type RankedMerchant } from '../../domain/merchant';
import { clipToLength, expensePolicy, civilToday } from '../../domain/policy';
import { prepareQuickWrite, rowAmount, tripOfRow, type QuickContext, type QuickRow } from '../../domain/quickAi';
import type { ReceiptField } from '../../domain/receipt';
import { recurrences, recurrenceLabels } from '../../domain/recurrence';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface } from '../../theme/theme';
import { radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { useSuggestions } from '../expenses/useSuggestions';
import { FundAvatar, NoFundAvatar } from '../funds/FundAvatar';
import { noFund, type FundChoice } from '../funds/FundField';
import type { Currency } from '../../domain/currency';
import type { Trip } from '../../domain/trip';
import { moneyOf } from '../trips/tripText';
import { tripRate } from '../trips/useDayRate';
import { AmountTile, TextTile } from './EntryInput';

const doubtLabels: Partial<Record<ReceiptField, string>> = { amount: 'Importo', date: 'Data', merchant: 'Esercente' };
type Detail = {
  key: string; icon: string; leading?: ReactNode; label: string; value: string; missing: boolean;
  // Without choices: the date, which has its own picker.
  choices?: readonly Choice<string>[]; current: string; choose: (value: string) => void;
  // Still to choose, and not a mistake: said without the colour of the errors.
  calm?: boolean;
  // Changed by the tap itself, without a list; `name`: what the tap does.
  press?: () => void; name?: string;
};

// The amount beside the tiles; above them on phones and in the panel of Nuova spesa, which is as narrow.
function useWideTiles(): boolean {
  const beside = useContext(InSidePanel);
  return useSizeClass() !== 'compact' && !beside;
}

// An entry read by the AI (26 December, on request, chosen among six drawings): the amount in a large tile, then a tile per detail; what is
// missing is dashed. Amount, description and merchant are written in their own tile (31 December, on request), the others open their choice. `single`: the only entry
// of the chat, with its tiles in the page; among several each one is a row that opens a screen of its own with the tiles and "Rimuovi" (27 December, on request).
// The merchant is there for every entry but the shared ones (27 December, on request). `doubts`: what the scan asks to check.
export function EntryCard({ row, ctx, choices, merchants, doubts = [], single, disabled, trips, home, update, remove }: {
  row: QuickRow; ctx: QuickContext; choices: readonly FundChoice[]; merchants: readonly RankedMerchant[]; doubts?: readonly ReceiptField[]; single: boolean;
  // Those it can belong to; `home`: the archive's currency (the amount may be in another).
  trips: readonly Trip[]; home: Currency;
  disabled: boolean; update: (patch: Partial<QuickRow>) => void; remove: () => void;
}) {
  const { t, language, formatAmount, formatDate, currencyName, currencyUnit } = useI18n();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const wide = useWideTiles();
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
  // A trip holds one-off expenses only. A single one is a switch, as in Nuova spesa; taken off and put back, the amount finds its currency again.
  const trip = trips.find(item => item.id === row.trip?.id);
  const taken = useRef(row.trip);
  const chooseTrip = (id: string) => {
    if (row.trip) taken.current = row.trip;
    const next = trips.find(item => item.id === id);
    update({ trip: next && !row.trip && taken.current?.id === id ? taken.current : tripOfRow(row, next ? { id, currency: next.currency, rate: tripRate(next, home) } : null, home) });
  };
  if (row.kind === 'expense' && (trips.length || row.trip)) {
    const only = trips.length === 1 && (!row.trip || trip) ? trips[0]! : undefined;
    details.push({ ...detail('trip', iconShapes.compass, t("Viaggio"), [{ value: '', label: t("Nessun viaggio") }, ...trips.map(item => ({ value: item.id, label: item.name,
      icon: <SvgIcon shape={iconShapes.compass} size={20} color={colors.onSurfaceVariant} />, trailing: <Text variant="bodyMedium">{item.currency}</Text> }))], trip?.id ?? '', chooseTrip),
    ...(only ? { press: () => chooseTrip(trip ? '' : only.id), name: trip ? t("Viaggio: {p0}. Togli viaggio", { p0: only.name }) : t("Aggiungi al viaggio {p0}", { p0: only.name }) } : {}) });
  }
  const merchant = row.merchant ?? '';
  const writeMerchant = (next: string) => update({ merchant: clipToLength(next, merchantPolicy.maxTypedLength) });
  const matches = useMemo(() => suggestMerchants(merchants, merchant), [merchants, merchant]);
  const suggestions = useSuggestions({ value: merchant, suggestions: matches, label: t("Esercenti già usati"), icon: iconShapes.store, disabled, onPick: writeMerchant, style: styles.suggested });

  const noGroups = row.kind === 'shared' && !ctx.groups.length;
  // The group and who paid are choices left to the user (27 December, on request).
  const choosing = row.kind === 'shared' && (!group || (!payer && row.payerId !== group.self_id));
  // The date is read in the entry itself (27 December, on request).
  const summary = [kind, ...details.filter(d => d.key !== 'payer' && d.key !== 'date' && d.key !== 'trip').map(d => d.missing ? '' : d.value)];
  const value = amount === null ? '—' : formatAmount(amount);
  // What it becomes in the archive: under the amount, and in the row of an entry among several with its trip.
  const worth = rowAmount(row, home);
  const money = row.trip && row.trip.currency !== home ? moneyOf(row.trip.currency, home, language) : null;
  const converted = [money && worth !== null && `≈ ${money.home(worth)}`, money && money.rate(row.trip!.rate)].filter(Boolean).join(' · ');
  const abroad = [row.kind === 'expense' && trip?.name, converted].filter(Boolean).join(' · ');
  const picked = details.find(d => d.key === picking);
  // A tile still to be filled says it by itself.
  const told = !row.description.trim() || details.some(d => d.missing);
  const check = doubts.map(field => t(doubtLabels[field] ?? '')).filter(Boolean).join(', ');
  const notesFor = (tiled: boolean) => (noGroups || check || (issue && !(tiled && told)) || row.foreign || (!tiled && abroad) || (row.kind === 'shared' && group)) ? <RowBody tight>
    {!tiled && !!abroad && <Text>{abroad}</Text>}
    {!!check && <Text>{t("Da controllare: {p0}", { p0: check })}</Text>}
    {!!row.foreign && <Text>{t("Totale originale: {p0}. Inserisci il valore addebitato in {p1}.", { p0: row.foreign, p1: currencyName })}</Text>}
    {row.kind === 'shared' && group && <Text>{t("{p0} · Paga {p1} · Quote uguali per {p2}", {
      p0: group.name, p1: payer?.name ?? (row.payerId === group.self_id ? t("Tu") : '—'), p2: group.people.length + 1,
    })}</Text>}
    {noGroups ? <Text style={{ color: colors.error }}>{t("Attiva le spese condivise e crea un gruppo prima di registrarle.")}</Text>
      : issue && !(tiled && told) && <Text style={{ color: choosing ? colors.onSurfaceVariant : colors.error }}>{t(issue)}</Text>}
  </RowBody> : null;
  // Optional, and not kept by a shared expense.
  const shop = row.kind !== 'shared';
  const tiles = details.length + (shop ? 2 : 1);
  const tile = (d: Detail, last: boolean) => {
    const accent = d.calm ? colors.primary : colors.error;
    return <StateLayerPressable key={d.key} layerColor={colors.onSurface} radius={radius.control} accessibilityRole="button" aria-haspopup={d.press ? undefined : 'dialog'} accessibilityLabel={d.name ?? `${d.label}: ${d.value}`}
      disabled={disabled} onPress={d.press ?? (() => setPicking(d.key))} style={[styles.tile, glassSurface(colors), d.missing && [styles.missing, { borderColor: accent }], last && tiles % 2 === 1 && styles.pair]}>
      <View style={styles.tileIcon}>{d.leading ?? <SvgIcon shape={d.icon} size={22} color={d.missing ? accent : colors.primary} />}</View>
      <View style={styles.tileText}>
        <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{d.label}</Text>
        <Text variant="titleMedium" numberOfLines={2} style={[styles.name, d.missing && { color: accent }]}>{d.value}</Text>
      </View>
    </StateLayerPressable>;
  };
  const unwritten = !row.description.trim();
  const close = () => { setOpen(false); setPicking(null); };
  const notes = notesFor(true);
  const fields = <>
    <View style={[styles.grid, wide && styles.gridWide]}>
      <AmountTile value={row.amount} format={money ? money.local : formatAmount} sign={money ? money.sign : currencyUnit} large={wide} disabled={disabled} onChange={next => update({ amount: next })}
        style={[styles.total, wide ? { gridRow: `span ${Math.ceil(tiles / 2) + (shop && suggestions.open ? 1 : 0)}` } as object : styles.pair]}
        head={<View style={styles.totalHead}>
          <StateLayerPressable layerColor={colors.onPrimaryContainer} radius={radius.pill} bleed={spacing.sm} accessibilityRole="button" aria-haspopup="dialog" disabled={disabled}
            accessibilityLabel={`${t("Tipo")}: ${kind}`} onPress={() => setPicking('kind')} style={styles.kind}>
            <Text variant="titleMedium" style={{ color: colors.onPrimaryContainer }}>{kind}</Text>
            <SvgIcon shape={iconShapes.chevronDown} size={18} color={colors.onPrimaryContainer} />
          </StateLayerPressable>
          <SvgIcon shape={iconShapes.pencil} size={20} color={colors.onPrimaryContainer} />
        </View>}>
        {!!converted && <Text variant="bodyMedium" style={[styles.converted, { color: colors.onPrimaryContainer }]}>{converted}</Text>}
      </AmountTile>
      <TextTile icon={<View style={styles.tileIcon}><SvgIcon shape={iconShapes.pencil} size={22} color={unwritten ? colors.error : colors.primary} /></View>} label={t("Descrizione")} accessibilityLabel={t("Descrizione, obbligatoria")}
        value={row.description} missing={unwritten} disabled={disabled} style={styles.tile} missingStyle={styles.missing} onChange={next => update({ description: clipToLength(next, expensePolicy.maxDescriptionLength) })} />
      {shop && <TextTile icon={<View style={styles.tileIcon}><SvgIcon shape={iconShapes.store} size={22} color={colors.primary} /></View>} label={t("Esercente")} accessibilityLabel={t("Esercente, facoltativo")}
        value={merchant} disabled={disabled} style={styles.tile} missingStyle={styles.missing} autoCapitalize="words" autoCorrect={false} onChange={next => { writeMerchant(next); suggestions.changed(); }}
        onFocus={suggestions.focus} onBlur={suggestions.blur} onKeyPress={suggestions.onKeyPress} {...{ role: 'combobox', 'aria-expanded': suggestions.open } as object} {...suggestions.aria} />}
      {/* Across the two columns, under the row of the merchant. */}
      {shop && suggestions.open && <View style={styles.pair}>{suggestions.list}</View>}
      {details.map((d, i) => tile(d, i === details.length - 1))}
    </View>
    {notes && <ListGroup>{notes}</ListGroup>}
    {picking === 'kind' && <ChoiceScreen label={t("Tipo")} options={offered} value={row.kind} selectedSuffix={t(", selezionato")} onClose={() => setPicking(null)}
      onChoose={next => { if (next !== row.kind) update({ kind: next, repeat: next === 'subscription', recurrence: '', groupId: '', payerId: '' }); }} />}
    {/* Short lists open as tall as their rows; names of the user's own can be many. */}
    {picked?.choices && <ChoiceScreen whole={['category', 'fund', 'group', 'trip'].includes(picked.key)} label={picked.label} options={picked.choices} value={picked.current} selectedSuffix={picked.key === 'trip' ? t(", selezionato") : t(", selezionata")}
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
export function EntryOutline({ fund, trip }: { fund: boolean; trip: boolean }) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const wide = useWideTiles();
  const frame = [styles.missing, styles.outline, { borderColor: colors.outlineVariant }];
  const quiet = { color: colors.onSurfaceVariant };
  const items = [[iconShapes.pencil, t("Descrizione")], [iconShapes.store, t("Esercente")], [iconShapes.calendar, t("Data")], [iconShapes.tag, t("Categoria")], ...(fund ? [[iconShapes.wallet, t("Fondo")]] : []), ...(trip ? [[iconShapes.compass, t("Viaggio")]] : [])] as [string, string][];
  return <View aria-hidden style={[styles.grid, wide && styles.gridWide]}>
    <View style={[styles.total, frame, wide ? { gridRow: `span ${Math.ceil(items.length / 2)}` } as object : styles.pair]}>
      <Text variant="titleMedium" style={quiet}>{t("Importo")}</Text>
      <Text variant={wide ? 'displaySmall' : 'headlineLarge'} style={[styles.amount, { color: colors.outlineVariant }]}>{formatAmount(0)}</Text>
    </View>
    {items.map(([icon, label], i) => <View key={label} style={[styles.tile, frame, i === items.length - 1 && items.length % 2 === 1 && styles.pair]}>
      <View style={styles.tileIcon}><SvgIcon shape={icon} size={22} color={colors.onSurfaceVariant} /></View>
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
  totalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  kind: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 32 },
  converted: { fontVariant: ['tabular-nums'], marginTop: spacing.xs },
  tile: { minHeight: 100, padding: spacing.md + 2, gap: spacing.sm, alignItems: 'flex-start' },
  tileIcon: { height: 24, justifyContent: 'center' },
  // The gap of the grid is already there.
  suggested: { marginTop: 0 },
  missing: { borderStyle: 'dashed' },
  outline: { borderWidth: 1, borderRadius: radius.control },
  blank: { width: '60%', height: 8, borderRadius: radius.pill, marginTop: spacing.sm, opacity: 0.6 },
  tileText: { alignSelf: 'stretch' },
});
