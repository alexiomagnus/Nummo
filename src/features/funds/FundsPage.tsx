import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { glassSurface } from '../../theme/theme';
import { StyleSheet, View } from 'react-native';
import { HelperText, Text, useTheme } from 'react-native-paper';
import { Button, CancelButton, ConfirmButton } from '../../components/Button';
import { DialogFrame, dialogFrameStyles } from '../../components/DialogFrame';
import { AddCard } from '../../components/AddCard';
import { EmptyNote } from '../../components/EmptyNote';
import { QuietToggle } from '../../components/ActionList';
import { PageHeader } from '../../components/PageHeader';
import { Reveal } from '../../components/Reveal';
import { SelectField } from '../../components/SelectField';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import type { Notify } from '../../components/SnackbarHost';
import { SnowPile } from '../../components/SnowPile';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { parseSyncedExpense, type SyncedExpense, type SyncedFund } from '../../domain/firestore';
import {
  addMonths, balanceSettled, firstOverviewMonth, fundInUse, fundTransactions, hasBalanceData, monthOf, monthOverview, unassignedExpenses,
  type FundCash, type FundMonth, type Movement, type MovementKind,
} from '../../domain/funds';
import type { ExpenseRecord } from '../../domain/contract';
import { useI18n } from '../../i18n/I18nProvider';
import { groupGap, radius, spacing } from '../../theme/tokens';
import { useSizeClass } from '../../theme/useSizeClass';
import { BudgetMeter } from './BudgetMeter';
import { FundAvatar } from './FundAvatar';
import { FundDetail, fundCardId } from './FundDetail';
import { FundEditor } from './FundEditor';
import type { FundEntryActions } from './FundTransactions';
import { MovementDialog } from './MovementDialog';
import { MovementsSection } from './MovementsSection';
import type { RemoteFunds } from './useRemoteFunds';

type Props = {
  remote: RemoteFunds;
  expenses: readonly ExpenseRecord[];
  // The expenses and the owner's share of the shared ones, and the money those moved beyond it (sharedExpense.ts).
  spending: readonly ExpenseRecord[]; cash: readonly FundCash[]; sharedReady: boolean;
  today: string;
  // Writes need a complete, confirmed view of the data (online, nothing pending, not from cache).
  canWrite: boolean;
  defaultFundId: string;
  onFundArchived: (id: string) => void;
  notify: Notify;
  // Display preference (Settings → Features): offers the archived funds.
  showArchivedFunds: boolean;
  // What opens from a transaction of a fund, besides its incomes and transfers, changed here.
  entryActions: Omit<FundEntryActions, 'onEditMovement'>;
};

export const FundsPage = memo(FundsPageView);

