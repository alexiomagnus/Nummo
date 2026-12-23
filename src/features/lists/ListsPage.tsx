import { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AmountInput } from '../../components/AmountInput';
import { glassSurface } from '../../theme/theme';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { ActivityIndicator, HelperText, IconButton, Portal, Text, TextInput, useTheme } from 'react-native-paper';
import { Button, compactIconPadding, DangerButton } from '../../components/Button';
import { screenActionStyles } from '../../components/screenActions';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { DeleteAction, DeleteDialog } from '../../components/DeleteAction';
import { PageHeader } from '../../components/PageHeader';
import { QuietToggle } from '../../components/ActionList';
import { Reveal } from '../../components/Reveal';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { leadingIcon } from '../../components/FieldIcon';
import type { Category } from '../../domain/category';
import { clipToLength, listPolicy } from '../../domain/policy';
import type { ExpenseRecord } from '../../domain/contract';
import { amountInputFits, newDraft, parseAmountMinor, parseNonnegativeAmountMinor, validateDraft } from '../../domain/expense';
import type { SyncedList, SyncedListItem } from '../../domain/firestore';
import { duplicateItemNameError, itemNameError, listState, progress, purchasedNames, sumListPrices, type ListState, type ListTotalMode, type UncheckedMode } from '../../domain/shoppingList';
import { useI18n } from '../../i18n/I18nProvider';
import { transition } from '../../theme/motion';
import { groupGap, inputOutline, layout, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import type { FundChoice } from '../funds/FundField';
import { ItemEditor, ListEditor } from './ListDialogs';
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
  notify: (message: string) => void;
  // Display preference (Settings → Features): without it the archived lists are not offered at all.
  showArchivedLists: boolean;
  // Preferred mode for the products left unticked (Settings → Funzionalità), the starting point of a new list.
  defaultUnchecked: UncheckedMode;
  defaultTotalMode: ListTotalMode;
};

const fillTransition = transition(['transform'], 400);

// «Liste della spesa»: overview of the lists (active first, archived on demand) or one list as a checklist.
// The page draws its own header, so the open list's name is the page title.
export const ListsPage = memo(ListsPageView);

