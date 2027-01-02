import { memo, startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { SearchField } from '../../components/TextField';
import { ArchiveRow, CreateFirst, CreateRow } from '../../components/CreateItem';
import { Disclosure, gentle } from '../../components/Disclosure';
import { EmptyNote } from '../../components/EmptyNote';
import { glassSurface } from '../../theme/theme';
import { StyleSheet, View, useWindowDimensions, type ViewStyle, TextInput as NativeInput } from 'react-native';
import { ActivityIndicator, HelperText, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { Button, DangerButton } from '../../components/Button';
import { screenActionStyles } from '../../components/screenActions';
import { MoreMenu } from '../../components/MoreMenu';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { DeleteDialog } from '../../components/DeleteAction';
import { PageHeader } from '../../components/PageHeader';
import { Reveal } from '../../components/Reveal';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import type { Notify } from '../../components/SnackbarHost';
import { SnowPile } from '../../components/SnowPile';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import { clipToLength, listPolicy, searchPolicy } from '../../domain/policy';
import type { ExpenseRecord } from '../../domain/contract';
import { newDraft, parseAmountMinor, parseNonnegativeAmountMinor, validateDraft } from '../../domain/expense';
import type { SyncedList, SyncedListItem } from '../../domain/firestore';
import { duplicateItemNameError, itemNameError, listState, progress, purchasedNames, searchItems, sumListPrices, type ListState, type ListTotalMode, type UncheckedMode } from '../../domain/shoppingList';
import { useI18n } from '../../i18n/I18nProvider';
import { bezier, transition } from '../../theme/motion';
import { groupGap, layout, radius, spacing } from '../../theme/tokens';
import { useReducedMotion, useSizeClass } from '../../theme/useSizeClass';
import { useTextScale } from '../../theme/useTextScale';
import type { FundChoice } from '../funds/FundField';
import { useFundsShown } from '../funds/fundsShown';
import { ItemEditor, ListEditor } from './ListDialogs';
import { ListTotal, TotalField, TotalFigure } from './ListTotal';
import { NewItemRow } from './NewItemRow';
import { PriceChip } from './PriceChip';
import { ScreenLayer } from '../../components/ScreenLayer';

// DOM id of each list card, a stable hook for checks in the browser.
const listCardId = (id: string) => `list-card-${id}`;
import type { RemoteLists } from './useRemoteLists';

type Props = {
  remote: RemoteLists;
  categories: readonly Category[];
  // Preferred category for new lists (Settings), '' for none.
  defaultCategoryId: string;
  expenses: readonly ExpenseRecord[];
  fundChoices: readonly FundChoice[];
  defaultFundId: string;
  // Registration needs the server (online, nothing pending, not from cache); checklist edits do not.
  canRegister: boolean;
  notify: Notify;
  // Display preference (Settings → Features): without it the archived lists are not offered at all.
  showArchivedLists: boolean;
  // Preferred mode for the products left unticked (Settings → Funzionalità), the starting point of a new list.
  defaultUnchecked: UncheckedMode;
  defaultTotalMode: ListTotalMode;
};

const fillTransition = transition(['transform'], 400);

// "Liste della spesa": overview of the lists (active first, archived on demand) or one list as a checklist.
// The page draws its own header, so the open list's name is the page title.
export const ListsPage = memo(ListsPageView);

function ListsPageView({ remote, categories, defaultCategoryId, expenses, fundChoices, defaultFundId, canRegister, notify, showArchivedLists, defaultUnchecked, defaultTotalMode }: Props) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<SyncedList | 'new' | null>(null);
  // Mount the editor within the tap so the browser can open the on-screen keyboard.
  const newList = () => flushSync(() => setEditing('new'));
  const [showArchived, setShowArchived] = useState(false);
  const [confirmArchived, setConfirmArchived] = useState(false);
  // An open list is a screen above the overview (23 November, on request): Back, Escape and its back button close it.
  const expenseIds = useMemo(() => new Set(expenses.map((e) => e.id)), [expenses]);
  // The expense of each archived list, for its date and amount; missing once it was deleted.
  const registered = useMemo(() => {
    const ids = new Set(remote.lists.map((list) => list.expense_id));
    return new Map(expenses.filter((expense) => ids.has(expense.id)).map((expense) => [expense.id, expense]));
  }, [expenses, remote.lists]);
  const expenseOf = (list: SyncedList) => list.expense_id === null ? undefined : registered.get(list.expense_id);
  const day = (date: string) => formatDate(date, { day: 'numeric', month: 'short' });
  const sorted = useMemo(() => [...remote.lists].sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)), [remote.lists]);
  const active = sorted.filter((l) => l.expense_id === null);
  // The latest shop first; those without their expense last.
  const archived = sorted.filter((l) => l.expense_id !== null)
    .sort((a, b) => (expenseOf(b)?.expense_date ?? '').localeCompare(expenseOf(a)?.expense_date ?? ''));
  const latest = archived[0] && expenseOf(archived[0])?.expense_date;
  const count = archived.length === 1 ? t("1 lista") : t("{p0} liste", { p0: archived.length });
  const open = openId ? remote.lists.find((l) => l.id === openId) ?? null : null;
  const openItems = open ? remote.itemsFor(open.id) : [];
  // The open list was deleted (here or on another device): back to the overview. Only once it has been seen: a list just
  // created reaches the listener a moment after it is opened.
  const seen = useRef<string | null>(null);
  if (open) seen.current = open.id;
  useEffect(() => { if (openId && !open && seen.current === openId) setOpenId(null); }, [openId, open]);
  const muted = { color: colors.onSurfaceVariant };

  const editor = editing && <ListEditor record={editing === 'new' ? undefined : editing} categories={categories} defaultCategoryId={defaultCategoryId} fundChoices={fundChoices} defaultFundId={defaultFundId} defaultUnchecked={defaultUnchecked} defaultTotalMode={defaultTotalMode} close={() => setEditing(null)}
    onSave={(name, categoryId, fundId, unchecked, totalMode) => {
      if (editing === 'new') {
        const id = remote.createList({ name, category_id: categoryId, fund_id: fundId, unchecked, ...(totalMode === 'automatic' ? { total_mode: totalMode } : {}) });
        if (id) { setOpenId(id); notify("Lista creata."); }
        return id !== null;
      }
      const done = remote.updateList(editing, { name, category_id: categoryId, fund_id: fundId, unchecked,
        ...((editing.total_mode ?? 'simple') !== totalMode ? { total_mode: totalMode } : {}) });
      if (done) notify("Lista aggiornata.");
      return done;
    }} />;

  const card = (list: SyncedList) => {
    const items = remote.itemsFor(list.id);
    const { done, total } = progress(items);
    const state = listState(list, expenseIds);
    const category = categories.find((c) => c.id === list.category_id);
    const expense = expenseOf(list);
    const products = total === 1 ? t("1 prodotto") : t("{p0} prodotti", { p0: total });
    const caption = expense ? `${day(expense.expense_date)} • ${products}` : stateText(t, state, done, total);
    const amount = expense && formatAmount(expense.amount_minor);
    // The archived cards appear under their row.
    const Box = state === 'active' ? View : Reveal;
    return (
      <Box key={list.id} nativeID={listCardId(list.id)} role="listitem" {...{ dataSet: { glassItem: 'true' } }} style={[styles.cardBox, glassSurface(colors)]}>
        <StateLayerPressable layerColor={colors.onSurface} onPress={() => setOpenId(list.id)} accessibilityRole="button"
          accessibilityLabel={state === 'active' ? t("Apri {p0}, {p1} di {p2} acquistati", { p0: list.name, p1: done, p2: total })
            : t("Apri {p0}, {p1}", { p0: list.name, p1: [caption, amount].filter(Boolean).join(', ') })}
          style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={[styles.avatar, { backgroundColor: state === 'active' ? colors.secondaryContainer : colors.surfaceVariant }]}>
              {category?.icon ? <CategoryGlyph icon={category.icon} size={22} color={colors.onSecondaryContainer} />
                : <SvgIcon shape={state === 'active' ? iconShapes.checklist : iconShapes.archive} size={22} color={colors.onSecondaryContainer} />}
            </View>
            <View style={styles.grow}>
              <Text variant="titleMedium" numberOfLines={2}>{list.name}</Text>
              <Text variant="bodySmall" style={muted}>{caption}</Text>
            </View>
            {amount && <Text variant="titleMedium" style={styles.amount}>{amount}</Text>}
            <SvgIcon shape={iconShapes.chevronRight} size={24} color={colors.onSurfaceVariant} />
          </View>
          {state === 'active' && <ProgressBar done={done} total={total} />}
        </StateLayerPressable>
      </Box>
    );
  };

  return (
    <View style={styles.overview}>
      <PageHeader title={t("Liste")} />
      {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}
      {!remote.ready && !remote.error && <View style={styles.loading}><ActivityIndicator accessibilityLabel={t("Caricamento delle liste")} /></View>}
      {remote.ready && active.length === 0 && <CreateFirst icon={iconShapes.checklist} title={remote.lists.length === 0 ? t("Nessuna lista") : t("Nessuna lista attiva")} action={t("Nuova lista")} onPress={newList}
        text={t("Prepara la lista, spunta i prodotti mentre compri e registra il totale come una sola spesa.")} />}
      {/* One group: the active lists, the row of a new one, then the archived ones behind their row. */}
      {(active.length > 0 || (remote.ready ? showArchivedLists && archived.length > 0 : remote.error)) && <View><View role="list" accessibilityLabel={t("Liste")} style={styles.list}>
        {active.map(card)}
        {(active.length > 0 || !remote.ready) && <CreateRow label={t("Nuova lista")} onPress={newList} />}
        {showArchivedLists && archived.length > 0 && <ArchiveRow title={t("Archiviate")} open={showArchived} onPress={() => setShowArchived(!showArchived)}
          text={!latest ? count : archived.length === 1 ? t("1 lista, del {p0}", { p0: day(latest) }) : t("{p0} liste, l’ultima del {p1}", { p0: archived.length, p1: day(latest) })} />}
        {showArchivedLists && showArchived && archived.map(card)}
      </View>
        <SnowPile radius={radius.group} />
      </View>}
      {/* All the archived lists at once (user's request, 22 November); their expenses stay in Spese with the products. */}
      {showArchivedLists && showArchived && archived.length > 0 && <DangerButton style={compact ? styles.full : styles.start}
        icon={({ size, color }) => <SvgIcon shape={iconShapes.trash} size={size} color={color} />} onPress={() => setConfirmArchived(true)}>
        {t("Elimina le liste archiviate")}</DangerButton>}
      {/* The two types of list (25 December, on request): only a tip, at the foot of the page as in Fondi. */}
      <DeleteDialog visible={confirmArchived} name={t("le liste archiviate")}
        title={archived.length === 1 ? t("Eliminare 1 lista archiviata?") : t("Eliminare {p0} liste archiviate?", { p0: archived.length })}
        description={t("Le spese già registrate restano nella sezione Uscite con i loro prodotti. L’operazione non può essere annullata.")}
        onDismiss={() => setConfirmArchived(false)}
        onConfirm={() => {
          const all = archived.length;
          const removed = remote.removeLists(archived);
          if (removed > 0) notify(removed === 1 ? t("1 lista eliminata.") : t("{p0} liste eliminate.", { p0: removed }));
          if (removed === all) setShowArchived(false);
          return true;
        }} />
      {editor}
          {/* The open list, as a screen sliding up from the bottom; the overview stays under it, untouched. */}
      {open && <ListDetail key={open.id} list={open} items={openItems} state={listState(open, expenseIds)} remote={remote} categories={categories}
        expense={open.expense_id ? expenses.find((e) => e.id === open.expense_id) : undefined}
        fundChoices={fundChoices} canRegister={canRegister} notify={notify} defaultUnchecked={defaultUnchecked}
        onBack={() => setOpenId(null)} onEdit={() => setEditing(open)} onOpen={setOpenId} />}
</View>
  );
}