function FundsPageView({ remote, expenses, spending, cash, sharedReady, today, canWrite, defaultFundId, onFundArchived, notify, showArchivedFunds, entryActions }: Props) {
  const { t, formatAmount, currency } = useI18n();
  const { colors } = useTheme();
  const compact = useSizeClass() === 'compact';
  const [month, setMonth] = useState(monthOf(today));
  const [editing, setEditing] = useState<SyncedFund | 'new' | null>(null);
  const [moving, setMoving] = useState<{ kind: MovementKind; to?: string; record?: Movement } | null>(null);
  // Kept while the panel closes; `request` gives each opening a new form.
  const [assigning, setAssigning] = useState<{ request: number; open: boolean } | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  // The fund whose screen is open (FundDetail), by ID: it follows the month shown and closes if the fund is deleted.
  const [detailId, setDetailId] = useState<string | null>(null);
  const { funds, movements } = remote;
  const sources = useMemo(() => ({ funds, movements, expenses: spending, cash }), [funds, movements, spending, cash]);
  // A fund with expenses (subscriptions too) or movements is never deleted (it is archived): the delete dialog says why, with
  // "Chiudi" only (22 November, user's request). Checked again at the confirmation on the latest data (the dialog keeps the
  // action seen when it opened, so a ref).
  const usageText = (fundId: string, archived = false): string | undefined => {
    // A shared expense is in both lists, a settlement only in the cash: counted once.
    const spent = new Set([...spending, ...cash].filter((e) => e.fund_id === fundId).map((e) => e.id)).size;
    const moved = movements.filter((m) => m.to_fund_id === fundId || m.from_fund_id === fundId).length;
    if (spent + moved === 0) return undefined;
    const parts = [spent ? (spent === 1 ? t("1 spesa") : t("{p0} spese", { p0: spent })) : '', moved ? (moved === 1 ? t("1 movimento") : t("{p0} movimenti", { p0: moved })) : ''].filter(Boolean);
    const users = parts.length === 2 ? t("{p0} e {p1}", { p0: parts[0] ?? '', p1: parts[1] ?? '' }) : parts[0] ?? '';
    return archived ? t("Lo usano {p0}, quindi non si può eliminare: resta archiviato.", { p0: users })
      : t("Lo usano {p0}, quindi non si può eliminare. Se non ti serve più, archivialo dalla sua scheda.", { p0: users });
  };
  const latestSources = useRef({ sources, sharedReady });
  latestSources.current = { sources, sharedReady };
  const removeIfUnused = async (fund: SyncedFund) => {
    // Not deleted either while the shared expenses are unknown: one of them may use it.
    if (!latestSources.current.sharedReady || fundInUse(fund.id, latestSources.current.sources)) { notify("Il fondo è in uso: non è stato eliminato.", 'error'); return false; }
    const done = await remote.removeFund(fund);
    if (done) notify("Fondo eliminato.");
    return done;
  };
  const overview = useMemo(() => monthOverview(sources, month, today), [sources, month, today]);
  const active = overview.funds.filter((item) => !item.fund.archived);
  const archived = overview.funds.filter((item) => item.fund.archived);
  const activeFunds = funds.filter((fund) => !fund.archived);
  // Money is added to, or taken from, the funds that keep a balance (a recharge, an initial balance or movements); the others are
  // plain spending groups, but any active fund can receive a transfer (1 January 2027, on request), and keeps a balance from then on. The same funds show their balance on the card (1 January 2027, on request).
  const balanceFunds = useMemo(() => new Set(funds.filter((fund) => hasBalanceData(fund, movements)).map((fund) => fund.id)), [funds, movements]);
  const movableFunds = activeFunds.filter((fund) => balanceFunds.has(fund.id));
  const balances = useMemo(() => new Map(overview.funds.map((item) => [item.fund.id, item.balance])), [overview]);
  const orphans = useMemo(() => unassignedExpenses(expenses, funds), [expenses, funds]);
  // Only saved expenses can be given a fund: the shares paid by others, which have none yet, are not among them.
  const orphansSpent = useMemo(() => monthOverview({ funds: [], movements: [], expenses: orphans }, month, today).unassigned.spent, [orphans, month, today]);
  // Earliest month with data (first fund start or oldest expense), up to one year ahead (forecasts only).
  const first = useMemo(() => firstOverviewMonth(funds, spending, today), [funds, spending, today]);
  const last = addMonths(monthOf(today), 12);
  const muted = { color: colors.onSurfaceVariant };
  const transactions = useMemo(() => detailId ? fundTransactions(sources, detailId, today) : [], [sources, detailId, today]);
  const detail = detailId ? overview.funds.find((item) => item.fund.id === detailId) ?? null : null;
  useEffect(() => { if (detailId && !detail) setDetailId(null); }, [detailId, detail]);

  const removeMovement = async (movement: Movement) => {
    const done = await remote.removeMovement(movement);
    if (done) notify(movement.kind === 'transfer' ? "Trasferimento eliminato." : "Entrata eliminata.");
    return done;
  };
  const detailActions = useMemo<FundEntryActions>(() => ({ ...entryActions, onEditMovement: (id) => {
    const record = movements.find((movement) => movement.id === id);
    if (record) setMoving({ kind: record.kind, record });
  } }), [entryActions, movements]);
  // The funds of the movement being changed stay among the choices, archived ones too.
  const withOwn = (list: readonly SyncedFund[], own: string | null | undefined) => own && !list.some((fund) => fund.id === own) ? [...list, ...funds.filter((fund) => fund.id === own)] : list;

  const archive = async (fund: SyncedFund, value: boolean) => {
    const { id: _id, created_at: _c, revision: _r, updated_at: _u, ...data } = fund;
    if (await remote.updateFund(fund, { ...data, archived: value })) {
      if (value) onFundArchived(fund.id);
      notify(value ? "Fondo archiviato." : "Fondo ripristinato.");
    }
  };

  return (
    <View style={styles.root}>
      <PageHeader title={t("Fondi")} />
      {remote.error && <HelperText type="error" accessibilityRole="alert">{t(remote.error)}</HelperText>}
      {/* No fund, or every fund archived (24 December, on request): said first, under the title. */}
      {remote.ready && active.length === 0 && (funds.length === 0
        ? <EmptyNote icon={iconShapes.wallet} title={t("Nessun fondo")}
          text={t("Dividi il denaro in fondi, come casa o vacanze, e assegna le spese a ciascuno. Sono facoltativi.")} />
        : <EmptyNote icon={iconShapes.wallet} title={t("Nessun fondo attivo")}
          text={showArchivedFunds ? t("Crea un fondo o ripristinane uno archiviato.") : t("Crea un fondo per assegnargli le spese.")} />)}
      {/* One pill with the two actions (26 December, on request, chosen among six drawings); short visible labels, complete accessible names. */}
      {movableFunds.length > 0 && <View style={[styles.actions, glassSurface(colors), !compact && styles.actionsWide]}>
        <PillAction side={activeFunds.length > 1 ? 'left' : undefined} icon={(currency === 'EUR' ? iconShapes.euro : iconShapes.wallet)} label={t("Aggiungi")} accessibilityLabel={t("Aggiungi denaro")} disabled={!canWrite} onPress={() => setMoving({ kind: 'income' })} />
        {activeFunds.length > 1 && <>
          <View style={[styles.actionsDivider, { backgroundColor: colors.outlineVariant }]} />
          <PillAction side="right" icon={iconShapes.swap} label={t("Trasferisci")} disabled={!canWrite} onPress={() => setMoving({ kind: 'transfer' })} />
        </>}
      </View>}
      {!canWrite && <Text variant="bodySmall" style={muted}>{t("Le modifiche ai fondi richiedono la connessione e dati sincronizzati.")}</Text>}

      {funds.length > 0 && orphans.length > 0 && <View style={[styles.notice, glassSurface(colors)]}>
        <View style={styles.noticeText}>
          <Text variant="titleSmall">{orphans.length === 1 ? t("Una spesa senza fondo") : t("{p0} spese senza fondo", { p0: orphans.length })}</Text>
          <Text variant="bodyMedium" style={muted}>{t("Restano valide. Nel mese in corso: {p0}.", { p0: formatAmount(orphansSpent) })}</Text>
        </View>
        <Button mode="outlined" disabled={!canWrite || activeFunds.length === 0} onPress={() => setAssigning((last) => ({ request: (last?.request ?? 0) + 1, open: true }))}>{t("Assegna a un fondo")}</Button>
      </View>}

      {active.length > 0 && <Text variant="titleMedium" accessibilityRole="header" aria-level={2} style={styles.listTitle}>{t("I tuoi fondi")}</Text>}
      {/* Until the funds are loaded the card would stand alone and then jump under them. */}
      {(remote.ready || remote.error || active.length > 0) && <View><View role="list" accessibilityLabel={t("Fondi")} style={styles.list}>
        {active.map((item) => <FundCard key={item.fund.id} item={item} isDefault={item.fund.id === defaultFundId} hasBalance={balanceFunds.has(item.fund.id)} onOpen={setDetailId} />)}
        <AddCard label={t("Nuovo fondo")} disabled={!canWrite} onPress={() => setEditing('new')} />
      </View>
        {/* On the first card of the page, "Nuovo fondo" when there is no other. */}
        <SnowPile radius={radius.group} />
      </View>}

      {showArchivedFunds && archived.length > 0 && <View style={styles.list}>
        <QuietToggle open={showArchived} title={t("Fondi archiviati ({p0})", { p0: archived.length })} onPress={() => setShowArchived(!showArchived)} />
        {showArchived && <Reveal role="list" accessibilityLabel={t("Fondi archiviati")} style={styles.list}>
          {archived.map((item) => <FundCard key={item.fund.id} item={item} isDefault={false} hasBalance={balanceFunds.has(item.fund.id)} onOpen={setDetailId} />)}
        </Reveal>}
      </View>}

      {/* The month's incomes and transfers, each deletable (27 November, on request). */}
      {funds.length > 0 && <MovementsSection all={movements} funds={funds} canWrite={canWrite}
        onRemove={removeMovement} />}

      {/* A way to divide the income (25 December, on request): only a tip, no fund is created and nothing is calculated from it. */}

      {/* Before the editors: opened from the fund's screen, their screens mount later and stay above it. */}
      {detail && <FundDetail item={detail} funds={funds} transactions={transactions} entryActions={detailActions} month={month} first={first} last={last} currentMonth={monthOf(today)} onMonthChange={setMonth} isDefault={detail.fund.id === defaultFundId} hasBalance={balanceFunds.has(detail.fund.id)}
        canWrite={canWrite} onClose={() => { setDetailId(null); setMonth(monthOf(today)); }}
        onEdit={() => setEditing(detail.fund as SyncedFund)}
        onArchive={(value) => void archive(detail.fund as SyncedFund, value)}
        remove={{ blocked: usageText(detail.fund.id, true),
          title: usageText(detail.fund.id) ? t("Il fondo {p0} è in uso", { p0: detail.fund.name }) : t("Eliminare il fondo {p0}?", { p0: detail.fund.name }),
          description: t("Il fondo non ha spese collegate. L’operazione non può essere annullata."), onDelete: () => removeIfUnused(detail.fund as SyncedFund) }} />}
      {editing && <FundEditor record={editing === 'new' ? undefined : editing} funds={funds} ready={canWrite} error={remote.error} settled={editing !== 'new' && balanceSettled(editing, movements, today)}
        onSave={async (data) => {
          const saved = editing === 'new' ? await remote.createFund(data) : await remote.updateFund(editing, data);
          if (saved) notify(editing === 'new' ? "Fondo creato." : "Fondo aggiornato.");
          return saved;
        }} close={() => { setEditing(null); remote.clearError(); }}
        remove={editing === 'new' ? undefined : { blocked: usageText(editing.id), onDelete: () => removeIfUnused(editing) }} />}
      {moving && <MovementDialog record={moving.record} funds={withOwn(moving.kind === 'transfer' ? activeFunds : movableFunds, moving.record?.to_fund_id)} sources={withOwn(movableFunds, moving.record?.from_fund_id)} balances={balances} holding={balanceFunds} kind={moving.kind} to={moving.to} ready={canWrite} error={remote.error}
        onSave={async (id, data) => {
          const saved = moving.record ? await remote.updateMovement(moving.record, data) : await remote.createMovement(id, data);
          if (saved) notify(moving.record ? (data.kind === 'transfer' ? "Trasferimento aggiornato." : "Entrata aggiornata.") : data.kind === 'transfer' ? "Trasferimento registrato." : "Entrata registrata.");
          return saved;
        }} onDelete={moving.record && (async () => { const done = await removeMovement(moving.record!); if (done) setMoving(null); return done; })}
        close={() => { setMoving(null); remote.clearError(); }} />}
      {assigning && <AssignDialog key={assigning.request} visible={assigning.open} funds={activeFunds} orphans={orphans} ready={canWrite} error={remote.error} defaultFundId={defaultFundId}
        onAssign={async (fundId) => {
          const records = orphans.map((record) => parseSyncedExpense(record)).filter((r): r is SyncedExpense => r !== null);
          const saved = await remote.assignFund(records, fundId);
          if (saved) notify("Spese assegnate al fondo.");
          return saved;
        }} close={() => { setAssigning((last) => last && { ...last, open: false }); remote.clearError(); }} />}
    </View>
  );
}