function ListsPageView({ remote, categories, defaultCategoryId, expenses, fundChoices, defaultFundId, canRegister, notify, showArchivedLists, defaultUnchecked, defaultTotalMode }: Props) {
  const { t } = useI18n();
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
  const sorted = useMemo(() => [...remote.lists].sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)), [remote.lists]);
  const active = sorted.filter((l) => l.expense_id === null);
  const archived = sorted.filter((l) => l.expense_id !== null);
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
    return (
      <View key={list.id} nativeID={listCardId(list.id)} role="listitem" {...{ dataSet: { glassItem: 'true' } }} style={[styles.cardBox, glassSurface(colors)]}>
        <StateLayerPressable layerColor={colors.onSurface} onPress={() => setOpenId(list.id)} accessibilityRole="button"
          accessibilityLabel={t("Apri {p0}, {p1} di {p2} acquistati", { p0: list.name, p1: done, p2: total })}
          style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={[styles.avatar, { backgroundColor: state === 'active' ? colors.secondaryContainer : colors.surfaceVariant }]}>
              {category?.icon ? <CategoryGlyph icon={category.icon} size={22} color={colors.onSecondaryContainer} />
                : <SvgIcon shape={state === 'active' ? iconShapes.checklist : iconShapes.archive} size={22} color={colors.onSecondaryContainer} />}
            </View>
            <View style={styles.grow}>
              <Text variant="titleMedium" numberOfLines={2}>{list.name}</Text>
              <Text variant="bodySmall" style={muted}>{stateText(t, state, done, total)}</Text>
            </View>
            <SvgIcon shape={iconShapes.chevronRight} size={24} color={colors.onSurfaceVariant} />
          </View>
          {state === 'active' && <ProgressBar done={done} total={total} />}
        </StateLayerPressable>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      {/* The new-list action shares the title row («Nuova lista» at every size since 22 November, balanced compact padding on phones); the title wraps
          before the button shrinks, so nothing overflows at 320 px. */}
      <PageHeader title={t("Liste")} style={styles.overviewHeader} action={
        <Button mode="contained" compact={compact} style={styles.headerButton} contentStyle={compact ? [compactIconPadding.roomy.content, styles.headerButtonContent] : styles.headerButtonContent}
          labelStyle={compact ? [compactIconPadding.roomy.label, styles.headerButtonLabel] : styles.headerButtonLabel} onPress={newList} accessibilityLabel={t("Nuova lista")}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.plus} size={size} color={color} />}>{t("Nuova lista")}</Button>} />
      {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}
      {!remote.ready && !remote.error && <View style={styles.loading}><ActivityIndicator accessibilityLabel={t("Caricamento delle liste")} /></View>}
      {remote.ready && remote.lists.length === 0 && <View style={[styles.empty, glassSurface(colors)]}>
        <SvgIcon shape={iconShapes.checklist} size={32} color={colors.primary} />
        <Text variant="titleMedium">{t("Nessuna lista")}</Text>
        <Text variant="bodyMedium" style={muted}>{t("Prepara la lista prima di uscire, spunta i prodotti mentre fai la spesa e registra il totale come una sola spesa.")}</Text>
        <Button mode="contained-tonal" onPress={newList} icon={({ size, color }) => <SvgIcon shape={iconShapes.plus} size={size} color={color} />}>{t("Crea la prima lista")}</Button>
      </View>}
      {active.length > 0 && <View role="list" accessibilityLabel={t("Liste attive")} style={styles.list}>{active.map(card)}</View>}
      {remote.ready && remote.lists.length > 0 && active.length === 0 && <View role="status" style={styles.noneActive}>
        {/* No card (23 December, on request): a note on the page, not one more list. */}
        <View style={[styles.noneActiveIcon, { backgroundColor: colors.secondaryContainer }]}>
          <SvgIcon shape={iconShapes.checklist} size={28} color={colors.onSecondaryContainer} />
        </View>
        <Text variant="titleMedium" style={[muted, styles.noneActiveText]}>{t("Nessuna lista attiva.")}</Text>
      </View>}
      {showArchivedLists && archived.length > 0 && <View style={styles.list}>
        <QuietToggle open={showArchived} title={t("Liste archiviate ({p0})", { p0: archived.length })} onPress={() => setShowArchived(!showArchived)} />
        {showArchived && <Reveal role="list" accessibilityLabel={t("Liste archiviate")} style={styles.list}>{archived.map(card)}</Reveal>}
        {/* All the archived lists at once (user's request, 22 November); their expenses stay in Spese with the products. */}
        {showArchived && <DangerButton style={[compact ? styles.full : styles.start, styles.archivedDelete]}
          icon={({ size, color }) => <SvgIcon shape={iconShapes.trash} size={size} color={color} />} onPress={() => setConfirmArchived(true)}>
          {t("Elimina le liste archiviate")}</DangerButton>}
      </View>}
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
      {open && <Portal><ScreenLayer key={open.id} label={open.name} title={open.name}
        backLabel={t("Torna alle liste")} onBack={() => setOpenId(null)} onEscape={() => setOpenId(null)}>
        <ListDetail key={open.id} list={open} items={openItems} state={listState(open, expenseIds)} remote={remote} categories={categories}
          expense={open.expense_id ? expenses.find((e) => e.id === open.expense_id) : undefined}
          fundChoices={fundChoices} canRegister={canRegister} notify={notify} defaultUnchecked={defaultUnchecked}
          onBack={() => setOpenId(null)} onEdit={() => setEditing(open)} onOpen={setOpenId} />
      </ScreenLayer></Portal>}
</View>
  );
}

function stateText(t: ReturnType<typeof useI18n>["t"], state: ListState, done: number, total: number) {
  if (state === 'detached') return t("Archiviata · spesa non più presente");
  if (state === 'registered') return t("Registrata · {p0} di {p1} acquistati", { p0: done, p1: total });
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
  notify: (message: string) => void; defaultUnchecked: UncheckedMode; onBack: () => void; onEdit: () => void; onOpen: (id: string) => void;
};

