import { useMemo, useState, type ComponentProps } from 'react';
import { flushSync } from 'react-dom';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { SearchField, TextField } from '../../components/TextField';
import { SectionLabel } from '../../components/ActionList';
import { Button, CancelButton, ConfirmButton } from '../../components/Button';
import { DialogFrame, dialogFrameStyles } from '../../components/DialogFrame';
import { DeleteAction } from '../../components/DeleteAction';
import { EmptyNote } from '../../components/EmptyNote';
import type { Notify } from '../../components/SnackbarHost';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { searchKey } from '../../domain/history';
import { merchantPolicy, renamedMerchant, type RankedMerchant } from '../../domain/merchant';
import { clipToLength, searchPolicy } from '../../domain/policy';
import { useI18n } from '../../i18n/I18nProvider';
import type { DataStore } from '../../services/dataStore';
import { glassSurface } from '../../theme/theme';
import { tileCorners } from '../../theme/tileCorners';
import { groupGap, layout, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { message } from '../expenses/useRemoteExpenses';

type Props = {
  // Every saved merchant with its use (`rankMerchants`): `uses` = expenses pointing at it.
  merchants: readonly RankedMerchant[];
  backend: DataStore;
  // Writes need the server (Advanced) or the open local archive: like the other transactions, never queued offline.
  canWrite: boolean;
  notify: Notify;
};

// "Esercenti" (account menu, under "Archiviazione e backup"; 22 November, on request): the merchants learned for the
// suggestions of the "Esercente" field, with how many expenses use each. "Nuovo esercente" adds one (24 December, on request). A tap on its tile renames one
// (26 December, on request, in place of a pencil; into an existing name: the two become one, after saying so); the bin removes it, and the expenses that used it stay without a merchant.
export function MerchantsPage({ merchants, backend, canWrite, notify }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const columns = tileColumns[useSizeClass()];
  const [filter, setFilter] = useState('');
  // The merchant being renamed (null: a new one) stays here while its panel closes; `request` gives each opening a new form.
  const [editing, setEditing] = useState<{ merchant: RankedMerchant | null; request: number; open: boolean } | null>(null);
  const sorted = useMemo(() => [...merchants].sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }) || a.id.localeCompare(b.id)), [merchants]);
  const shown = filter ? sorted.filter((m) => searchKey(m.name).includes(searchKey(filter))) : sorted;
  const uses = (m: RankedMerchant) => m.uses === 0 ? t("Nessuna spesa") : m.uses === 1 ? t("1 spesa") : t("{p0} spese", { p0: m.uses });
  const edit = (merchant: RankedMerchant | null) => flushSync(() => setEditing((last) => ({ merchant, request: (last?.request ?? 0) + 1, open: true })));
  const remove = async (m: RankedMerchant) => {
    try {
      const moved = await backend.removeMerchant(m);
      notify(moved === 0 ? "Esercente eliminato." : "Esercente eliminato: le spese che lo usavano sono ora senza esercente.");
      return true;
    } catch (reason) { notify(message(reason), 'error'); return false; }
  };
  const create = (style: ComponentProps<typeof Button>['style']) => <Button mode="contained" disabled={!canWrite} onPress={() => edit(null)} style={style} contentStyle={styles.createContent}
    icon={({ size, color }) => <SvgIcon shape={iconShapes.plus} size={size} color={color} />}>{t("Nuovo esercente")}</Button>;
  return (
    <View style={styles.root}>
      {merchants.length === 0 && <EmptyNote icon={iconShapes.store} title={t("Nessun esercente")}
        text={t("Compaiono qui quando salvi una spesa, oppure puoi crearli tu.")} action={create(styles.createFirst)} />}
      {merchants.length > 0 && <View style={styles.tools}>
        <SearchField style={styles.search} label={t("Cerca esercente")} value={filter} onChange={(value) => setFilter(clipToLength(value, searchPolicy.maxQueryLength))} />
        {create(styles.create)}
      </View>}
      {Boolean(filter) && shown.length === 0 && <Text variant="bodyLarge" style={{ color: colors.onSurfaceVariant }}>{t("Nessun risultato.")}</Text>}
      {shown.length > 0 && <View style={styles.group}>
        <SectionLabel icon={iconShapes.store} label={t("Esercenti")} />
        {/* Joined tiles, two in a row on phones (26 December, on request, chosen among six drawings): name, uses and a small bin. The button that opens the panel lies
            under them, as large as the tile: the bin is not inside another button. */}
        <View role="list" aria-label={t("Esercenti")} style={[styles.grid, { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } as object]}>
        {shown.map((m, index) => (
          <View key={m.id} role="listitem" style={[styles.tile, glassSurface(colors), tileCorners(index, shown.length, columns)]}>
            <StateLayerPressable layerColor={colors.onSurface} style={[StyleSheet.absoluteFill, tileCorners(index, shown.length, columns)]} disabled={!canWrite}
              accessibilityRole="button" aria-haspopup="dialog" accessibilityLabel={t("Modifica {p0}", { p0: m.name })} onPress={() => edit(m)} />
            <Text variant="bodyLarge" numberOfLines={2} style={[styles.name, styles.through]}>{m.name}</Text>
            <View pointerEvents="box-none" style={styles.foot}>
              <Text variant="bodySmall" style={[styles.uses, styles.through, { color: colors.onSurfaceVariant }]}>{uses(m)}</Text>
              <DeleteAction small name={m.name} disabled={!canWrite} title={t("Eliminare l’esercente {p0}?", { p0: m.name })}
                description={m.uses === 0 ? t("L’operazione non può essere annullata.")
                  : m.uses === 1 ? t("Lo usa 1 spesa, che resterà senza esercente. L’operazione non può essere annullata.")
                  : t("Lo usano {p0} spese, che resteranno senza esercente. L’operazione non può essere annullata.", { p0: m.uses })}
                onDelete={() => remove(m)} />
            </View>
          </View>
        ))}
        </View>
      </View>}
      {editing && <MerchantDialog key={editing.request} visible={editing.open} merchant={editing.merchant} merchants={merchants} backend={backend} notify={notify}
        close={() => setEditing((last) => last && { ...last, open: false })} />}
    </View>
  );
}