// Half of the pill of actions, or all of it when there is one. A half is round only on its outer side, so that its state layer
// and focus ring fill the shape up to the divider.
function PillAction({ side, icon, label, accessibilityLabel = label, disabled, onPress }: { side?: 'left' | 'right'; icon: string; label: string; accessibilityLabel?: string; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <StateLayerPressable layerColor={colors.onSurface} accessibilityRole="button" aria-haspopup="dialog" accessibilityLabel={accessibilityLabel}
      disabled={disabled} onPress={onPress} style={[styles.action, side !== 'right' && roundLeft, side !== 'left' && roundRight]}>
      <SvgIcon shape={icon} size={20} color={colors.primary} />
      <Text variant="titleMedium" numberOfLines={1} style={styles.shrink}>{label}</Text>
    </StateLayerPressable>
  );
}

// A fund's card: avatar, name, the money in it today (the month's spending for a fund that holds none) and the budget;
// a tap opens its screen (FundDetail, 23 November, on request),
// where the month's summary and the actions are. Archived funds open theirs too (Ripristina, Elimina).
function FundCard({ item, isDefault, hasBalance, onOpen }: { item: FundMonth; isDefault: boolean; hasBalance: boolean; onOpen: (id: string) => void }) {
  const { t, formatAmount } = useI18n();
  const { colors } = useTheme();
  const { fund } = item;
  const muted = { color: colors.onSurfaceVariant };
  const forecast = item.kind === 'future';
  const spentNow = forecast ? item.forecastSpent : item.spent;
  const amount = hasBalance ? item.balance : spentNow;
  const caption = hasBalance ? t("saldo") : forecast ? t("previsti") : t("speso nel mese");
  return (
    <View role="listitem" nativeID={fundCardId(fund.id)} {...{ dataSet: { glassItem: 'true' } }} style={[styles.card, glassSurface(colors)]}>
      <StateLayerPressable onPress={() => onOpen(fund.id)} accessibilityRole="button" aria-haspopup="dialog" layerColor={colors.onSurface}
        accessibilityLabel={t("Apri i dettagli di {p0}, {p1}", { p0: fund.name, p1: fund.archived ? t("Archiviato") : `${formatAmount(amount)} ${caption}` })}
        style={styles.cardPress}>
        <View style={styles.cardHeader}>
          <FundAvatar fund={fund} />
          <View style={styles.grow}>
            <View style={styles.nameRow}>
              <Text variant="titleMedium" numberOfLines={2} style={styles.shrink}>{fund.name}</Text>
              {isDefault && <View style={[styles.badge, { backgroundColor: colors.secondaryContainer }]}>
                <SvgIcon shape={iconShapes.star} size={14} color={colors.onSecondaryContainer} />
                <Text variant="labelSmall" style={{ color: colors.onSecondaryContainer }}>{t("Preferito")}</Text>
              </View>}
            </View>
            {fund.archived && <Text variant="bodySmall" style={muted}>{t("Archiviato")}</Text>}
          </View>
          {!fund.archived && <View style={styles.balance}>
            <Text variant="titleLarge" style={[styles.number, hasBalance && amount < 0 && { color: colors.error }]}>{formatAmount(amount)}</Text>
            <Text variant="labelSmall" style={muted}>{caption}</Text>
          </View>}
          <SvgIcon shape={iconShapes.chevronRight} size={24} color={colors.onSurfaceVariant} />
        </View>
        {!fund.archived && item.budget !== null && <BudgetMeter label={t("Budget di {p0}", { p0: fund.name })}
          used={item.used} budget={item.budget} state={item.state} forecast={forecast} />}
      </StateLayerPressable>
    </View>
  );
}