const typedTotal = (minor: number | null) => minor === null ? '' : `${Math.floor(minor / 100)},${String(minor % 100).padStart(2, '0')}`;

function ListDetail({ list, items, state, expense, remote, categories, fundChoices, canRegister, notify, defaultUnchecked, onBack, onEdit, onOpen }: DetailProps) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  const sizeClass = useSizeClass();
  const compact = sizeClass === 'compact';
  const editable = state === 'active';
  const { done, total } = progress(items);
  const remaining = total - done;
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<SyncedListItem | null>(null);
  const [copyWithoutCategory, setCopyWithoutCategory] = useState<boolean | null>(null);
  const [registering, setRegistering] = useState(false);
  const registration = useRef<{ id: string; pending: boolean } | null>(null);
  // The list's own choice (Modifica lista); lists saved before it follow the preferred mode.
  const unchecked = list.unchecked ?? defaultUnchecked;
  const automatic = list.total_mode === 'automatic';
  const [priceText, setPriceText] = useState('');
  const checkout = useMemo(() => automatic ? sumListPrices(items, unchecked) : null, [automatic, items, unchecked]);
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
  const [totalText, setTotalText] = useState(typedTotal(list.total_minor));
  const [totalError, setTotalError] = useState<string | null>(null);
  // Another device changed the total: show it, unless the field holds the same amount typed differently.
  useEffect(() => {
    if ((totalText.trim() === '' ? null : parseAmountMinor(totalText)) !== list.total_minor) setTotalText(typedTotal(list.total_minor));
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
    }
  };
  const addButton = <Button mode="contained-tonal" compact={sizeClass === 'medium'}
    style={compact ? styles.fullWidthAction : styles.addInlineButton} contentStyle={compact ? styles.addContent : undefined}
    icon={compact ? undefined : ({ size, color }) => <SvgIcon shape={iconShapes.plus} size={size} color={color} />}
    onPress={add}>{t("Aggiungi")}</Button>;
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
  const removeItem = useRef(remote.removeItem);
  removeItem.current = remote.removeItem;
  const deleteItem = useCallback((item: SyncedListItem) => { removeItem.current(item); }, []);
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
  const [shownRows, setShownRows] = useState(firstRows);
  useEffect(() => {
    if (shownRows >= items.length) return;
    const timer = setTimeout(() => startTransition(() => setShownRows((rows) => rows + rowsPerChunk)), 0);
    return () => clearTimeout(timer);
  }, [shownRows, items.length]);
  const shownItems = shownRows >= items.length ? items : items.slice(0, shownRows);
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
      setRegisterError(checkout.included === 0 ? "Spunta almeno un prodotto da registrare." : "Completa i prezzi dei prodotti da registrare.");
      return;
    }
    const activeFunds = fundChoices.filter(({ fund }) => !fund.archived).map(({ fund }) => fund);
    const fundId = list.fund_id ?? '';
    const result = validateDraft({ ...newDraft(), amount: checkout ? typedTotal(checkout.total) : totalText, description: list.name, categoryId, fundId }, categories, undefined, activeFunds);
    if (!result.ok) {
      setTotalError(automatic ? null : result.errors.amount ?? null);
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

  return (
    <View style={styles.root}>
      {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}

      {/* Progress and list actions share one row, so a long name never pushes the actions off a phone screen. */}
      <View style={styles.summary}>
        <View style={styles.summaryRow}>
          <Text variant="titleSmall" aria-live="polite" style={styles.grow}>{total === 0 ? t("Nessun prodotto") : t("{p0} di {p1} acquistati", { p0: done, p1: total })}</Text>
          <View style={styles.headerActions}>
            {editable && <IconButton style={styles.iconButton} accessibilityLabel={t("Modifica {p0}", { p0: list.name })} onPress={onEdit}
              icon={({ size, color }) => <SvgIcon shape={iconShapes.pencil} size={size} color={color} />} />}
            <IconButton style={styles.iconButton} accessibilityLabel={t("Duplica {p0}", { p0: list.name })} onPress={() => copy(false)}
              icon={({ size, color }) => <SvgIcon shape={iconShapes.copy} size={size} color={color} />} />
            <DeleteAction name={list.name} title={t("Eliminare la lista {p0}?", { p0: list.name })}
              description={state === 'registered' ? t("La spesa già registrata resta nella sezione Uscite con i suoi prodotti. L’operazione non può essere annullata.") : undefined}
              onDelete={remove} />
          </View>
        </View>
        <ProgressBar done={done} total={total} />
      </View>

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

      {editable && <View style={styles.addForm}>
        <View style={styles.addRow}>
          <TextInput outlineStyle={inputOutline} mode="outlined" label={t("Aggiungi prodotto")} value={name} style={styles.grow}
            onChangeText={(value) => { setName(clipToLength(value, listPolicy.maxItemLength)); setNameError(null); }} onSubmitEditing={add} blurOnSubmit={false} returnKeyType="done" enterKeyHint="done"
            error={Boolean(nameError)} accessibilityLabel={t("Nome del prodotto da aggiungere")} left={leadingIcon(iconShapes.plus)} />
          {automatic && <AmountInput outlineStyle={inputOutline} mode="outlined" label={t("Prezzo (€)")} accessibilityLabel={t("Prezzo (€)")} value={priceText} style={styles.priceInput}
            onChangeText={(value) => { if (amountInputFits(value)) { setPriceText(value); setNameError(null); } }} onSubmitEditing={add} blurOnSubmit={false} returnKeyType="done" enterKeyHint="done" />}
          {!compact && addButton}
        </View>
        {nameError && <HelperText type="error" accessibilityRole="alert">{t(nameError)}</HelperText>}
        {compact && addButton}
      </View>}

      {items.length === 0 ? <Text variant="bodyMedium" style={muted}>{editable ? t("La lista è vuota: aggiungi il primo prodotto.") : t("Nessun prodotto.")}</Text>
        // The products as grouped glass rows (26 November, on request, after Morphe): each a card of its own, 3 apart.
        : <View {...{ dataSet: { glassGroup: 'true' } }}><View role="list" accessibilityLabel={t("Prodotti di {p0}", { p0: list.name })}>
          {shownItems.map((item) => (
            <ItemRow key={item.id} item={item} editable={editable} automatic={automatic} onToggle={toggleItem} onSavePrice={saveItemPrice} onEdit={setEditingItem} onDelete={deleteItem} />
          ))}
        </View></View>}

      {editable && total > 0 && <View style={styles.checkout}>
        {registerError && <HelperText type="error" accessibilityRole="alert">{t(registerError)}</HelperText>}
        {checkout ? <Text variant="titleMedium" aria-live="polite">
          {t(checkout.missing > 0 ? "Totale spesa parziale: {p0}" : "Totale spesa: {p0}", { p0: formatAmount(checkout.total) })}
        </Text> : <ListTotalField value={totalText} error={totalError} onChange={changeTotal} onSave={saveTotal} onSubmit={register} />}
        <View {...{ dataSet: { formActions: 'true' } }}>
          <Button mode="contained" style={screenActionStyles.button} contentStyle={screenActionStyles.content} labelStyle={screenActionStyles.label}
            loading={registering} disabled={registering} onPress={() => void register()}>{t("Registra spesa")}</Button>
        </View>
      </View>}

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

    </View>
  );
}

