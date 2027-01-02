import { useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { ActionRow, ListGroup, PlainRow } from '../../components/ActionList';
import { Button } from '../../components/Button';
import { DeleteAction } from '../../components/DeleteAction';
import { ScreenLayer } from '../../components/ScreenLayer';
import { ScreenActionsContext } from '../../components/screenActions';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { addMonths, fundOutgoing, spentInTotal, type Fund, type FundEntry, type FundMonth } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { glassSurface, positiveColor } from '../../theme/theme';
import { groupGap, layout, radius, spacing } from '../../theme/tokens';
import { PrimaryAction, detailActions, outlinedActionContent } from '../history/DetailScreen';
import { useReducedMotion, useSizeClass } from '../../theme/useSizeClass';
import { heroIconSpring } from '../../theme/containerTransform';
import { springEasing } from '../../theme/themeTransition';
import { BudgetMeter } from './BudgetMeter';
import { FundAvatar } from './FundAvatar';
import { FundTransactions, type FundEntryActions } from './FundTransactions';

// Screen of one fund (23 November, on request: "fai diventare schermi anche le schede dei fondi"), in place of the summary
// opened inside the card and of the card's own buttons. The same screen layer as the expenses (components/ScreenLayer.tsx):
// it slides up from the bottom and back down. The month starts as the current one and changes with the arrows on this screen; the
// amount on top is everything that left the fund, transfers included; pressed, it opens its division (1 January 2027, on request). Every
// transaction of the fund is on a screen of its own (FundTransactions); the balance is on the card in Fondi.

// DOM id of each fund card (FundsPage), a stable hook for checks in the browser.
export const fundCardId = (id: string) => `fund-card-${id}`;

export type FundDetailProps = {
  item: FundMonth;
  // Every fund, for the names in the transfers, and every transaction of this one up to today, newest first.
  funds: readonly Fund[];
  transactions: readonly FundEntry[];
  entryActions: FundEntryActions;
  // The month shown (YYYY-MM) and its bounds: the arrows live here, the Fondi page always shows the current month.
  month: string;
  first: string;
  last: string;
  currentMonth: string;
  onMonthChange: (month: string) => void;
  isDefault: boolean;
  // The fund holds money (opening balance, monthly recharge or a transfer, `hasBalanceData`): only then the month has its incomes and "Bilancio del mese"; the
  // others, spending only, have "Speso in totale" (2 January 2027, on request).
  hasBalance: boolean;
  canWrite: boolean;
  onClose: () => void;
  onEdit: () => void;
  onArchive: (archived: boolean) => void;
  // Only for archived funds (active ones are deleted from their edit screen).
  remove: { blocked?: string; title: string; description: string; onDelete: () => Promise<boolean> };
};

export function FundDetail(props: FundDetailProps) {
  const { t } = useI18n();
  const { fund } = props.item;
  const actionsRef = useRef<ComponentRef<typeof View>>(null);
  // "Modifica" and "Archivia" stay pinned under the scroll area, so they never need a scroll to be reached (user's request, 29 November).
  return <Portal><ScreenLayer key={fund.id} label={t("Dettagli di {p0}", { p0: fund.name })}
    backLabel={t("Torna ai fondi")} onBack={props.onClose} onEscape={props.onClose} footer={<FundActions {...props} actionsRef={actionsRef} />}>
    <FundContent {...props} actionsRef={actionsRef} />
  </ScreenLayer></Portal>;
}

function FundActions({ item, canWrite, onEdit, onArchive, remove, actionsRef }: FundDetailProps & { actionsRef: { current: ComponentRef<typeof View> | null } }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { fund } = item;
  return (
    <ScreenActionsContext.Provider value>
      <View style={styles.actions}>
        <View ref={actionsRef} style={detailActions.line}>
        {fund.archived ? <>
          <PrimaryAction label={t("Ripristina")} icon={iconShapes.archive} onPress={() => onArchive(false)} style={detailActions.part} />
          <View style={detailActions.part}><DeleteAction labeled disabled={!canWrite} name={fund.name} blocked={remove.blocked} title={remove.title} description={remove.description}
            onDelete={remove.onDelete} /></View>
        </> : <>
          <PrimaryAction label={t("Modifica")} accessibilityLabel={t("Modifica {p0}", { p0: fund.name })} icon={iconShapes.pencil} onPress={onEdit} style={detailActions.part} />
          {/* "Aggiungi denaro" is no longer here (user's request, 25 November): money is added from the page's "Aggiungi". */}
          <View style={[styles.row, detailActions.part]}>
            <Button mode="outlined" disabled={!canWrite} style={styles.half} contentStyle={outlinedActionContent} onPress={() => onArchive(true)}
              icon={({ size, color }) => <SvgIcon shape={iconShapes.archive} size={size} color={color} />}>{t("Archivia")}</Button>
          </View>
        </>}
        </View>
        {!canWrite && <Text variant="bodySmall" style={[{ color: colors.onSurfaceVariant }, styles.center]}>{t("Le modifiche ai fondi richiedono la connessione e dati sincronizzati.")}</Text>}
      </View>
    </ScreenActionsContext.Provider>
  );
}

function FundContent({ item, funds, transactions, entryActions, canWrite, onEdit, month, first, last, currentMonth, onMonthChange, isDefault, hasBalance, actionsRef }: FundDetailProps & { actionsRef: { current: ComponentRef<typeof View> | null } }) {
  const { t, formatAmount, formatDate } = useI18n();
  const { colors } = useTheme();
  // Archiving or restoring changes the screen in place (the "Archiviato" mark, the actions): a soft transition instead of a jump (user's
  // request, 25 November): the avatar settles from a little smaller, the marks and the new actions come in from below, on the spring of
  // the detail icons. Nothing at the opening, nothing with reduced motion.
  const reduced = useReducedMotion();
  const avatarRef = useRef<ComponentRef<typeof View>>(null);
  const marksRef = useRef<ComponentRef<typeof View>>(null);
  const wasArchived = useRef(item.fund.archived);
  useLayoutEffect(() => {
    if (wasArchived.current === item.fund.archived) return undefined;
    wasArchived.current = item.fund.archived;
    if (reduced) return undefined;
    const spring = springEasing(heroIconSpring);
    const easing = typeof CSS !== 'undefined' && CSS.supports?.('animation-timing-function', 'linear(0, 1)') ? spring.easing : 'cubic-bezier(0.2, 0, 0, 1)';
    const fade = { duration: 220, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'backwards' as const };
    const node = (ref: { current: unknown }) => { const element = ref.current as HTMLElement | null; return element && typeof element.animate === 'function' ? element : null; };
    const moves: Animation[] = [];
    const avatar = node(avatarRef);
    if (avatar) moves.push(avatar.animate({ transform: ['scale(0.82) rotate(-8deg)', 'scale(1) rotate(0deg)'] }, { duration: spring.duration, easing }));
    const marks = node(marksRef);
    if (marks) moves.push(marks.animate({ transform: ['translateY(8px) scale(0.9)', 'none'] }, { duration: spring.duration, delay: 60, easing, fill: 'backwards' }),
      marks.animate({ opacity: [0, 1] }, { ...fade, delay: 60 }));
    const actions = node(actionsRef);
    if (actions) moves.push(actions.animate({ transform: ['translateY(16px)', 'none'] }, { duration: spring.duration, delay: 120, easing, fill: 'backwards' }),
      actions.animate({ opacity: [0, 1] }, { ...fade, delay: 120 }));
    return () => moves.forEach((move) => move.cancel());
  }, [item.fund.archived, reduced]);
  const wide = useSizeClass() !== 'compact';
  const { fund } = item;
  const forecast = item.kind === 'future';
  const spentNow = forecast ? item.forecastSpent : item.spent;
  const out = fundOutgoing(item);
  const [divided, setDivided] = useState(false);
  const [listed, setListed] = useState(false);
  const muted = { color: colors.onSurfaceVariant };
  const positive = positiveColor(colors);
  const name = formatDate(`${month}-01`, { month: 'long', year: 'numeric' });
  // Italian: "ad aprile", "ad agosto".
  const vowel = name.startsWith('a');
  const heading = forecast ? (vowel ? t("Uscite previste ad {p0}", { p0: name }) : t("Uscite previste a {p0}", { p0: name })) : vowel ? t("Uscite ad {p0}", { p0: name }) : t("Uscite a {p0}", { p0: name });
  // Only the entries with an amount: money in "+" in green, money out "−" in the text colour (the amount on top is already their total).
  const row = (label: string, value: number, tone: 'in' | 'out', shape: string, accent = false): ReactNode => value === 0 ? null : (
    <View key={label} style={styles.line} role="listitem" aria-label={`${label}: ${tone === 'in' ? '+' : '−'}${formatAmount(value)}`}>
      <View style={[styles.tile, { backgroundColor: accent ? colors.tertiaryContainer : colors.secondaryContainer }]}>
        <SvgIcon shape={shape} size={22} color={accent ? colors.onTertiaryContainer : colors.onSecondaryContainer} />
      </View>
      <Text variant="bodyLarge" style={styles.grow}>{label}</Text>
      <Text variant="bodyLarge" style={[styles.number, styles.strong, tone === 'in' && { color: positive }]}>{tone === 'in' ? '+' : '−'}{formatAmount(value)}</Text>
    </View>
  );
  const outgoing = [
    row(t("Spese"), item.singles, 'out', iconShapes.receipt),
    row(t("Abbonamenti"), item.subscriptions, 'out', iconShapes.sync, true),
    row(t("Trasferimenti inviati"), item.transfersOut, 'out', iconShapes.swap),
    row(t("Anticipi e rimborsi dati"), item.sharedOut, 'out', iconShapes.users),
  ].filter(Boolean);
  const incoming = [
    // The opening balance only counts in the month the fund starts.
    row(t("Saldo iniziale"), item.initial, 'in', iconShapes.wallet),
    row(t("Entrata"), item.income, 'in', iconShapes.plus),
    // The month's recharge: received or still due within the month (forecast for future months).
    row(t("Ricarica mensile"), item.recharges + item.forecastRecharges, 'in', iconShapes.sync, true),
    row(t("Trasferimenti ricevuti"), item.transfersIn, 'in', iconShapes.swap),
    row(t("Rimborsi ricevuti"), item.sharedIn, 'in', iconShapes.users),
  ].filter(Boolean);
  // What came in this month minus what went out; a loss reads red. Only for a fund with money, and not when it would repeat the amount on top.
  const received = item.initial + item.income + item.recharges + item.forecastRecharges + item.transfersIn + item.sharedIn;
  const net = received - out;
  const sign = net < 0 ? '−' : net > 0 ? '+' : '';
  const spentAlways = hasBalance ? null : spentInTotal(transactions);
  const netLabel = t("Bilancio del mese");
  const ink = { color: colors.onPrimaryContainer };
  const arrow = (shape: string, label: string, by: number, disabled: boolean) => <IconButton size={24} style={styles.arrow} disabled={disabled} iconColor={colors.onPrimaryContainer}
    accessibilityLabel={label} onPress={() => onMonthChange(addMonths(month, by))} icon={({ size, color }) => <SvgIcon shape={shape} size={size} color={color} />} />;
  const lined = (rows: readonly ReactNode[]) => rows.map((entry, index) => <View key={index} style={index > 0 && [styles.divider, { borderTopColor: colors.outlineVariant }]}>{entry}</View>);
  const total = <>
    <Text variant="titleSmall" style={[ink, styles.strong]}>{heading}</Text>
    <View style={styles.total}>
      <Text variant={wide ? 'displaySmall' : 'headlineLarge'} style={[ink, styles.amount, styles.shrink]}>{formatAmount(out)}</Text>
      {out > 0 && <SvgIcon shape={divided ? iconShapes.chevronUp : iconShapes.chevronDown} size={24} color={colors.onPrimaryContainer} />}
    </View>
  </>;
  const showDivision = divided || outgoing.length === 0;
  // One card, like the head of Uscite (26 December, on request, chosen among six drawings): in colour the fund with the month's arrows and what left
  // it, under it where the money went (once pressed) and the budget. Entries at zero are left out; what came in follows in a card of its own.
  return <View style={styles.page}>
    <View style={styles.parts}>
      <View style={[styles.head, !showDivision && item.budget === null && styles.last, { backgroundColor: colors.primaryContainer }]}>
        <View style={styles.title}>
          <View ref={avatarRef}><FundAvatar fund={fund} size={wide ? 56 : 44} /></View>
          <Text variant="titleLarge" accessibilityRole="header" aria-level={1} style={[styles.grow, styles.strong, !wide && styles.namePhone, ink]}>{fund.name}</Text>
          <View style={styles.arrows}>
            {arrow(iconShapes.chevronLeft, t("Mese precedente"), -1, month <= first)}
            {arrow(iconShapes.chevronRight, t("Mese successivo"), 1, month >= last)}
          </View>
        </View>
        {(isDefault || fund.archived) && <View ref={marksRef} style={styles.marks}>
          {isDefault && <View style={[styles.badge, { backgroundColor: colors.secondaryContainer }]}>
            <SvgIcon shape={iconShapes.star} size={16} color={colors.onSecondaryContainer} />
            <Text variant="labelMedium" style={{ color: colors.onSecondaryContainer }}>{t("Preferito")}</Text>
          </View>}
          {fund.archived && <View style={[styles.badge, { backgroundColor: colors.surfaceVariant }]}>
            <SvgIcon shape={iconShapes.archive} size={16} color={colors.onSurfaceVariant} />
            <Text variant="labelMedium" style={{ color: colors.onSurfaceVariant }}>{t("Archiviato")}</Text>
          </View>}
        </View>}
        <View style={styles.month}>
          <View role="group" aria-live="polite" aria-label={`${heading}: ${formatAmount(out)}`} style={styles.grow}>
            {out > 0 ? <StateLayerPressable layerColor={colors.onPrimaryContainer} radius={radius.input} accessibilityRole="button" aria-expanded={divided}
              accessibilityLabel={`${heading}: ${formatAmount(out)}`} onPress={() => setDivided(!divided)} style={styles.press}>{total}</StateLayerPressable> : total}
          </View>
          {month !== currentMonth && <StateLayerPressable layerColor={colors.onPrimaryContainer} radius={radius.input} accessibilityRole="button" onPress={() => onMonthChange(currentMonth)} style={styles.today}>
            <Text variant="titleMedium" style={ink}>{t("Oggi")}</Text>
          </StateLayerPressable>}
        </View>
      </View>
      {showDivision && <View role={outgoing.length > 0 ? 'list' : undefined} aria-label={outgoing.length > 0 ? t("Uscite") : undefined} style={[styles.part, item.budget === null && styles.last, glassSurface(colors)]}>
        {outgoing.length > 0 ? lined(outgoing) : <Text variant="bodyMedium" style={[styles.none, muted]}>{t("Nessuna uscita")}</Text>}
      </View>}
      {item.budget !== null && <View style={[styles.part, styles.budget, styles.last, glassSurface(colors)]}>
        <BudgetMeter label={t("Budget di {p0}", { p0: fund.name })} used={item.used} budget={item.budget} state={item.state} forecast={forecast} />
      </View>}
    </View>
    {(hasBalance || incoming.length > 0) && <View role={incoming.length > 0 ? 'list' : undefined} aria-label={incoming.length > 0 ? t("Entrate") : undefined} style={[styles.part, styles.alone, glassSurface(colors)]}>
      {incoming.length > 0 ? lined(incoming) : <Text variant="bodyMedium" style={[styles.none, muted]}>{item.transfersOut > 0 ? t("Nessuna entrata") : t("Nessuna entrata né trasferimento")}</Text>}
    </View>}
    {hasBalance && received > 0 && <View role="group" aria-label={`${netLabel}: ${sign}${formatAmount(Math.abs(net))}`} style={[styles.part, styles.alone, styles.net, glassSurface(colors)]}>
      <Text variant="bodyLarge" style={styles.grow}>{netLabel}</Text>
      <Text variant="titleLarge" style={[styles.amount, net !== 0 && { color: net < 0 ? colors.error : positive }]}>{sign}{formatAmount(Math.abs(net))}</Text>
    </View>}
    {transactions.length > 0 && <ListGroup>
      {spentAlways && <PlainRow icon={iconShapes.receipt} tone="secondary" title={t("Speso in totale")} subtitle={t("Dal {p0}", { p0: formatDate(spentAlways.since) })}
        trailing={<Text variant="titleMedium" style={[styles.number, styles.strong]}>{formatAmount(spentAlways.amount_minor)}</Text>} />}
      <ActionRow icon={iconShapes.list} tone="secondary" title={t("Tutte le transazioni")} onPress={() => setListed(true)} />
    </ListGroup>}
    {listed && <FundTransactions fund={fund} funds={funds} entries={transactions} actions={entryActions} canWrite={canWrite} onEditFund={fund.archived ? undefined : onEdit} onClose={() => setListed(false)} />}
  </View>;
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  page: { gap: spacing.md },
  parts: { gap: groupGap },
  head: { gap: spacing.md, paddingVertical: spacing.lg, paddingLeft: spacing.lg, paddingRight: spacing.sm,
    borderTopLeftRadius: radius.group, borderTopRightRadius: radius.group, borderBottomLeftRadius: radius.groupInner, borderBottomRightRadius: radius.groupInner },
  title: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // Small enough for a long word to stay whole beside the arrows at 320.
  namePhone: { fontSize: 18, lineHeight: 24 },
  arrows: { flexDirection: 'row' },
  arrow: { margin: 0, width: layout.minTouch, height: layout.minTouch, borderRadius: radius.pill },
  month: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  // The layer reaches a little beyond the text, which stays in line with the rest of the card.
  press: { marginHorizontal: -spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  total: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  shrink: { flexShrink: 1, minWidth: 0 },
  // Level with the amount, larger than in Uscite (26 December, on request).
  today: { minHeight: layout.minTouch, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center' },
  part: { paddingHorizontal: spacing.lg, borderRadius: radius.groupInner },
  budget: { paddingVertical: spacing.md },
  last: { borderBottomLeftRadius: radius.group, borderBottomRightRadius: radius.group },
  alone: { borderRadius: radius.group },
  none: { paddingVertical: spacing.lg },
  net: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64 },
  divider: { borderTopWidth: 1 },
  tile: { width: 40, height: 40, borderRadius: radius.input, alignItems: 'center', justifyContent: 'center' },
  amount: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  badge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: 999, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingVertical: spacing.sm },
  grow: { flex: 1, minWidth: 0 },
  strong: { fontWeight: '600' },
  number: { fontVariant: ['tabular-nums'] },
  actions: { gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  // Pill-shaped like "Modifica" above them, as in the subscription's detail (user's request, 24 November).
  half: { flexGrow: 1, flexBasis: 100, minWidth: 0, borderRadius: radius.pill },
});