// Name of a new merchant, or the new name of a saved one, in the small centred panel of the change of mode (24 December, on request; it was a full screen).
// Renaming into another merchant's name joins the two: the panel says so before "Unisci". A new one must have a name of its own.
function MerchantDialog({ visible, merchant, merchants, backend, notify, close }: { visible: boolean; merchant: RankedMerchant | null; merchants: readonly RankedMerchant[];
  backend: DataStore; notify: Notify; close: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [name, setName] = useState(merchant?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  // Set while saving, and kept after a success: the list already holds the new name, which must not read as another merchant
  // while the panel closes.
  const [saving, setSaving] = useState<{ other: RankedMerchant | undefined } | null>(null);
  const busy = saving !== null;
  const target = renamedMerchant(name);
  const other = saving ? saving.other : typeof target === 'string' || target.id === merchant?.id ? undefined : merchants.find((m) => m.id === target.id);
  const unchanged = typeof target !== 'string' && target.id === merchant?.id && target.name === merchant.name;
  const save = async () => {
    if (busy) return;
    if (typeof target === 'string') { setError(target); return; }
    if (unchanged) { close(); return; }
    if (!merchant && other) { setError('Esiste già un esercente con questo nome.'); return; }
    setSaving({ other });
    try {
      if (merchant) await backend.renameMerchant(merchant, name);
      else await backend.createMerchant(name);
      notify(!merchant ? "Esercente creato." : other ? "Esercenti uniti." : "Esercente rinominato.");
      close();
    } catch (reason) { setError(message(reason)); setSaving(null); }
  };
  return (
    <DialogFrame visible={visible} role="dialog" title={merchant ? t("Modifica esercente") : t("Nuovo esercente")} focusTextEntry="touch" onDismiss={() => { if (!busy) close(); }} actions={<>
      <CancelButton style={dialogFrameStyles.equal} disabled={busy} onPress={close}>{t("Annulla")}</CancelButton>
      <ConfirmButton style={dialogFrameStyles.equal} disabled={busy} loading={busy} onPress={() => void save()}>{!merchant ? t("Crea") : other ? t("Unisci") : t("Salva")}</ConfirmButton>
    </>}>
      <TextField label={t("Nome")} value={name} autoCorrect={false}
        accessibilityLabel={merchant ? t("Nuovo nome per {p0}", { p0: merchant.name }) : t("Nome dell’esercente, obbligatorio")} disabled={busy} error={Boolean(error)}
        onChangeText={(next) => { setName(clipToLength(next, merchantPolicy.maxTypedLength)); setError(null); }} onSubmitEditing={() => void save()} />
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
      {merchant && other && <Text variant="bodyMedium" accessibilityLiveRegion="polite" style={{ color: colors.onSurfaceVariant }}>
        {t("Esiste già l’esercente {p0}: i due diventeranno uno solo, con il nome che hai scritto, e le loro spese useranno quello.", { p0: other.name })}
      </Text>}
    </DialogFrame>
  );
}

const tileColumns = { compact: 2, medium: 3, expanded: 4 } as const;

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  grid: { display: 'grid', gap: groupGap } as object,
  // The bin keeps its room at the foot, so a name has the whole width; tiles of a row are equally tall.
  tile: { minWidth: 0, justifyContent: 'space-between', paddingTop: spacing.md, paddingLeft: spacing.lg, paddingRight: spacing.sm, paddingBottom: spacing.xs },
  name: { paddingRight: spacing.sm, overflowWrap: 'anywhere' } as object,
  foot: { flexDirection: 'row', alignItems: 'center' },
  uses: { flex: 1, minWidth: 0 },
  // The texts over the button of the tile leave it the press.
  through: { pointerEvents: 'none' },
  root: { gap: spacing.lg },
  // Search and "Nuovo esercente" on one row; on a phone the button goes under the field, the whole width.
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  search: { flexGrow: 999, flexBasis: 280, minWidth: 0 },
  // The outlined field is 50 tall under 6 of room for its label: the button matches the box.
  create: { flexGrow: 1, borderRadius: radius.pill },
  // Under the note of the empty page, as wide as its label at every size.
  createFirst: { borderRadius: radius.pill, paddingHorizontal: spacing.sm },
  createContent: { minHeight: layout.fieldBoxHeight },
});