const firstRows = 50;
const rowsPerChunk = 100;

// One product of the checklist. Memoised on its fields (the store rebuilds the item objects at every snapshot), so a tick
// re-renders only the row that changed.
const ItemRow = memo(function ItemRow({ item, editable, automatic, onToggle, onSavePrice, onEdit, onDelete }: {
  item: SyncedListItem; editable: boolean; automatic: boolean; onToggle: (item: SyncedListItem, checked: boolean) => boolean; onEdit: (item: SyncedListItem) => void;
  onSavePrice: (item: SyncedListItem, price: number | null, invalid: boolean) => boolean; onDelete: (item: SyncedListItem) => void;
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
    <View role="listitem" style={[styles.itemRow, automatic && styles.itemRowPriced]}>
      <StateLayerPressable layerColor={colors.onSurface} disabled={!editable} accessibilityRole="checkbox" aria-checked={checked}
        aria-disabled={!editable || undefined} accessibilityLabel={item.name} style={[styles.check, automatic && styles.checkPriced]} onPress={toggle}>
        <View style={[styles.box, checked ? { backgroundColor: colors.primary, borderColor: colors.primary } : { borderColor: colors.onSurfaceVariant }, !editable && styles.dim]}>
          {checked && <SvgIcon shape={iconShapes.check} size={16} color={colors.onPrimary} />}
        </View>
        <Text variant="bodyLarge" style={[styles.grow, checked && { color: colors.onSurfaceVariant, textDecorationLine: 'line-through' }]}>{item.name}</Text>
      </StateLayerPressable>
      <View style={styles.itemEnd}>
        {automatic && editable ? <InlineItemPrice item={item} onSave={onSavePrice} /> : automatic && item.price_minor != null && <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{formatAmount(item.price_minor)}</Text>}
        {/* Deletes at once, without a confirmation, as «Elimina» did in the product's dialog (23 December, on request: trash beside the pencil). */}
        {editable && <View style={styles.itemActions}>
          <IconButton style={styles.itemAction} accessibilityLabel={t("Modifica {p0}", { p0: item.name })} onPress={() => onEdit(item)} icon={pencilIcon} />
          <IconButton style={styles.itemAction} accessibilityLabel={t("Elimina {p0}", { p0: item.name })} onPress={() => onDelete(item)} icon={trashIcon} />
        </View>}
      </View>
    </View>
  );
}, (a, b) => a.editable === b.editable && a.automatic === b.automatic && a.onToggle === b.onToggle && a.onEdit === b.onEdit && a.onDelete === b.onDelete && a.onSavePrice === b.onSavePrice
  && a.item.id === b.item.id && a.item.name === b.item.name && a.item.checked === b.item.checked && a.item.price_minor === b.item.price_minor
  && a.item.list_id === b.item.list_id && a.item.position === b.item.position);
