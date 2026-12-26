import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { SearchField } from '../../components/TextField';
import { Button } from '../../components/Button';
import { DeleteBox, ListGrid, StatusRow } from '../../components/ActionList';
import { EmptyNote } from '../../components/EmptyNote';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { DeleteDialog } from '../../components/DeleteAction';
import { SegmentedButtons } from '../../components/SegmentedButtons';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import type { ExpenseRecord } from '../../domain/contract';
import { searchKey } from '../../domain/history';
import { clipToLength, searchPolicy } from '../../domain/policy';
import type { ScannedReceipt } from '../../domain/scannedReceipt';
import { useI18n } from '../../i18n/I18nProvider';
import { radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { DetailHero, DetailScreen, InfoGroup, InfoRow } from '../history/DetailScreen';
import { ProductsDialog } from '../history/ProductsDialog';
import { PaperReceipt } from './PaperReceipt';
import { useReceiptAi } from './aiSettings';
import { ReceiptAiCard } from './ReceiptAiCard';
import type { DataStore } from '../../services/dataStore';
import type { ExpenseStore } from '../expenses/expenseStore';
import type { RemoteReceipts } from './useRemoteReceipts';

export type ReceiptsView = 'scans' | 'settings';
type Props = {
  view: ReceiptsView;
  onView: (view: ReceiptsView) => void;
  backend: DataStore;
  remote: RemoteReceipts;
  // Every expense of the archive and the categories: each receipt shows the expense it belongs to.
  expenses: ExpenseStore;
  categories: readonly Category[];
};

// The expense a receipt belongs to (same ID), with its category; undefined when it is no longer there.
type Linked = { record: ExpenseRecord; description: string; category?: Category } | undefined;

// "Scansioni & AI" (account menu, under Templates; 26 November, on request): every receipt read by a scan and saved with
// its expense, newest first, and in a second tab the settings of the AI (26 December, on request, chosen among six drawings). A tap opens what was read; a receipt
// is deleted with its expense (27 December, on request; until then the expense stayed). No photo: it was never kept.
export function ReceiptsPage({ view, onView, backend, remote, expenses, categories }: Props) {
  const { t, formatAmount, formatDate } = useI18n();
  const compact = useSizeClass() === 'compact';
  const { enabled } = useReceiptAi().settings;
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const linked = useMemo(() => {
    const byCategory = new Map(categories.map((c) => [c.id, c]));
    return new Map(expenses.expenses.map((e) => [e.id, { record: e, description: e.description, category: e.category_id ? byCategory.get(e.category_id) : undefined }]));
  }, [expenses.expenses, categories]);
  const receipts = useMemo(() => {
    const key = searchKey(query);
    if (!key) return remote.receipts;
    return remote.receipts.filter((receipt) => [receipt.merchant, linked.get(receipt.id)?.description, ...receipt.items]
      .some((value) => value != null && searchKey(value).includes(key)));
  }, [remote.receipts, linked, query]);
  const open = openId ? remote.receipts.find((r) => r.id === openId) ?? null : null;
  const count = (n: number) => n === 1 ? t("1 prodotto") : t("{p0} prodotti", { p0: n });
  return (
    <ListGrid>
      <SegmentedButtons label={t("Scansioni & AI")} value={view} onChange={onView}
        options={[{ value: 'scans', label: t("Scansioni"), icon: iconShapes.receipt }, { value: 'settings', label: t("Impostazioni AI"), icon: iconShapes.settings }]} />
      {view === 'settings' ? <ReceiptAiCard backend={backend} /> : <View style={styles.group} {...({ role: 'region', 'aria-label': t("Acquisti scansionati") } as object)}>
        {/* The note about what is kept (the data read, never the photo) is gone (27 November, on request); only an error is shown here. */}
        {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}
        {(remote.receipts.length > 0 || query !== '') &&
          <SearchField label={t("Cerca scansioni")} value={query} onChange={(value) => setQuery(clipToLength(value, searchPolicy.maxQueryLength))} />}
        {remote.ready && remote.receipts.length === 0 && <EmptyNote icon={iconShapes.receipt} title={t("Nessuna scansione")}
          text={enabled ? t("Gli acquisti scansionati in Nuova spesa compaiono qui.") : t("Attiva l’AI per scansionare gli acquisti da Nuova spesa.")}
          action={enabled ? undefined : <Button mode="contained" style={styles.remove} onPress={() => onView('settings')}>{t("Impostazioni AI")}</Button>} />}
        {remote.receipts.length > 0 && receipts.length === 0 && <EmptyNote icon={iconShapes.search} title={t("Nessuna scansione corrisponde alla ricerca.")} />}
        {receipts.length > 0 && <View role="list" accessibilityLabel={t("Acquisti scansionati")} style={[styles.grid, !compact && styles.gridWide]}>
          {receipts.map((r) => {
            const title = r.merchant ?? t("Esercente non letto");
            return <PaperReceipt key={r.id} icon={linked.get(r.id)?.category?.icon ?? null} title={title}
              date={r.date ? formatDate(r.date, { day: 'numeric', month: 'short', year: 'numeric' }) : t("Data non letta")}
              products={r.items.length === 0 ? t("Nessun prodotto letto") : count(r.items.length)}
              totalLabel={r.total_minor === null ? t("Totale non letto") : t("Totale")} total={r.total_minor === null ? null : formatAmount(r.total_minor)}
              label={t("Dettagli della scansione di {p0}", { p0: title })} onPress={() => setOpenId(r.id)} />;
          })}
        </View>}
      </View>}
      <ReceiptDetail receipt={open} linked={open ? linked.get(open.id) : undefined} onClose={() => setOpenId(null)} remote={remote} expenses={expenses} />
    </ListGrid>
  );
}

function ReceiptDetail({ receipt, linked, onClose, remote, expenses }: { receipt: ScannedReceipt | null; linked: Linked; onClose: () => void;
  remote: RemoteReceipts; expenses: ExpenseStore }) {
  const { t } = useI18n();
  // One write deletes the expense and its receipt; only a receipt left without its expense goes alone.
  const remove = async (shown: ScannedReceipt) => {
    const done = linked ? await expenses.remove?.(linked.record) ?? false : remote.remove(shown);
    if (done) onClose();
    return done;
  };
  return <DetailScreen value={receipt} cardId={(shown) => `receipt-${shown.id}`}
    label={(shown) => t("Dettagli della scansione di {p0}", { p0: shown.merchant ?? t("Esercente non letto") })} backLabel={t("Torna alle scansioni")} onClose={onClose}>
    {(shown) => <ReceiptContent receipt={shown} linked={linked} ready={expenses.ready} error={linked ? expenses.error : remote.error} onRemove={() => remove(shown)} />}
  </DetailScreen>;
}

// `ready`: the expenses are loaded, so a missing one is really gone.
function ReceiptContent({ receipt, linked, ready, error, onRemove }: { receipt: ScannedReceipt; linked: Linked; ready: boolean; error: string | null; onRemove: () => Promise<boolean> }) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const [showProducts, setShowProducts] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const muted = colors.onSurfaceVariant;
  const title = receipt.merchant ?? t("Esercente non letto");
  const longDate = receipt.date ? formatDate(receipt.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const products = receipt.items.length;
  const rows = [
    <InfoRow key="date" icon={<SvgIcon shape={iconShapes.calendar} size={28} color={muted} />} label={t("Data")}
      value={longDate ? longDate.charAt(0).toLocaleUpperCase() + longDate.slice(1) : t("Non letta")} />,
    <InfoRow key="expense" icon={linked?.category?.icon ? <CategoryGlyph icon={linked.category.icon} size={28} color={muted} />
      : <SvgIcon shape={iconShapes.tag} size={28} color={muted} />} label={t("Spesa")}
      value={linked ? (linked.category ? `${linked.description} • ${linked.category.label}` : linked.description) : t("La spesa non esiste più")} />,
  ];
  if (receipt.discount_minor !== null) rows.push(<InfoRow key="discount" icon={<SvgIcon shape={iconShapes.tag} size={28} color={muted} />}
    label={t("Sconto")} value={formatAmount(receipt.discount_minor)} />);
  rows.push(<InfoRow key="products" icon={<SvgIcon shape={iconShapes.checklist} size={28} color={muted} />} label={t("Prodotti letti")}
    value={products === 0 ? t("Nessun prodotto letto") : products === 1 ? t("1 prodotto") : t("{p0} prodotti", { p0: products })}
    onPress={products > 0 ? () => setShowProducts(true) : undefined}
    accessibilityLabel={t("Prodotti letti dalla scansione di {p0}, {p1}", { p0: title, p1: products })} />);
  return <>
    <DetailHero largeIconTile icon={linked?.category?.icon ?? null} title={title} amount={receipt.total_minor !== null ? formatAmount(receipt.total_minor) : t("Totale non letto")}
      muted={receipt.total_minor === null} />
    <InfoGroup rows={rows} />
    {/* The box of Archiviazione e backup (27 December, on request). */}
    <DeleteBox label={linked ? t("Elimina scansione e spesa") : t("Elimina scansione")} disabled={!ready} onDelete={() => setConfirm(true)}>
      <StatusRow icon={iconShapes.trash} title={t("Elimina la scansione")} subtitle={linked ? t("Si elimina anche la spesa collegata.") : t("Si eliminano solo i dati letti.")} />
    </DeleteBox>
    <DeleteDialog visible={confirm} name={title} title={linked ? t("Eliminare scansione e spesa?") : t("Eliminare questa scansione?")}
      description={[!linked ? '' : linked.record.recurrence ? t("Eliminando questa ricorrenza si elimina l’intera serie. ") : t("Si elimina anche la spesa “{p0}”, di {p1}.", { p0: linked.description, p1: formatAmount(linked.record.amount_minor) }) + ' ',
        t("L’operazione non può essere annullata."), error && `\n\n${t(error)}`].filter(Boolean).join('')}
      onDismiss={() => setConfirm(false)} onConfirm={onRemove} />
    {showProducts && <ProductsDialog description={title} products={receipt.items} onClose={() => setShowProducts(false)} />}
  </>;
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  // Paper receipts, two in a row on phones, as many as fit from 200 dp in wider windows (like Templates).
  grid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: spacing.md } as object,
  gridWide: { gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' } as object,
  remove: { borderRadius: radius.pill },
});