function stateText(t: ReturnType<typeof useI18n>["t"], state: ListState, done: number, total: number) {
  if (state === 'detached') return t("Archiviata • spesa non più presente");
  if (state === 'registered') return t("Registrata • {p0} di {p1} acquistati", { p0: done, p1: total });
  return total === 0 ? t("Nessun prodotto") : t("{p0} di {p1} acquistati", { p0: done, p1: total });
}

function ProgressBar({ done, total }: { done: number; total: number }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const share = total > 0 ? done / total : 0;
  return (
    <View role="progressbar" aria-label={t("Avanzamento: {p0} di {p1} acquistati", { p0: done, p1: total })} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}
      style={[styles.track, { backgroundColor: colors.surfaceVariant }]}>
      <View style={[styles.fill, { backgroundColor: colors.primary, transform: [{ scaleX: share }] } as ViewStyle, fillTransition]} />
    </View>
  );
}

type DetailProps = {
  list: SyncedList; items: readonly SyncedListItem[]; state: ListState; expense?: ExpenseRecord; remote: RemoteLists;
  categories: readonly Category[]; fundChoices: readonly FundChoice[]; canRegister: boolean;
  notify: Notify; defaultUnchecked: UncheckedMode; onBack: () => void; onEdit: () => void; onOpen: (id: string) => void;
};


