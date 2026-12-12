import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Portal, Text, TextInput } from 'react-native-paper';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionsRow, dialogActionPair } from '../../components/Button';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { DeleteAction } from '../../components/DeleteAction';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { SelectField } from '../../components/SelectField';
import type { Category } from '../../domain/category';
import { clipToLength, listPolicy } from '../../domain/policy';
import type { SyncedList, SyncedListItem } from '../../domain/firestore';
import { duplicateItemNameError, itemNameError, listNameError, type ListTotalMode, type UncheckedMode } from '../../domain/shoppingList';
import { existingCategory } from '../categories/preferredCategories';
import { FundField, noFund, type FundChoice } from '../funds/FundField';
import { useI18n } from '../../i18n/I18nProvider';
import { inputOutline, spacing } from '../../theme/tokens';

export function ListTotalModePicker({ value, onChange, disabled }: { value: ListTotalMode; onChange: (mode: ListTotalMode) => void; disabled?: boolean }) {
  const { t } = useI18n();
  return <SegmentedButtons disabled={disabled} label={t("Tipo di lista")} value={value} onChange={onChange} options={[
    { value: 'simple', label: t("Lista semplice") },
    { value: 'automatic', label: t("Lista automatica") },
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
  return <Portal><Dialog visible onDismiss={close} focusTextEntry={record ? false : 'touch'}>
    <Dialog.Title>{record && !copying ? t("Modifica lista") : t("Nuova lista")}</Dialog.Title>
    <Dialog.Content style={styles.content}>
      <View>
        <TextInput outlineStyle={inputOutline} mode="outlined" label={t("Nome della lista")} value={name} error={Boolean(error)}
          onChangeText={(value) => { setName(clipToLength(value, listPolicy.maxNameLength)); setError(null); }} onSubmitEditing={save} accessibilityLabel={t("Nome della lista, obbligatorio")} />
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      <SelectField panel whole label={t("Categoria")} options={options} value={categoryId} error={showCategoryError ? "Scegli una categoria per la lista." : undefined}
        onChange={(value) => { setCategoryId(value); setShowCategoryError(false); }} />
      {funds.length > 0 && <FundField choices={funds} value={fundId} onChange={setFundId} />}
      <View style={styles.unchecked}>
        <Text variant="labelLarge">{t("Tipo di lista")}</Text>
        <ListTotalModePicker value={totalMode} onChange={setTotalMode} />
      </View>
      {/* What «Registra spesa» does with the products left unticked. */}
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

// Rename or delete one product. Ticking happens in the row itself.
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
  return <Portal><Dialog visible onDismiss={close}>
    <Dialog.Title>{t("Modifica prodotto")}</Dialog.Title>
    <Dialog.Content style={styles.content}>
      <View>
        <TextInput outlineStyle={inputOutline} mode="outlined" label={t("Prodotto")} value={name} error={Boolean(error)}
          onChangeText={(value) => { setName(clipToLength(value, listPolicy.maxItemLength)); setError(null); }} onSubmitEditing={save} accessibilityLabel={t("Nome del prodotto, obbligatorio")} />
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
    </Dialog.Content>
    <Dialog.Actions style={dialogActionsRow}>
      <View style={styles.grow}>
        <DeleteAction labeled="wide" confirm={false} name={item.name} title={t("Eliminare {p0} dalla lista?", { p0: item.name })} description=""
          onDelete={() => { const done = onDelete(); if (done) close(); return done; }} />
      </View>
      {/* Kept together so that, when the row wraps on narrow phones, the pair moves under Delete as one unit. */}
      <View style={dialogActionPair}>
        <CancelButton narrowOnPhone onPress={close}>{t("Annulla")}</CancelButton>
        <ConfirmButton narrowOnPhone onPress={save}>{t("Salva")}</ConfirmButton>
      </View>
    </Dialog.Actions>
  </Dialog></Portal>;
}

const styles = StyleSheet.create({
  content: { gap: spacing.md },
  unchecked: { gap: spacing.sm },
  // Natural width (not flexBasis 0), so a crowded row wraps instead of squeezing Delete under the pair.
  grow: { flexGrow: 1, alignItems: 'flex-start', marginRight: 0 },
});
