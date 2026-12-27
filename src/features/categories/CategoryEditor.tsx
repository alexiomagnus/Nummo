import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { TextField } from '../../components/TextField';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { CancelButton, ConfirmButton, dialogActionPair, dialogActionsRow } from '../../components/Button';
import { DeleteAction } from '../../components/DeleteAction';
import { categoryNameError, maxCategoryNameLength, type Category, type CategoryIcon } from '../../domain/category';
import { clipToLength } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';
import { IconPicker } from './IconPicker';

type Props = {
  // Absent: creates a new category (empty name, no icon); present: edits it.
  record?: Category;
  categories: readonly Category[];
  ready: boolean;
  error: string | null;
  // Resolves true once saved (the dialog then closes); false keeps it open with `error`.
  onSave: (name: string, icon: CategoryIcon | null) => boolean | Promise<boolean>;
  // Deletion of `record`, asked for confirmation; `blocked` says why it is refused (a category in use), `disabled` while the use is unknown.
  deletion?: { title: string; blocked?: string; disabled: boolean; run: () => boolean | Promise<boolean> };
  close: () => void;
};


// Name and icon of a category, the only data a category has; same validation for creation and editing. A full screen with Back that
// does not scroll (26 December, on request; it was a dragged panel): the icons take the room left and shrink where it is short.
export function CategoryEditor({ record, categories, ready, error, onSave, deletion, close }: Props) {
  const { t } = useI18n();
  const [name, setName] = useState(record?.label ?? '');
  const [icon, setIcon] = useState<CategoryIcon | null>(record?.icon ?? null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const blocked = busy || !ready;
  const save = async () => {
    if (blocked) return;
    const invalid = categoryNameError(name, record ? categories.filter((category) => category.id !== record.id) : categories);
    setValidationError(invalid);
    if (invalid) return;
    setBusy(true);
    try { if (await onSave(name, icon)) close(); }
    finally { setBusy(false); }
  };
  return <Portal>
    <Dialog visible fits onDismiss={() => { if (!busy && !deleting) close(); }}>
      <Dialog.Title>{record ? t('Modifica categoria') : t('Nuova categoria')}</Dialog.Title>
      <View style={[styles.area, styles.content]}>
        <TextField label={t('Nome')} value={name}
          accessibilityLabel={record ? t('Nuovo nome per {p0}', { p0: record.label }) : t('Nome della nuova categoria, obbligatorio')}
          disabled={blocked} error={Boolean(validationError)}
          onChangeText={(next) => { setName(clipToLength(next, maxCategoryNameLength)); setValidationError(null); }} onSubmitEditing={() => void save()} />
        {validationError && <HelperText type="error" accessibilityRole="alert">{t(validationError)}</HelperText>}
        <Text variant="labelLarge">{t('Icona')}</Text>
        <IconPicker fit value={icon} onChange={setIcon} disabled={blocked} />
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      {/* Buttons as direct children of Dialog.Actions (it clones each one): never a Fragment. */}
      {record && deletion ? <Dialog.Actions style={dialogActionsRow}>
        <View style={styles.remove}><DeleteAction labeled="wide" name={record.label} title={deletion.title} blocked={deletion.blocked} disabled={busy || deletion.disabled} onOpenChange={setDeleting}
          description={t('L’operazione non può essere annullata.')} onDelete={async () => { const removed = await deletion.run(); if (removed) close(); return removed; }} /></View>
        <View style={dialogActionPair}>
          <CancelButton narrowOnPhone disabled={busy || deleting} onPress={close}>{t('Annulla')}</CancelButton>
          <ConfirmButton narrowOnPhone disabled={blocked || deleting} loading={busy} onPress={() => void save()}>{t('Salva')}</ConfirmButton>
        </View>
      </Dialog.Actions> : <Dialog.Actions style={dialogActionsRow}>
        <CancelButton disabled={busy} onPress={close}>{t('Annulla')}</CancelButton>
        <ConfirmButton disabled={blocked} loading={busy} onPress={() => void save()}>{t('Crea')}</ConfirmButton>
      </Dialog.Actions>}
    </Dialog>
  </Portal>;
}

const styles = StyleSheet.create({
  area: { flexGrow: 1, paddingHorizontal: spacing.xl },
  // Like the other editors: Elimina at its natural width, on the left.
  remove: { flexGrow: 1, alignItems: 'flex-start', marginRight: 0 },
  content: { paddingVertical: spacing.sm, gap: spacing.md },
});
