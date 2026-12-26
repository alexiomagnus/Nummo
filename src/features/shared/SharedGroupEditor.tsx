import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, IconButton, Portal, Text, useTheme } from 'react-native-paper';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, CancelButton, ConfirmButton, dialogActionPair, dialogActionsRow } from '../../components/Button';
import { DeleteAction } from '../../components/DeleteAction';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { TextField } from '../../components/TextField';
import { normalizeCategoryName } from '../../domain/category';
import { clipToLength } from '../../domain/policy';
import { sharedNameError, sharedPolicy, type SharedEntry, type SharedGroupData, type SyncedSharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { spacing } from '../../theme/tokens';

type Row = { id: string; name: string };

// A group: its name and the other people. A person with expenses stays (the balances name them); the owner is always in it.
export function SharedGroupEditor({ record, entries, ready, error, onSave, onDelete, close }: {
  record?: SyncedSharedGroup; entries: readonly SharedEntry[]; ready: boolean; error: string | null;
  onSave: (id: string, data: SharedGroupData) => Promise<boolean>; onDelete?: () => Promise<boolean>; close: () => void;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const ids = useRef({ group: record?.id ?? crypto.randomUUID(), self: record?.self_id ?? crypto.randomUUID() }).current;
  const [name, setName] = useState(record?.name ?? '');
  const [people, setPeople] = useState<Row[]>(() => record ? record.people.map((p) => ({ ...p })) : [{ id: crypto.randomUUID(), name: '' }]);
  const [opened] = useState(() => JSON.stringify([name, people]));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const blocked = busy || !ready;
  const used = new Set(entries.filter((e) => e.group_id === record?.id).flatMap((e) => [e.payer_id, ...e.shares.map((s) => s.person_id)]));
  const forget = (key: string) => setErrors(({ [key]: _gone, ...rest }) => rest);
  const save = async () => {
    if (blocked) return;
    const next: Record<string, string> = {};
    const problem = sharedNameError(name);
    if (problem) next.name = problem;
    // A row left empty is not a person, unless it is the only one or one with expenses.
    const kept = people.filter((p) => normalizeCategoryName(p.name) !== '' || used.has(p.id));
    const filled = kept.length ? kept : people.slice(0, 1);
    const taken = new Set<string>();
    for (const person of filled) {
      const key = normalizeCategoryName(person.name).toLocaleLowerCase('it');
      const invalid = sharedNameError(person.name) ?? (taken.has(key) ? 'C’è già una persona con questo nome.' : null);
      if (invalid) next[person.id] = invalid;
      taken.add(key);
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      if (await onSave(ids.group, { name: normalizeCategoryName(name), self_id: ids.self, people: filled.map((p) => ({ id: p.id, name: normalizeCategoryName(p.name) })) })) close();
    } finally { setBusy(false); }
  };
  return <Portal>
    <Dialog visible fastScroll={false} focusTextEntry={record ? false : 'touch'} unsaved={!deleting && !busy && JSON.stringify([name, people]) !== opened}
      onDismiss={() => { if (!busy && !deleting) close(); }}>
      <Dialog.Title>{record ? t("Modifica gruppo") : t("Nuovo gruppo")}</Dialog.Title>
      <View style={styles.content}>
        <View>
          <TextField label={t("Nome del gruppo")} accessibilityLabel={t("Nome del gruppo, obbligatorio")} value={name} disabled={blocked} error={Boolean(errors.name)}
            onChangeText={(value) => { setName(clipToLength(value, sharedPolicy.maxNameLength)); forget('name'); }} />
          {errors.name && <HelperText type="error" accessibilityRole="alert">{t(errors.name)}</HelperText>}
        </View>
        <View style={styles.people}>
          <Text variant="titleSmall">{t("Con chi dividi")}</Text>
          {people.map((person, index) => <View key={person.id}>
            <View style={styles.row}>
              <TextField style={styles.grow} label={t("Nome")} accessibilityLabel={t("Nome della persona {p0}", { p0: index + 1 })} value={person.name} disabled={blocked} error={Boolean(errors[person.id])}
                onChangeText={(value) => { setPeople(people.map((p) => p.id === person.id ? { ...p, name: clipToLength(value, sharedPolicy.maxNameLength) } : p)); forget(person.id); }} />
              {people.length > 1 && !used.has(person.id) && <IconButton disabled={blocked} accessibilityLabel={t("Togli {p0}", { p0: person.name || t("persona {p0}", { p0: index + 1 }) })}
                icon={({ size, color }) => <SvgIcon shape={iconShapes.close} size={size} color={color} />} onPress={() => { setPeople(people.filter((p) => p.id !== person.id)); forget(person.id); }} />}
            </View>
            {errors[person.id] && <HelperText type="error" accessibilityRole="alert">{t(errors[person.id]!)}</HelperText>}
          </View>)}
          {people.length < sharedPolicy.maxPeople && <Button mode="contained-tonal" disabled={blocked} style={styles.add}
            icon={({ size, color }) => <SvgIcon shape={iconShapes.plus} size={size} color={color} />} onPress={() => setPeople([...people, { id: crypto.randomUUID(), name: '' }])}>{t("Aggiungi persona")}</Button>}
          <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Tu sei già nel gruppo. Chi ha spese nel gruppo non si può togliere.")}</Text>
        </View>
        {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      </View>
      {record && onDelete ? <Dialog.Actions style={dialogActionsRow}>
        <View style={styles.remove}><DeleteAction labeled="wide" name={record.name} disabled={blocked} onOpenChange={setDeleting}
          title={t("Eliminare il gruppo {p0}?", { p0: record.name })}
          description={t("Si eliminano anche le sue spese e i rimborsi: spariscono da Uscite, Analisi e Fondi. L’operazione non può essere annullata.")} onDelete={onDelete} /></View>
        {/* Written here, not in a fragment: the screen leaves "Annulla" out only when it finds it among the actions (AppDialog). */}
        <View style={dialogActionPair}>
          <CancelButton narrowOnPhone disabled={busy || deleting} onPress={close}>{t("Annulla")}</CancelButton>
          <ConfirmButton narrowOnPhone disabled={blocked || deleting} loading={busy} onPress={() => void save()}>{t("Salva")}</ConfirmButton>
        </View>
      </Dialog.Actions> : <Dialog.Actions style={dialogActionsRow}>
        <CancelButton disabled={busy} onPress={close}>{t("Annulla")}</CancelButton>
        <ConfirmButton disabled={blocked} loading={busy} onPress={() => void save()}>{t("Crea")}</ConfirmButton>
      </Dialog.Actions>}
    </Dialog>
  </Portal>;
}

const styles = StyleSheet.create({
  content: { minHeight: 0, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm, gap: spacing.xl },
  people: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  grow: { flex: 1, minWidth: 0 },
  add: { alignSelf: 'flex-start' },
  remove: { flexGrow: 1, alignItems: 'flex-start', marginRight: 0 },
});