// In the small centred panel of the change of mode (24 December, on request; it was a full screen).
function AssignDialog({ visible, funds, orphans, ready, error, defaultFundId, onAssign, close }: {
  visible: boolean;  funds: readonly SyncedFund[]; orphans: readonly ExpenseRecord[]; ready: boolean; error: string | null; defaultFundId: string;
  onAssign: (fundId: string) => Promise<boolean>; close: () => void;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [fundId, setFundId] = useState(funds.some((f) => f.id === defaultFundId) ? defaultFundId : funds[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  // The assigned expenses leave `orphans` before the panel has closed: its text keeps the count it was opened with.
  const [count, setCount] = useState({ all: 0, series: 0 });
  const series = orphans.filter((e) => e.recurrence !== null).length;
  if (visible && !busy && (count.all !== orphans.length || count.series !== series)) setCount({ all: orphans.length, series });
  return (
    <DialogFrame visible={visible} role="dialog" title={t("Assegna le spese senza fondo")} onDismiss={() => { if (!busy) close(); }} actions={<>
      <CancelButton style={dialogFrameStyles.equal} disabled={busy} onPress={close}>{t("Annulla")}</CancelButton>
      <ConfirmButton style={dialogFrameStyles.equal} disabled={busy || !ready || !fundId} loading={busy} onPress={async () => {
        setBusy(true);
        try { if (await onAssign(fundId)) close(); } finally { setBusy(false); }
      }}>{t("Assegna")}</ConfirmButton>
    </>}>
      <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{count.all === 1
        ? t("1 spesa registrata senza fondo verrà assegnata al fondo scelto. Importo, data e categoria non cambiano.")
        : t("{p0} spese registrate senza fondo (di cui {p1} ricorrenti) verranno assegnate al fondo scelto. Importi, date e categorie non cambiano.", { p0: count.all, p1: count.series })}</Text>
      <SelectField panel whole label={t("Fondo")} value={fundId} disabled={busy || !ready} onChange={setFundId}
        options={funds.map((fund) => ({ value: fund.id, label: fund.name, icon: <FundAvatar fund={fund} size={24} /> }))} />
      <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{t("Puoi sempre cambiare il fondo di una singola spesa dalla sua modifica.")}</Text>
      {error && <HelperText type="error" accessibilityRole="alert">{t(error)}</HelperText>}
    </DialogFrame>
  );
}

// Plain objects, not StyleSheet: the inline corners of StateLayerPressable win over a class.
const roundLeft = { borderTopLeftRadius: radius.pill, borderBottomLeftRadius: radius.pill };
const roundRight = { borderTopRightRadius: radius.pill, borderBottomRightRadius: radius.pill };

const styles = StyleSheet.create({
  root: { width: '100%', gap: spacing.lg },
  actions: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill },
  // From 600 dp not as wide as the page.
  actionsWide: { width: '100%', maxWidth: 420 },
  actionsDivider: { width: 1, height: 28 },
  action: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  notice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, borderRadius: radius.pill, paddingVertical: spacing.lg, paddingHorizontal: spacing.xl },
  // Under this width the button goes below the text (large system text).
  noticeText: { flexGrow: 1, flexShrink: 1, flexBasis: 144, minWidth: 0 },
  // Fund cards of the glass language: one group, 3 apart (GlobalStyle, `data-glass-item`).
  list: { gap: groupGap },
  // Heading above the fund cards, as written; the root's gap is wider than the title needs to its cards.
  // 12 above the cards: room for the snow (SnowPile).
  listTitle: { paddingHorizontal: spacing.sm, marginBottom: -spacing.xs },
  // The same box as the grouped rows of the other pages (ListGroup: dialog corner, level-1 fill, 1 px outline), so the cards and
  // "Tutte le operazioni" read as one family (user's request, 27 November).
  card: { borderRadius: radius.group, overflow: 'hidden' },
  cardPress: { padding: spacing.lg, gap: spacing.md },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  balance: { alignItems: 'flex-end', flexShrink: 0 },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  number: { fontVariant: ['tabular-nums'] },
});