const pencilIcon = ({ size, color }: { size: number; color: string }) => <SvgIcon shape={iconShapes.pencil} size={size} color={color} />;
const trashIcon = ({ size, color }: { size: number; color: string }) => <SvgIcon shape={iconShapes.trash} size={size} color={color} />;

function InlineItemPrice({ item, onSave }: {
  item: SyncedListItem; onSave: (item: SyncedListItem, price: number | null, invalid: boolean) => boolean;
}) {
  const { t } = useI18n();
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
  const { colors } = useTheme();
  return <View style={styles.inlinePrice}>
    <View style={styles.inlineAmountRow}>
      <AmountInput dense mode="flat" value={draft ?? typedTotal(price)} style={styles.inlineAmount}
        contentStyle={styles.inlineAmountText} underlineColor="transparent" activeUnderlineColor={colors.primary}
        placeholder="—" accessibilityLabel={t("Prezzo di {p0} (€)", { p0: item.name })} error={error} selectTextOnFocus
        onChangeText={(value) => { if (amountInputFits(value)) { setDraft(value); setError(false); } }}
        onBlur={save} blurOnSubmit returnKeyType="done" enterKeyHint="done" />
      <Text variant="bodyMedium" aria-hidden style={{ color: colors.onSurfaceVariant }}>€</Text>
    </View>
    {error && <HelperText type="error" accessibilityRole="alert">{t("Importo non valido (es. 12,50).")}</HelperText>}
  </View>;
}

