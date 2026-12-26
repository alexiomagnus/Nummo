import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { ActionRow, FilterRow, ListGroup, RowBody } from '../../components/ActionList';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { ChoiceScreen, type Choice } from '../../components/ChoiceScreen';
import { DatePickerDialog } from '../../components/DateField';
import { SelectField } from '../../components/SelectField';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { AmountField, TextField } from '../../components/TextField';
import { amountInputFits, parseAmountMinor } from '../../domain/expense';
import { clipToLength, expensePolicy, todayInRome } from '../../domain/policy';
import { prepareQuickWrite, type QuickContext, type QuickRow } from '../../domain/quickAi';
import { recurrences, recurrenceLabels } from '../../domain/recurrence';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing } from '../../theme/tokens';
import { FundAvatar, NoFundAvatar } from '../funds/FundAvatar';
import { noFund, type FundChoice } from '../funds/FundField';

type Detail = {
  key: string; icon: string; leading?: ReactNode; label: string; value: string; missing: boolean;
  // Without choices: the date, which has its own picker.
  choices?: readonly Choice<string>[]; current: string; choose: (value: string) => void;
};

// An entry read by the AI (26 December, on request, chosen among ten drawings): what it is and how much, then one row per detail, each
// opening its own choice. The heading opens what is written by hand: type, amount and description. `single`: the only entry of the
// chat, always with its details; among several each one opens with a tap, and holds its own "Rimuovi".
export function EntryCard({ row, ctx, choices, single, disabled, update, remove }: {
  row: QuickRow; ctx: QuickContext; choices: readonly FundChoice[]; single: boolean;
  disabled: boolean; update: (patch: Partial<QuickRow>) => void; remove: () => void;
}) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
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
    { value: 'expense', label: t("Spesa singola") }, { value: 'subscription', label: t("Abbonamento") },
    { value: 'shared', label: t("Spesa condivisa") },
  ] as const;
  const kind = types.find(x => x.value === row.kind)!.label;

  const detail = (key: string, icon: string, label: string, options: readonly Choice<string>[], current: string, choose: (value: string) => void, leading?: ReactNode): Detail => {
    const chosen = options.find(option => option.value === current);
    return { key, icon, label, leading, choices: options, current, choose, missing: !chosen, value: chosen?.label ?? t("Scegli") };
  };
  const details: Detail[] = [];
  if (row.kind === 'subscription') details.push(detail('recurrence', iconShapes.rotateCcw, t("Frequenza"), recurrences.map(value => ({ value, label: t(recurrenceLabels[value]) })), row.recurrence,
    value => update({ recurrence: value as QuickRow['recurrence'] })));
  if (row.kind === 'shared' && ctx.groups.length) {
    details.push(detail('group', iconShapes.users, t("Gruppo"), ctx.groups.map(g => ({ value: g.id, label: g.name })), row.groupId, groupId => update({ groupId, payerId: '' })));
    if (group) details.push(detail('payer', iconShapes.wallet, t("Chi ha pagato?"), [{ value: group.self_id, label: t("Tu") }, ...group.people.map(p => ({ value: p.id, label: p.name }))],
      row.payerId, payerId => update({ payerId })));
  }
  details.push({ key: 'date', icon: iconShapes.calendar, label: row.kind === 'subscription' ? t("Prima data") : t("Data"), missing: !row.date,
    value: row.date ? formatDate(row.date) : t("Scegli"), current: row.date, choose: date => update({ date: date || todayInRome() }) });
  details.push(detail('category', iconShapes.tag, t("Categoria"), ctx.categories.map(c => ({ value: c.id, label: c.label, icon: c.icon ? <CategoryGlyph icon={c.icon} size={20} /> : undefined })),
    row.categoryId, categoryId => update({ categoryId }), category?.icon ? <CategoryGlyph icon={category.icon} size={20} color={colors.primary} /> : undefined));
  // Someone else paid: no fund of ours does.
  if (!payer && choices.length) details.push(detail('fund', iconShapes.wallet, t("Fondo"), [
    { value: noFund, label: t("Nessun fondo"), icon: <NoFundAvatar size={24} /> },
    ...choices.map(({ fund: f }) => ({ value: f.id, label: f.archived ? t("{p0} (archiviato)", { p0: f.name }) : f.name, icon: <FundAvatar fund={f} size={24} /> })),
  ], row.fundId, fundId => update({ fundId }), fund ? <FundAvatar fund={fund} size={24} /> : undefined));

  const summary = single || open ? [kind] : [kind, ...details.filter(d => d.key !== 'payer').map(d => d.missing ? '' : d.value)];
  const value = amount === null ? '—' : formatAmount(amount);
  const picked = details.find(d => d.key === picking);
  return <>
    <ListGroup>
      <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" aria-expanded={open} disabled={disabled} onPress={() => setOpen(!open)}
        accessibilityLabel={t("Modifica {p0}, {p1}", { p0: name, p1: value })} style={styles.head}>
        <View style={[styles.tile, { backgroundColor: colors.primaryContainer }]}>
          {category?.icon ? <CategoryGlyph icon={category.icon} size={24} color={colors.onPrimaryContainer} /> : <SvgIcon shape={iconShapes.receipt} size={24} color={colors.onPrimaryContainer} />}
        </View>
        <View style={styles.text}>
          <Text variant="titleMedium" style={styles.name}>{name}</Text>
          <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{summary.filter(Boolean).join(' · ')}</Text>
        </View>
        <Text variant="titleLarge" style={[styles.amount, { color: amount === null ? colors.error : colors.primary }]}>{value}</Text>
        <SvgIcon shape={open ? iconShapes.chevronUp : single ? iconShapes.pencil : iconShapes.chevronDown} size={20} color={colors.onSurfaceVariant} />
      </StateLayerPressable>
      {(issue || row.foreign || (row.kind === 'shared' && group)) && <RowBody tight>
        {!!row.foreign && <Text>{t("Totale originale: {p0}. Inserisci il valore addebitato in euro.", { p0: row.foreign })}</Text>}
        {row.kind === 'shared' && group && <Text>{t("{p0} · Paga {p1} · Quote uguali per {p2}", {
          p0: group.name, p1: payer?.name ?? (row.payerId === group.self_id ? t("Tu") : '—'), p2: group.people.length + 1,
        })}</Text>}
        {row.kind === 'shared' && !ctx.groups.length ? <Text style={{ color: colors.error }}>{t("Attiva le spese condivise e crea un gruppo prima di registrarle.")}</Text>
          : issue && <Text style={{ color: colors.error }}>{t(issue)}</Text>}
      </RowBody>}
      {open && <RowBody>
        <SelectField panel whole keepLabel disabled={disabled} label={t("Tipo")} value={row.kind} options={types}
          onChange={next => update({ kind: next, repeat: next === 'subscription', recurrence: '', groupId: '', payerId: '' })} />
        <AmountField label={t("Importo")} accessibilityLabel={t("Importo in euro, obbligatorio")} value={row.amount} disabled={disabled}
          onChangeText={next => { if (amountInputFits(next)) update({ amount: next }); }} />
        <TextField label={t("Descrizione")} accessibilityLabel={t("Descrizione, obbligatoria")} value={row.description} disabled={disabled}
          onChangeText={next => update({ description: clipToLength(next, expensePolicy.maxDescriptionLength) })} />
      </RowBody>}
      {(single || open) && details.map(d => <FilterRow key={d.key} icon={d.icon} title={d.label} value={d.value} changed={false} missing={d.missing} disabled={disabled}
        leading={d.leading ?? <SvgIcon shape={d.icon} size={20} color={colors.primary} />} label={`${d.label}: ${d.value}`} onPress={() => setPicking(d.key)} />)}
      {!single && open && <ActionRow icon={iconShapes.trash} tone="error" arrow={false} title={t("Rimuovi")} label={t("Rimuovi {p0}", { p0: name })} disabled={disabled} onPress={remove} />}
    </ListGroup>
    {picked?.choices && <ChoiceScreen whole label={picked.label} options={picked.choices} value={picked.current} selectedSuffix={t(", selezionata")}
      onChoose={picked.choose} onClose={() => setPicking(null)} />}
    <DatePickerDialog visible={picking === 'date'} value={row.date} minDate={expensePolicy.minDate} maxDate={todayInRome()} onDismiss={() => setPicking(null)}
      onConfirm={date => { setPicking(null); update({ date: date || todayInRome() }); }} />
  </>;
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 76, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  tile: { width: 44, height: 44, borderRadius: radius.tile, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontWeight: '600' },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
});