function ListDetail({ list, items, state, expense, remote, categories, fundChoices, canRegister, notify, defaultUnchecked, onBack, onEdit, onOpen }: DetailProps) {
  const fundsShown = useFundsShown();
  const { t, formatAmount, formatDate, typedAmount, currency, currencyUnit } = useI18n();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const compact = useSizeClass() === 'compact';
  const textScale = useTextScale();
  const editable = state === 'active';
  const { done, total } = progress(items);
  const remaining = total - done;
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // "+ Prodotto" opens a row after the last product and it stays while it is used: several products are written one after the other.
  const [adding, setAdding] = useState(false);
  const newRow = useRef<ComponentRef<typeof View>>(null);
  const [query, setQuery] = useState('');
  const searched = useDeferredValue(query);
  const searching = searched.trim() !== '';
  // The new row closes: mounted again after the search, it would take the focus.
  const search = (value: string) => { setQuery(clipToLength(value, searchPolicy.maxQueryLength)); setAdding(false); };
  const [editingItem, setEditingItem] = useState<SyncedListItem | null>(null);
  const [copyWithoutCategory, setCopyWithoutCategory] = useState<boolean | null>(null);
  const [registering, setRegistering] = useState(false);
  const registration = useRef<{ id: string; pending: boolean } | null>(null);
  // The list's own choice (Modifica lista); lists saved before it follow the preferred mode.
  const unchecked = list.unchecked ?? defaultUnchecked;
  const automatic = list.total_mode === 'automatic';
  const [priceText, setPriceText] = useState('');
  const checkout = useMemo(() => automatic ? sumListPrices(items, unchecked) : null, [automatic, items, unchecked]);
  // With "In una nuova lista" only the ticked products are registered: the prices of the others would seem ignored (30 December,
  // on report), so the bar says how much the whole list is too, until everything is ticked.
  const whole = useMemo(() => automatic && unchecked === 'move' && remaining > 0 ? sumListPrices(items, 'include') : null, [automatic, items, unchecked, remaining]);
  // Blur queues the price write before a checkout click. Wait for the item snapshot
  // so registration uses the updated amount, including in Standard with IndexedDB.
  const invalidPrices = useRef(new Set<string>());
  const pendingPrices = useRef(new Map<string, number | null>());
  useEffect(() => {
    for (const [id, price] of pendingPrices.current) {
      const current = items.find((item) => item.id === id);
      if (!current || (current.price_minor ?? null) === price) pendingPrices.current.delete(id);
    }
    for (const id of invalidPrices.current) {
      if (!items.some((item) => item.id === id)) invalidPrices.current.delete(id);
    }
  }, [items]);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [totalText, setTotalText] = useState((list.total_minor === null ? '' : typedAmount(list.total_minor)));
  const [totalError, setTotalError] = useState<string | null>(null);
  const totalField = useRef<ComponentRef<typeof NativeInput>>(null);
  const [totalShown, setTotalShown] = useState(true);
  // Another device changed the total: show it, unless the field holds the same amount typed differently.
  useEffect(() => {
    if ((totalText.trim() === '' ? null : parseAmountMinor(totalText)) !== list.total_minor) setTotalText((list.total_minor === null ? '' : typedAmount(list.total_minor)));
  }, [list.total_minor]);
  const muted = { color: colors.onSurfaceVariant };

  const add = () => {
    const price = automatic && priceText.trim() ? parseNonnegativeAmountMinor(priceText) : undefined;
    const problem = itemNameError(name, total) ?? duplicateItemNameError(name, items)
      ?? (price === null ? "Importo non valido (es. 12,50)." : null);
    setNameError(problem);
    if (!problem && remote.addItem(list.id, name, price)) {
      setName('');
      setPriceText('');
      setAdding(true);
      (newRow.current as unknown as HTMLElement | null)?.querySelector('input')?.focus();
    }
  };
  // Save drafts on blur; registration stores the final total with the expense.
  const updateList = remote.updateList;
  const saveTotal = useCallback(() => {
    if (registration.current?.pending) return;
    const minor = totalText.trim() === '' ? null : parseAmountMinor(totalText);
    if (totalText.trim() !== '' && minor === null) { setTotalError("Importo non valido (es. 12,50)."); return; }
    setTotalError(null);
    if (minor !== list.total_minor) updateList(list, { total_minor: minor });
  }, [totalText, list, updateList]);
  const changeTotal = useCallback((value: string) => { setTotalText(value); setTotalError(null); }, []);
  // Stable for the memoised rows: ticking one product re-renders that row only (up to 500 products since 22 November; every
  // row re-rendered on each tick took ~1.6 s with the CPU slowed 4×, as on a mid-range phone).
  const updateItem = useRef(remote.updateItem);
  updateItem.current = remote.updateItem;
  const toggleItem = useCallback((item: SyncedListItem, checked: boolean) => updateItem.current(item, { checked }), []);
  const dropItem = useRef(remote.removeItem);
  dropItem.current = remote.removeItem;
  const removeItem = useCallback((item: SyncedListItem) => { dropItem.current(item); }, []);
  const saveItemPrice = useCallback((item: SyncedListItem, price: number | null, invalid: boolean) => {
    if (invalid) {
      invalidPrices.current.add(item.id);
      return false;
    }
    invalidPrices.current.delete(item.id);
    const queued = pendingPrices.current.get(item.id);
    const previous = queued === undefined ? item : { ...item, price_minor: queued };
    if ((previous.price_minor ?? null) === price && queued === undefined) return true;
    if (!updateItem.current(queued === price ? item : previous, { price_minor: price })) return false;
    pendingPrices.current.set(item.id, price);
    return true;
  }, []);
  // A long list is drawn progressively: the first rows at once, the rest in chunks, each in an interruptible transition after
  // the previous one has been painted. 500 rows in one go blocked a mid-range phone for about 4 s (CPU slowed 4×); lists up to
  // `firstRows` products are drawn whole, as before. The component is keyed by list, so each list starts again.
  const matches = useMemo(() => new Set(searchItems(items, searched)), [items, searched]);
  // A row with an invalid price stays during a search: hidden, it would lose what was typed and still stop the registration.
  const found = searching ? items.filter((item) => matches.has(item) || invalidPrices.current.has(item.id)) : items;
  const [shownRows, setShownRows] = useState(firstRows);
  useEffect(() => {
    if (shownRows >= items.length) return;
    const timer = setTimeout(() => startTransition(() => setShownRows((rows) => rows + rowsPerChunk)), 0);
    return () => clearTimeout(timer);
  }, [shownRows, items.length]);
  const shownItems = shownRows >= found.length ? found : found.slice(0, shownRows);
  const copy = (onlyUnchecked: boolean, selection?: {
    name: string; category_id: string; fund_id: string | null; unchecked: UncheckedMode; total_mode: ListTotalMode;
  }) => {
    const categoryId = selection?.category_id ?? categories.find((category) => category.id === list.category_id)?.id;
    if (!categoryId) {
      setCopyWithoutCategory(onlyUnchecked);
      return false;
    }
    const id = remote.createList(selection ?? {
      name: list.name, category_id: categoryId, fund_id: list.fund_id,
      ...(list.unchecked ? { unchecked: list.unchecked } : {}), ...(list.total_mode ? { total_mode: list.total_mode } : {}),
    }, { listId: list.id, onlyUnchecked });
    if (id) {
      notify(onlyUnchecked ? "Nuova lista creata con i prodotti non acquistati." : "Lista duplicata.");
      onOpen(id);
    }
    return id !== null;
  };
  const register = async () => {
    const item = items[0];
    if (!editable || !item || registration.current?.pending) return;
    if (automatic && invalidPrices.current.size > 0) {
      setRegisterError("Importo non valido (es. 12,50).");
      return;
    }
    if (!canRegister || (automatic && pendingPrices.current.size > 0)) { setRegisterError("Attendi la sincronizzazione prima di registrare la spesa."); return; }
    const categoryId = list.category_id ?? '';
    if (!categories.some((category) => category.id === categoryId)) {
      setRegisterError("Scegli una categoria in Modifica lista prima di registrare la spesa.");
      return;
    }
    if (checkout && (checkout.missing > 0 || checkout.included === 0)) {
      // The products to complete may be outside the search.
      setQuery('');
      setRegisterError(checkout.included === 0 ? "Spunta almeno un prodotto da registrare." : "Completa i prezzi dei prodotti da registrare.");
      return;
    }
    const activeFunds = fundChoices.filter(({ fund }) => !fund.archived).map(({ fund }) => fund);
    // With the funds hidden, an archived one is dropped: "Modifica lista" has no field to change it.
    const fundId = list.fund_id && (fundsShown || activeFunds.some((fund) => fund.id === list.fund_id)) ? list.fund_id : '';
    const result = validateDraft({ ...newDraft(), amount: checkout ? typedAmount(checkout.total) : totalText, description: list.name, categoryId, fundId }, categories, undefined, activeFunds, undefined, currency);
    if (!result.ok) {
      setTotalError(automatic ? null : result.errors.amount ?? null);
      // The field may have scrolled away: the focus brings it back, with its error.
      if (!automatic && result.errors.amount) totalField.current?.focus();
      setRegisterError((automatic && result.errors.amount) || (result.errors.fundId ? "Scegli un fondo disponibile in Modifica lista." : result.errors.description ?? null));
      return;
    }
    setTotalError(null);
    setRegisterError(null);
    const attempt = registration.current ?? { id: crypto.randomUUID(), pending: false };
    registration.current = attempt;
    attempt.pending = true;
    setRegistering(true);
    try {
      const saved = await remote.register(list, attempt.id, {
        ...result.data, list_id: list.id, list_items: unchecked === 'include' ? items.map((product) => product.name) : purchasedNames(items),
      }, item.id, unchecked);
      if (saved) {
        notify("Spesa registrata: la lista è stata archiviata.");
        if (unchecked === 'move' && remaining > 0) copy(true);
        else onBack();
      }
    } finally {
      attempt.pending = false;
      setRegistering(false);
    }
  };
  const remove = () => {
    const done = remote.removeList(list);
    if (done) { notify("Lista eliminata."); onBack(); }
    return done;
  };

  // Rendered within the tap, so the browser can open the on-screen keyboard. The search closes: it would hide the new product.
  const openAdd = () => {
    flushSync(() => { setQuery(''); setAdding(true); });
    (newRow.current as unknown as HTMLElement | null)?.querySelector('input')?.focus();
  };
  const bought = total === 0 ? t("Nessun prodotto") : t("{p0} di {p1} acquistati", { p0: done, p1: total });
  const writing = editable && (adding || items.length === 0);
  const priced = editable && total > 0;
  // The figure scrolled away: the top bar keeps the total in view.
  const typedTotal = parseAmountMinor(totalText);
  const amount = checkout ? formatAmount(checkout.total) : typedTotal === null ? null : formatAmount(typedTotal);
  const subtitle = !priced ? bought : totalShown ? undefined : amount === null ? bought : `${amount} • ${bought}`;
  const caption = whole ? t(checkout!.missing > 0 ? "Parziale, di {p0} in lista" : "di {p0} in lista", { p0: formatAmount(whole.total) })
    : t(checkout && checkout.missing > 0 ? "Totale parziale" : "Totale spesa");

  // Both labels take about 190 as designed and 130 of margins, icon and page: enlarged on a narrow phone, only "+" stays.
  const named = width - 130 >= 190 * textScale;
  const footer = editable && <Disclosure grow gentle appear={false} open={priced}><View style={styles.checkout}>
    {registerError && <HelperText type="error" accessibilityRole="alert">{t(registerError)}</HelperText>}
    <View style={styles.actions}>
      <Button mode="contained-tonal" accessibilityLabel={t("Aggiungi prodotto")} style={[styles.addAction, !named && styles.iconAction]} contentStyle={screenActionStyles.content} labelStyle={[screenActionStyles.label, named ? styles.addLabel : styles.noLabel]}
        icon={({ color }) => <SvgIcon shape={iconShapes.plus} size={22} color={color} />} onPress={openAdd}>{named ? t("Prodotto") : ''}</Button>
      <Button mode="contained" style={styles.registerAction} contentStyle={screenActionStyles.content} labelStyle={[screenActionStyles.label, styles.actionLabel]}
        loading={registering} disabled={registering} onPress={() => void register()}>{t("Registra spesa")}</Button>
    </View>
  </View></Disclosure>;

  return (
    <Portal><ScreenLayer label={list.name} title={list.name} backLabel={t("Torna alle liste")} onBack={onBack} onEscape={onBack} footer={footer} subtitle={subtitle}
      headerActions={<MoreMenu title={list.name} actions={[
        ...(editable ? [{ icon: iconShapes.pencil, label: t("Modifica lista"), onPress: onEdit }] : []),
        { icon: iconShapes.copy, label: t("Duplica lista"), onPress: () => { copy(false); } },
        { icon: iconShapes.trash, label: t("Elimina lista"), danger: true, onPress: () => setConfirmDelete(true) },
      ]} />}>
    <View style={styles.root}>
      {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}
      <Part open={priced}><ListTotal caption={caption} count={bought} onShown={setTotalShown}>
        {checkout ? <TotalFigure amount={formatAmount(checkout.total)} />
          : <TotalField field={totalField} value={totalText} error={totalError} onChange={changeTotal} onSave={saveTotal} onSubmit={() => void register()} />}
      </ListTotal></Part>
      <ProgressBar done={done} total={total} />

      {state !== 'active' && <View style={[styles.notice, { backgroundColor: colors.secondaryContainer }]}>
        <SvgIcon shape={state === 'registered' ? iconShapes.checkCircle : iconShapes.alert} size={20} color={colors.onSecondaryContainer} />
        <View style={styles.grow}>
          <Text variant="titleSmall" style={{ color: colors.onSecondaryContainer }}>
            {state === 'registered' && expense ? t("Registrata il {p0}: {p1}", { p0: formatDate(expense.expense_date), p1: formatAmount(expense.amount_minor) })
              : t("La spesa di questa lista non è più presente")}</Text>
          <Text variant="bodySmall" style={{ color: colors.onSecondaryContainer }}>
            {t("Lista archiviata: puoi consultarla o duplicarla per un nuovo acquisto.")}</Text>
        </View>

      </View>}

      <Part open={items.length === 0}><Text variant="bodyMedium" style={muted}>{editable ? t("La lista è vuota: aggiungi il primo prodotto.") : t("Nessun prodotto.")}</Text></Part>
      <Part open={items.length >= searchFrom || query !== ''}><SearchField label={t("Cerca prodotto")} value={query} onChange={search} /></Part>
      {searching && found.length === 0 && items.length > 0 && <EmptyNote icon={iconShapes.search} title={t("Nessun risultato.")} />}
      <View style={styles.products}>
        {/* The products as grouped glass rows (26 November, on request, after Morphe): each a card of its own, 3 apart. */}
        {(found.length > 0 || writing) && <View {...{ dataSet: { glassGroup: 'true' } }} style={styles.products}>
          {found.length > 0 && <View role="list" accessibilityLabel={t("Prodotti di {p0}", { p0: list.name })}>
            {shownItems.map((item) => (
              <ItemRow key={item.id} item={item} editable={editable} automatic={automatic} tight={automatic && compact} onToggle={toggleItem} onSavePrice={saveItemPrice} onEdit={setEditingItem} onRemove={removeItem} />
            ))}
          </View>}
          {writing && <NewItemRow row={newRow} name={name} price={automatic ? priceText : null} error={nameError} autoFocus={adding} closes={items.length > 0 && name.trim() === '' && priceText === ''} onAdd={add}
            onName={(value) => { setName(clipToLength(value, listPolicy.maxItemLength)); setNameError(null); }}
            onPrice={(value) => { setPriceText(value); setNameError(null); }}
            onLeave={() => { if (name.trim() === '' && priceText === '') { setAdding(false); setNameError(null); } }} />}
        </View>}
        {writing && <KeepInView row={newRow} count={shownItems.length} error={nameError} />}
        <FirstProductMotion row={newRow} empty={items.length === 0} />
      </View>

      {!editable && remaining > 0 && <View style={styles.start}>
        <Button mode="contained-tonal" onPress={() => copy(true)} icon={({ size, color }) => <SvgIcon shape={iconShapes.copy} size={size} color={color} />}>
          {remaining === 1 ? t("Nuova lista con 1 prodotto non acquistato") : t("Nuova lista con {p0} prodotti non acquistati", { p0: remaining })}</Button>
      </View>}

      {copyWithoutCategory !== null && <ListEditor record={list} copying categories={categories}
        fundChoices={fundChoices} defaultFundId="" defaultUnchecked={defaultUnchecked} defaultTotalMode="simple"
        close={() => setCopyWithoutCategory(null)}
        onSave={(name, category_id, fund_id, unchecked, total_mode) =>
          copy(copyWithoutCategory, { name, category_id, fund_id, unchecked, total_mode })} />}
      {editingItem && <ItemEditor item={editingItem} items={items} close={() => setEditingItem(null)}
        onSave={(next) => next === editingItem.name || remote.updateItem(editingItem, { name: next })} />}
      <DeleteDialog visible={confirmDelete} name={list.name} title={t("Eliminare la lista {p0}?", { p0: list.name })}
        description={state === 'registered' ? t("La spesa già registrata resta nella sezione Uscite con i suoi prodotti. L’operazione non può essere annullata.") : undefined}
        onDismiss={() => setConfirmDelete(false)} onConfirm={remove} />
    </View>
    </ScreenLayer></Portal>
  );
}

