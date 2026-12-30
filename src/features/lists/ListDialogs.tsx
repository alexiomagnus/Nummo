import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { HelperText, Text } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { TextField } from '../../components/TextField';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, DangerButton, dialogActionsRow } from '../../components/Button';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { SelectField } from '../../components/SelectField';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import { clipToLength, listPolicy } from '../../domain/policy';
import type { SyncedList, SyncedListItem } from '../../domain/firestore';
import { duplicateItemNameError, itemNameError, listNameError, type ListTotalMode, type UncheckedMode } from '../../domain/shoppingList';
import { existingCategory } from '../categories/preferredCategories';
import { useFundsShown } from '../funds/fundsShown';
import { FundField, noFund, type FundChoice } from '../funds/FundField';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';

export function ListTotalModePicker({ value, onChange, disabled }: { value: ListTotalMode; onChange: (mode: ListTotalMode) => void; disabled?: boolean }) {
  const { t } = useI18n();
  return <SegmentedButtons disabled={disabled} label={t("Tipo di lista")} value={value} onChange={onChange} options={[
    { value: 'simple', label: t("Lista rapida") },
    { value: 'automatic', label: t("Lista dettagliata") },
  ]} />;
}

// New list or rename: name, default category and fund for checkout.
export function ListEditor({ record, copying = false, categories, defaultCategoryId = '', fundChoices, defaultFundId, defaultUnchecked, defaultTotalMode, onSave, close }: {
  record?: SyncedList; copying?: boolean; categories: readonly Category[]; defaultCategoryId?: string;
  fundChoices: readonly FundChoice[]; defaultFundId: string; defaultUnchecked: UncheckedMode; defaultTotalMode: ListTotalMode;
  onSave: (name: string, categoryId: string, fundId: string | null, unchecked: UncheckedMode, totalMode: ListTotalMode) => boolean; close: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(record?.name ?? '');
  const [chosen, setCategoryId] = useState<string | undefined>(record ? record.category_id ?? '' : undefined);
  const categoryId = existingCategory(chosen ?? defaultCategoryId, categories);
  const funds = fundChoices.filter(({ fund }) => !fund.archived || fund.id === record?.fund_id);
  const [chosenFund, setFundId] = useState<string | undefined>(record?.fund_id === null ? noFund : record?.fund_id);
  const requestedFund = chosenFund ?? defaultFundId;
  const fundsShown = useFundsShown();
  const fundId = funds.some(({ fund }) => fund.id === requestedFund) ? requestedFund : noFund;
  // A list saved before the choice starts from the preferred mode (Settings → Lists).
  const [totalMode, setTotalMode] = useState<ListTotalMode>(record ? record.total_mode ?? 'simple' : defaultTotalMode);
  const [unchecked, setUnchecked] = useState<UncheckedMode>(record?.unchecked ?? defaultUnchecked);
  const [showCategoryError, setShowCategoryError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const problem = listNameError(name);
    setError(problem);
    setShowCategoryError(!categoryId);
    if (!problem && categoryId && onSave(name, categoryId, fundId === noFund ? null : fundId, unchecked, totalMode)) close();
  };
  const options = categories.map((category) => ({
    value: category.id, label: category.label, icon: category.icon ? <CategoryGlyph icon={category.icon} size={20} /> : undefined,
  }));
  return <Portal><Dialog visible fastScroll={false} onDismiss={close} focusTextEntry={record ? false : 'touch'}>
    <Dialog.Title>{record && !copying ? t("Modifica lista") : t("Nuova lista")}</Dialog.Title>
    <Dialog.Content style={styles.content}>
      <View>
        <TextField label={t("Nome della lista")} value={name} error={Boolean(error)}
          onChangeText={(value) => { setName(clipToLength(value, listPolicy.maxNameLength)); setError(null); }} onSubmitEditing={save} accessibilityLabel={t("Nome della lista, obbligatorio")} />
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      <SelectField panel whole label={t("Categoria")} options={options} value={categoryId} error={showCategoryError ? "Scegli una categoria per la lista." : undefined}
        onChange={(value) => { setCategoryId(value); setShowCategoryError(false); }} />
      {fundsShown && funds.length > 0 && <FundField choices={funds} value={fundId} onChange={setFundId} />}
      <View style={styles.unchecked}>
        <Text variant="labelLarge">{t("Tipo di lista")}</Text>
        <ListTotalModePicker value={totalMode} onChange={setTotalMode} />
      </View>
      {/* What "Registra spesa" does with the products left unticked. */}
      <View style={styles.unchecked}>
        <Text variant="labelLarge">{t("Prodotti non acquistati")}</Text>
        <SegmentedButtons label={t("Cosa fare dei prodotti non acquistati")} value={unchecked} onChange={setUnchecked} options={[
          { value: 'include', label: t("Nella spesa"), accessibilityLabel: t("Includi i non acquistati nella spesa") },
          { value: 'move', label: t("In una nuova lista"), accessibilityLabel: t("Sposta i non acquistati in una nuova lista") }]} />
      </View>
    </Dialog.Content>
    <Dialog.Actions style={dialogActionsRow}>
      <CancelButton onPress={close}>{t("Annulla")}</CancelButton>
      <ConfirmButton onPress={save}>{record && !copying ? t("Salva") : t("Crea")}</ConfirmButton>
    </Dialog.Actions>
  </Dialog></Portal>;
}

// Rename or delete one product, from its name in the row (30 December, on request: no pencil and trash in every row). Deletes at once,
// without a confirmation, as before. Ticking and the price stay in the row.
export function ItemEditor({ item, items, onSave, onDelete, close }: {
  item: SyncedListItem; items: readonly SyncedListItem[]; onSave: (name: string) => boolean; onDelete: () => boolean; close: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(item.name);
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const problem = itemNameError(name) ?? duplicateItemNameError(name, items, item.id);
    setError(problem);
    if (!problem && onSave(name)) close();
  };
  return <Portal><Dialog variant="alert" label={t("Modifica prodotto")} visible onDismiss={close}>
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.productScroll}>
      <Dialog.Title style={{ marginTop: 0 }}>{t("Modifica prodotto")}</Dialog.Title>
      <Dialog.Content style={styles.content}>
        <TextField label={t("Prodotto")} value={name} error={Boolean(error)}
          onChangeText={(value) => { setName(clipToLength(value, listPolicy.maxItemLength)); setError(null); }} onSubmitEditing={save} accessibilityLabel={t("Nome del prodotto, obbligatorio")} />
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </Dialog.Content>
      <View style={styles.productActions}>
        <DangerButton accessibilityLabel={t("Elimina {p0}", { p0: item.name })} onPress={() => { if (onDelete()) close(); }}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.trash} size={size} color={color} />}>{t("Elimina")}</DangerButton>
        <CancelButton onPress={close}>{t("Annulla")}</CancelButton>
        <ConfirmButton onPress={save}>{t("Salva")}</ConfirmButton>
      </View>
    </ScrollView>
  </Dialog></Portal>;
}

const styles = StyleSheet.create({
  content: { gap: spacing.md },
  unchecked: { gap: spacing.sm },
  productScroll: { flexShrink: 1, minHeight: 0 },
  productActions: { gap: spacing.md, paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
});
