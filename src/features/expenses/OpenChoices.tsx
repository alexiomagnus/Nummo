import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Button } from '../../components/Button';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { ChoiceChips } from '../../components/ChoiceChips';
import { ChoiceScreen, type Choice } from '../../components/ChoiceScreen';
import { DatePickerDialog, dayBefore } from '../../components/DateField';
import type { Category } from '../../domain/category';
import { withChosen } from '../../domain/frequentCategories';
import { civilToday, expensePolicy } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import { layout, radius, spacing } from '../../theme/tokens';
import { FundAvatar, NoFundAvatar } from '../funds/FundAvatar';
import { noFund, type FundChoice } from '../funds/FundField';

// The choices of Nuova spesa on wide windows (1 January 2027, chosen among six drawings): date, category and fund in sight as the connected
// tiles of the app, so that a common expense opens no menu. What does not fit is one tap away, on the screen the fields open.
export const categoryTiles = 6;
const fundTiles = 4;

export function FormSection({ label, error, action, children }: { label: string; error?: string; action?: ReactNode; children: ReactNode }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return <View>
    <View style={[styles.heading, Boolean(action) && styles.headingAction]}>
      <Text variant="titleSmall" aria-hidden style={{ color: error ? colors.error : colors.onSurfaceVariant }}>{label}</Text>
      {action}
    </View>
    {children}
    {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
  </View>;
}

export function DateTiles({ value, error, disabled, onChange }: { value: string; error?: string; disabled: boolean; onChange: (date: string) => void }) {
  const { t, formatDate } = useI18n();
  const [picking, setPicking] = useState(false);
  const today = civilToday(), yesterday = dayBefore(today);
  // An empty date is today, resolved at save time.
  const date = value === today ? '' : value;
  const other = date !== '' && date !== yesterday;
  return <FormSection label={t("Data")} error={error}>
    <ChoiceChips label={t("Data della spesa")} disabled={disabled} error={Boolean(error)} value={other ? '' : date || today} onChange={(chosen) => onChange(chosen === today ? '' : chosen)}
      options={[{ value: today, label: t("Oggi") }, { value: yesterday, label: t("Ieri") }]}
      action={{ label: other ? formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' }) : t("Altra data"), name: other ? t("Data della spesa: {p0}. Cambia data", { p0: formatDate(date) }) : undefined, chosen: other, onPress: () => setPicking(true) }} />
    <DatePickerDialog visible={picking} value={value} minDate={expensePolicy.minDate} maxDate={today} onDismiss={() => setPicking(false)} onConfirm={(chosen) => { setPicking(false); onChange(chosen); }} />
  </FormSection>;
}

// The `shown` ones as tiles, and all of them on a screen of their own when they are more. One chosen there stays among the tiles until
// another is, so the others do not move at every tap.
// `allowDeselect`: pressing the chosen one takes it back.
function Tiles({ label, all, search, allowDeselect, large, small, columns, options, shown, value, error, disabled, onChange }: {
  label: string; all: string; search?: string; allowDeselect?: boolean; large?: boolean; small?: boolean; columns: number; options: readonly Choice<string>[]; shown: readonly string[]; value: string; error?: string; disabled: boolean; onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [extra, setExtra] = useState('');
  if (value && value !== extra && !shown.includes(value)) setExtra(value);
  const tiles = withChosen(shown, options.some((option) => option.value === extra) ? extra : '');
  return <FormSection label={label} error={error} action={options.length > shown.length &&
    <Button mode="text" disabled={disabled} style={styles.all} onPress={() => setOpen(true)}>{all}</Button>}>
    <ChoiceChips label={label} allowDeselect={allowDeselect} large={large} small={small} columns={columns} disabled={disabled} error={Boolean(error)} value={value} onChange={onChange}
      options={tiles.flatMap((id) => options.find((option) => option.value === id) ?? [])} />
    {open && <ChoiceScreen whole label={label} options={options} value={value} selectedSuffix={t(", selezionata")} onChoose={onChange} onClose={() => setOpen(false)} search={search} />}
  </FormSection>;
}

export function CategoryTiles({ categories, frequent, value, error, disabled, onChange }: {
  categories: readonly Category[]; frequent: readonly string[]; value: string; error?: string; disabled: boolean; onChange: (id: string) => void;
}) {
  const { t } = useI18n();
  return <Tiles allowDeselect large label={t("Categoria")} all={t("Tutte le categorie")} search={t("Cerca categoria")} columns={3} shown={frequent} value={value} error={error} disabled={disabled} onChange={onChange}
    options={categories.map(({ id, label, icon }) => ({ value: id, label, icon: icon ? <CategoryGlyph icon={icon} size={28} /> : undefined }))} />;
}

// `repay`: somebody else paid, so the fund gives the owner's share back.
export function FundTiles({ repay = false, choices, value, error, disabled, onChange }: { repay?: boolean; choices: readonly FundChoice[]; value: string; error?: string; disabled: boolean; onChange: (id: string) => void }) {
  const { t } = useI18n();
  const options = [{ value: noFund, label: t("Nessun fondo"), icon: <NoFundAvatar size={20} /> },
    ...choices.map(({ fund }) => ({ value: fund.id, label: fund.name, icon: <FundAvatar fund={fund} size={20} /> }))];
  return <Tiles small label={repay ? t("Fondo per il rimborso") : t("Fondo")} all={t("Tutti i fondi")} search={t("Cerca fondo")} columns={Math.min(options.length, fundTiles)} shown={options.slice(0, fundTiles).map((option) => option.value)} value={value} error={error} disabled={disabled} onChange={onChange} options={options} />;
}

// No active fund yet: the section stays, with the way to make one (1 January 2027, on request: it looked missing).
export function NoFundTiles({ disabled, onFunds }: { disabled: boolean; onFunds: () => void }) {
  const { t } = useI18n();
  return <FormSection label={t("Fondo")}>
    <ChoiceChips label={t("Fondo")} disabled={disabled} value={noFund} onChange={() => undefined} options={[{ value: noFund, label: t("Nessun fondo") }]}
      action={{ label: t("Nuovo fondo"), chosen: false, page: true, onPress: onFunds }} />
  </FormSection>;
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 28, marginBottom: spacing.sm },
  // "Tutte le categorie" has its 48 dp to itself, clear of the tiles above and below (1 January 2027, on request: easier to press).
  headingAction: { height: layout.minTouch },
  // Its label ends with the tiles.
  all: { marginRight: -spacing.md, borderRadius: radius.pill },
});