// The product just added, or the rows back after a search, push the new row down: it stays in view above the actions while writing. A component of its own, inside the
// screen: the Portal draws it after the effects of ListDetail have run, so there the new row would not be measured yet.
function KeepInView({ row, count, error }: { row: RefObject<ComponentRef<typeof View> | null>; count: number; error: string | null }) {
  useLayoutEffect(() => {
    const node = row.current as unknown as HTMLElement | null;
    if (node?.contains(document.activeElement)) node.scrollIntoView({ block: 'nearest' });
  }, [row, count, error]);
  // The total or the search opening above pushes the row down little by little: it is followed.
  useEffect(() => {
    const content = (row.current as unknown as HTMLElement | null)?.closest('[data-screen-scroll]')?.firstElementChild;
    if (!content || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      const node = row.current as unknown as HTMLElement | null;
      if (node?.contains(document.activeElement)) node.scrollIntoView({ block: 'nearest' });
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [row]);
  return null;
}

// A part of the open list that comes and goes with its products (the total, the note of an empty list, the search): it opens in height and
// what is below slides (2 January 2027, on request). The gap of the page is inside it, so nothing is left of it once closed.
function Part({ open, children }: { open: boolean; children: ReactNode }) {
  return <Disclosure grow gentle appear={false} open={open} style={styles.part}><View style={styles.partInner}>{children}</View></Disclosure>;
}

// From an empty list to one with products and back: the new row slides to its new place, over the first product that surfaces where it was.
// Transform and opacity only. Inside the screen like KeepInView, and after it, which measures the row at rest.
function FirstProductMotion({ row, empty }: { row: RefObject<ComponentRef<typeof View> | null>; empty: boolean }) {
  const animate = !useReducedMotion();
  const before = useRef<{ empty: boolean; node: HTMLElement | null; above: number }>({ empty, node: null, above: 0 });
  useLayoutEffect(() => {
    const node = row.current as unknown as HTMLElement | null;
    const list = node?.previousElementSibling as HTMLElement | null | undefined;
    const old = before.current;
    const above = list ? list.offsetHeight + groupGap : 0;
    before.current = { empty, node, above };
    if (!animate || !node || old.empty === empty || typeof node.animate !== 'function') return;
    const timing = { duration: gentle.enter, easing: bezier(gentle.easing) };
    if (!empty) list?.animate({ opacity: [0, 1] }, timing);
    // A row that was not there has no place to come from.
    if (old.node === node) node.animate({ transform: [`translateY(${old.above - above}px)`, 'none'] }, timing);
    else if (empty) node.animate({ opacity: [0, 1] }, timing);
  });
  return null;
}

// A shorter list is seen at a glance: no search.
const searchFrom = 6;
const firstRows = 50;
const rowsPerChunk = 100;

// One product of the checklist. Memoised on its fields (the store rebuilds the item objects at every snapshot), so a tick
// re-renders only the row that changed.
const ItemRow = memo(function ItemRow({ item, editable, automatic, tight, onToggle, onSavePrice, onEdit, onRemove }: {
  item: SyncedListItem; editable: boolean; automatic: boolean; tight: boolean; onToggle: (item: SyncedListItem, checked: boolean) => boolean; onEdit: (item: SyncedListItem) => void; onRemove: (item: SyncedListItem) => void;
  onSavePrice: (item: SyncedListItem, price: number | null, invalid: boolean) => boolean;
}) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  // The tick shows at once: the store's snapshot comes back only after the write (in Standard an IndexedDB transaction with strict
  // durability, tens of ms or more), so the box looked unresponsive (28 November, on report). Dropped when the snapshot arrives
  // or when the write is refused.
  const [pending, setPending] = useState<boolean | null>(null);
  useEffect(() => setPending(null), [item.checked]);
  const checked = pending ?? item.checked;
  const toggle = () => { const next = !checked; setPending(next); if (!onToggle(item, next)) setPending(null); };
  return (
    <View role="listitem" style={styles.itemRow}>
      {/* The box and the name are one target that ticks; pencil and trash at the end (31 December, on request, back from 30 December). */}
      <StateLayerPressable layerColor={colors.onSurface} disabled={!editable} accessibilityRole="checkbox" aria-checked={checked}
        aria-disabled={!editable || undefined} accessibilityLabel={item.name} style={styles.tick} onPress={toggle}>
        <View style={styles.check}><View style={[styles.box, checked ? { backgroundColor: colors.primary, borderColor: colors.primary } : { borderColor: colors.onSurfaceVariant }, !editable && styles.dim]}>
          {checked && <SvgIcon shape={iconShapes.check} size={16} color={colors.onPrimary} />}
        </View></View>
        <Text variant="bodyLarge" style={[styles.itemName, checked && { color: colors.onSurfaceVariant, textDecorationLine: 'line-through' }]}>{item.name}</Text>
      </StateLayerPressable>
      {automatic && (editable ? <InlineItemPrice item={item} onSave={onSavePrice} />
        : item.price_minor != null && <Text variant="bodyMedium" style={[styles.readOnlyPrice, { color: colors.onSurfaceVariant }]}>{formatAmount(item.price_minor)}</Text>)}
      {editable && <View style={[styles.itemActions, tight && styles.tightActions]}>
        <StateLayerPressable layerColor={colors.onSurface} radius={radius.pill} accessibilityRole="button" accessibilityLabel={t("Modifica {p0}", { p0: item.name })} style={[styles.itemAction, tight && styles.tightAction]} onPress={() => onEdit(item)}>
          <SvgIcon shape={iconShapes.pencil} size={22} color={colors.onSurfaceVariant} /></StateLayerPressable>
        <StateLayerPressable layerColor={colors.error} radius={radius.pill} accessibilityRole="button" accessibilityLabel={t("Elimina {p0}", { p0: item.name })} style={[styles.itemAction, tight && styles.tightAction]} onPress={() => onRemove(item)}>
          <SvgIcon shape={iconShapes.trash} size={22} color={colors.onSurfaceVariant} /></StateLayerPressable>
      </View>}
    </View>
  );
}, (a, b) => a.editable === b.editable && a.automatic === b.automatic && a.tight === b.tight && a.onToggle === b.onToggle && a.onEdit === b.onEdit && a.onRemove === b.onRemove && a.onSavePrice === b.onSavePrice
  && a.item.id === b.item.id && a.item.name === b.item.name && a.item.checked === b.item.checked && a.item.price_minor === b.item.price_minor
  && a.item.list_id === b.item.list_id && a.item.position === b.item.position);
function InlineItemPrice({ item, onSave }: {
  item: SyncedListItem; onSave: (item: SyncedListItem, price: number | null, invalid: boolean) => boolean;
}) {
  const { t, typedAmount, currencyUnit } = useI18n();
  const price = item.price_minor ?? null;
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const save = () => {
    if (draft === null) return;
    const minor = draft.trim() ? parseNonnegativeAmountMinor(draft) : null;
    const invalid = draft.trim() !== '' && minor === null;
    setError(invalid);
    if (onSave(item, minor, invalid)) setDraft(null);
  };
  const text = draft ?? (price === null ? '' : typedAmount(price));
  return <View style={styles.inlinePrice}>
    <PriceChip value={text} error={error} label={t("Prezzo di {p0} ({p1})", { p0: item.name, p1: currencyUnit })}
      onChange={(value) => { setDraft(value); setError(false); }} onBlur={save} />
    {error && <HelperText type="error" accessibilityRole="alert">{t("Importo non valido (es. 12,50).")}</HelperText>}
  </View>;
}

const styles = StyleSheet.create({
  // Same rhythm as Fondi.
  overview: { width: '100%', gap: spacing.lg },
  root: { width: '100%', gap: spacing.lg },
  products: { gap: groupGap },
  part: { marginBottom: -spacing.lg },
  partInner: { paddingBottom: spacing.lg },
  // List cards of the glass language: one group, 3 apart (GlobalStyle, `data-glass-item`).
  list: { gap: groupGap },
  loading: { alignItems: 'center', padding: spacing.xxl },
  // The box of the grouped rows (dialog corner, level-1 fill, 1 px outline), like the fund cards (user's request, 27 November).
  cardBox: { borderRadius: radius.group, overflow: 'hidden' },
  card: { padding: spacing.lg, gap: spacing.md },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, minWidth: 0 },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  start: { alignSelf: 'flex-start' },
  // "Elimina le liste archiviate" as wide as the section on phones (user's request, 26 November).
  full: { alignSelf: 'stretch' },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', width: '100%', borderRadius: radius.pill, transformOrigin: 'left center' } as ViewStyle,
  notice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, borderRadius: radius.pill, paddingVertical: spacing.md, paddingHorizontal: spacing.xl },
  inlinePrice: { width: 104 + spacing.md },
  itemRow: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  // Flush with the card on every side: the card clips the hover layer to its own corners (26 November, on request).
  tick: { flex: 1, minWidth: 0, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', borderRadius: 0 },
  check: { width: 52, alignItems: 'center' },
  itemName: { flex: 1, minWidth: 0, paddingVertical: spacing.sm, paddingRight: spacing.sm },
  itemActions: { flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.sm },
  // Beside a price on a phone: side by side, so that the name keeps about a third of the row.
  tightActions: { gap: 0, marginLeft: -spacing.sm, paddingRight: spacing.xs },
  tightAction: { width: 40 },
  itemAction: { width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  readOnlyPrice: { paddingRight: spacing.lg },
  box: { width: 20, height: 20, borderRadius: 4, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.6 },
  checkout: { gap: spacing.xs },
  // Two connected halves, always in view (31 December, on request, instead of a pill with the total inside).
  actions: { flexDirection: 'row', gap: groupGap },
  // Half the height, not `radius.pill`: next to 999 the browser scales the inner corners down to nothing.
  addAction: { flexGrow: 2, borderRadius: layout.controlHeight / 2, borderTopRightRadius: radius.groupInner, borderBottomRightRadius: radius.groupInner },
  iconAction: { flexGrow: 0, minWidth: layout.controlHeight },
  registerAction: { flexGrow: 3, borderRadius: layout.controlHeight / 2, borderTopLeftRadius: radius.groupInner, borderBottomLeftRadius: radius.groupInner },
  actionLabel: { marginHorizontal: spacing.md },
  // 8 between the icon and the label (Paper pulls the label 16 over the icon).
  addLabel: { marginLeft: spacing.xl, marginRight: spacing.lg },
  noLabel: { marginLeft: spacing.lg, marginRight: spacing.lg, width: 0 },
});
