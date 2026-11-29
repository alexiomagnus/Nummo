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
import { duplicateItemNameError, itemNameError, listNameError, type UncheckedMode } from '../../domain/shoppingList';
import { existingCategory } from '../categories/preferredCategories';
import { FundField, noFund, type FundChoice } from '../funds/FundField';
import { NoFundAvatar } from '../funds/FundAvatar';
import { useI18n } from '../../i18n/I18nProvider';
import { inputOutline, spacing } from '../../theme/tokens';

// New list or rename: name, default category and fund for checkout.
export function ListEditor({ record, categories, defaultCategoryId = '', fundChoices, defaultFundId, defaultUnchecked, onSave, close }: {
  record?: SyncedList; categories: readonly Category[]; defaultCategoryId?: string;
  fundChoices: readonly FundChoice[]; defaultFundId: string; defaultUnchecked: UncheckedMode;
  onSave: (name: string, categoryId: string | null, fundId: string | null, unchecked: UncheckedMode) => boolean; close: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(record?.name ?? '');
  // A list may have no category («Nessuna categoria», can be edited before checkout). Editing starts from the list's own category
  // (none if it has none or it was deleted); a new list from the preferred one (Settings), otherwise none: never the first
  // category of the picker. Derived at render, so categories that arrive after the dialog opened still resolve.
  const [chosen, setCategoryId] = useState<string | undefined>(record ? record.category_id ?? '' : undefined);
  const categoryId = existingCategory(chosen ?? defaultCategoryId, categories) || null;
  const funds = fundChoices.filter(({ fund }) => !fund.archived || fund.id === record?.fund_id);
  const [chosenFund, setFundId] = useState<string | undefined>(record?.fund_id === null ? noFund : record?.fund_id);
  const preferredFund = record ? noFund : funds.some(({ fund }) => fund.id === defaultFundId) ? defaultFundId : '';
  const fundId = chosenFund ?? preferredFund;
  // A list saved before the choice starts from the preferred mode (Settings → Lists).
  const [unchecked, setUnchecked] = useState<UncheckedMode>(record?.unchecked ?? defaultUnchecked);
  const [fundError, setFundError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const problem = listNameError(name);
    setError(problem);
    const validFund = fundId === noFund || funds.some(({ fund }) => fund.id === fundId);
    setFundError(funds.length > 0 && !validFund ? "Scegli il fondo che paga la spesa, oppure Nessun fondo." : undefined);
    if (!problem && (funds.length === 0 || validFund) && onSave(name, categoryId, validFund && fundId !== noFund ? fundId : null, unchecked)) close();
  };
  const options = [{ value: '', label: t("Nessuna categoria"), icon: <NoFundAvatar size={24} /> },
    ...categories.map((c) => ({ value: c.id, label: c.label, icon: c.icon ? <CategoryGlyph icon={c.icon} size={20} /> : undefined }))];
  return <Portal><Dialog visible onDismiss={close} focusTextEntry={record ? false : 'touch'}>
    <Dialog.Title>{record ? t("Modifica lista") : t("Nuova lista")}</Dialog.Title>
    <Dialog.Content style={styles.content}>
      <View>
        <TextInput outlineStyle={inputOutline} mode="outlined" label={t("Nome della lista")} value={name} error={Boolean(error)}
          onChangeText={(value) => { setName(clipToLength(value, listPolicy.maxNameLength)); setError(null); }} onSubmitEditing={save} accessibilityLabel={t("Nome della lista, obbligatorio")} />
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      <SelectField panel whole label={t("Categoria predefinita")} options={options} value={categoryId ?? ''} onChange={setCategoryId} />
      {funds.length > 0 && <FundField choices={funds} value={fundId} error={fundError}
        onChange={(value) => { setFundId(value); setFundError(undefined); }} />}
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
      <ConfirmButton onPress={save}>{record ? t("Salva") : t("Crea")}</ConfirmButton>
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