function ListTotalField({ value, error, onChange, onSave, onSubmit }: {
  value: string; error: string | null; onChange: (value: string) => void; onSave: () => void; onSubmit: () => Promise<void>;
}) {
  const { t } = useI18n();
  return <View>
    <AmountInput outlineStyle={inputOutline} mode="outlined" label={t("Totale spesa")} value={value} inputMode="decimal"
      placeholder="0,00" error={Boolean(error)} left={leadingIcon(iconShapes.euro)} accessibilityLabel={t("Totale spesa in euro, facoltativo")}
      onChangeText={(next) => { if (amountInputFits(next)) onChange(next); }} onBlur={onSave} onSubmitEditing={() => void onSubmit()} blurOnSubmit={false} returnKeyType="done" enterKeyHint="done" />
    {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
  </View>;
}

const styles = StyleSheet.create({
  root: { width: '100%', gap: layout.sectionGap },
  // List cards of the glass language: one group, 3 apart (GlobalStyle, `data-glass-item`).
  list: { gap: groupGap },
  loading: { alignItems: 'center', padding: spacing.xxl },
  empty: { borderRadius: radius.group, padding: spacing.xl, gap: spacing.sm, alignItems: 'flex-start' },
  // The box of the grouped rows (dialog corner, level-1 fill, 1 px outline), like the fund cards (user's request, 27 November).
  cardBox: { borderRadius: radius.group, overflow: 'hidden' },
  card: { padding: spacing.lg, gap: spacing.md },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  noneActive: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl },
  noneActiveIcon: { width: 56, height: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  noneActiveText: { textAlign: 'center' },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, minWidth: 0 },
  start: { alignSelf: 'flex-start' },
  // «Elimina le liste archiviate» as wide as the section on phones (user's request, 26 November).
  full: { alignSelf: 'stretch' },
  // Room between the last archived card and the red button (27 November, on request: they touched).
  archivedDelete: { marginTop: spacing.md },
  // Title and lists are one block: `lg` between them instead of the page's section gap.
  overviewHeader: { marginBottom: spacing.lg - layout.sectionGap },
  headerButton: { flexShrink: 0 },
  // A little larger than the standard button (every width): 52 dp, 15/600 label (between the standard 48 dp and «Salva»).
  headerButtonContent: { minHeight: layout.minTouch },
  headerButtonLabel: { fontSize: 15, fontWeight: '600', letterSpacing: 0.1 },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', width: '100%', borderRadius: radius.pill, transformOrigin: 'left center' } as ViewStyle,
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginRight: -spacing.xs },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  summary: { gap: spacing.sm },
  notice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, borderRadius: radius.card, padding: spacing.lg },
  addForm: { gap: spacing.sm },
  fullWidthAction: { alignSelf: 'stretch', height: layout.fieldBoxHeight },
  addInlineButton: { alignSelf: 'center', marginTop: 6, flexShrink: 0 },
  priceInput: { flex: 0.6, minWidth: 0 },
  inlinePrice: { width: 104 },
  inlineAmountRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  inlineAmount: { flex: 1, minWidth: 0, height: layout.minTouch, backgroundColor: 'transparent' },
  inlineAmountText: { paddingHorizontal: spacing.xs, fontSize: 14, textAlign: 'right', fontVariant: ['tabular-nums'] },
  addRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  addContent: { height: '100%' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 56 },
  // Flush with its card on the left, top and bottom (the card clips the hover layer to its own corners: 26 November, on request,
  // a rounded pill a few pixels inside the card did not follow its outline); the pencil button closes it on the right.
  check: { flex: 1, minWidth: 0, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.minTouch, paddingLeft: spacing.lg, paddingRight: spacing.sm, paddingVertical: spacing.sm },
  box: { width: 20, height: 20, borderRadius: 4, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.6 },
  iconButton: { margin: 0, width: layout.minTouch, height: layout.minTouch, borderRadius: 8 },
  // The pencil and the trash of a product row, like its check on the left: flush with the card on the right, top and bottom, square, so the card's
  // own corners clip the mouse's hover layer and it follows the outline (27 November, on request; it was a rounded square inside).
  // Price and actions stay together. In a detailed list on a narrow phone they go under the name, which would otherwise break
  // letter by letter (from 390 dp everything fits on one line).
  itemEnd: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: spacing.xs, marginLeft: 'auto' },
  itemRowPriced: { flexWrap: 'wrap' },
  checkPriced: { minWidth: 140 },
  itemActions: { flexDirection: 'row', alignSelf: 'stretch', flexShrink: 0 },
  itemAction: { margin: 0, width: layout.minTouch, height: 'auto', alignSelf: 'stretch', borderRadius: 0 },
  checkout: { gap: spacing.sm },
});
