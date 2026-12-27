import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { Portal } from '../../components/Portal';
import { ActionRow, ListGroup } from '../../components/ActionList';
import { AppDialog } from '../../components/AppDialog';
import { ListScrollView } from '../../components/ListScrollView';
import { DeleteAction } from '../../components/DeleteAction';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { WindowedList } from '../../components/WindowedList';
import type { SyncedFund, SyncedMovement } from '../../domain/firestore';
import { sortMovements } from '../../domain/funds';
import { useI18n } from '../../i18n/I18nProvider';
import { positiveColor } from '../../theme/theme';
import { groupGap, radius, spacing } from '../../theme/tokens';

// Fondi shows only a "Tutte le operazioni" button under a heading as written (27 November, on request): it opens a screen with every income added by
// hand and every transfer between funds, newest first, each with a bin that deletes it. Deleting changes the balances the funds keep
// (computed from the movements), never the expenses. Recharges are not here: they follow from the fund's plan and are not documents.
export function MovementsSection({ all, funds, canWrite, onRemove }: {
  all: readonly SyncedMovement[]; funds: readonly SyncedFund[]; canWrite: boolean;
  onRemove: (movement: SyncedMovement) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const [allOpen, setAllOpen] = useState(false);
  // Only the button and its heading (user's request, 27 November), no list of the month on the page.
  if (all.length === 0) return null;
  return (
    <ListGroup plain label={t("Entrate e spostamenti")}>
      <ActionRow icon={iconShapes.list} tone="secondary" title={t("Tutte le operazioni")} onPress={() => setAllOpen(true)} />
      {allOpen && <AllMovements movements={all} funds={funds} canWrite={canWrite} onRemove={onRemove} onClose={() => setAllOpen(false)} />}
    </ListGroup>
  );
}

// Every income and transfer of every month, newest first, on a screen of its own with Back (phones and desktop).
function AllMovements({ movements, funds, canWrite, onRemove, onClose }: {
  movements: readonly SyncedMovement[]; funds: readonly SyncedFund[]; canWrite: boolean;
  onRemove: (movement: SyncedMovement) => Promise<boolean>; onClose: () => void;
}) {
  const { t } = useI18n();
  const sorted = useMemo(() => sortMovements(movements), [movements]);
  return <Portal><AppDialog visible onDismiss={onClose}>
    <AppDialog.Title>{t("Tutte le operazioni")}</AppDialog.Title>
    <AppDialog.ScrollArea style={{ minHeight: 0 }}><ListScrollView>
      <MovementRows movements={sorted} funds={funds} canWrite={canWrite} onRemove={onRemove} />
    </ListScrollView></AppDialog.ScrollArea>
  </AppDialog></Portal>;
}

function MovementRows({ movements, funds, canWrite, onRemove }: {
  movements: readonly SyncedMovement[]; funds: readonly SyncedFund[]; canWrite: boolean;
  onRemove: (movement: SyncedMovement) => Promise<boolean>;
}) {
  const { t, formatAmount, formatDate, currency } = useI18n();
  const { colors } = useTheme();
  const names = useMemo(() => new Map(funds.map((fund) => [fund.id, fund.name])), [funds]);
  const positive = positiveColor(colors);
  // Every operation of every month: only those near the visible band are drawn (WindowedList).
  const renderMovement = useCallback((movement: SyncedMovement) => {
    const name = (id: string | null) => (id === null ? '' : names.get(id) ?? t("Fondo eliminato"));
    const income = movement.kind === 'income';
    const kind = income ? t("Entrata") : t("Trasferimento");
    // "Kind • date" on one line; the note, when there is one, under it (two lines at most), so a long note never pushes the amount.
    const subtitle = `${kind} • ${formatDate(movement.date)}`;
    const amount = formatAmount(movement.amount_minor);
    return <View key={movement.id} role="listitem">
      <View style={styles.row}>
        <View style={[styles.tile, { backgroundColor: income ? colors.primaryContainer : colors.secondaryContainer }]}>
          <SvgIcon shape={income ? (currency === 'EUR' ? iconShapes.euro : iconShapes.wallet) : iconShapes.swap} size={22} color={income ? colors.onPrimaryContainer : colors.onSecondaryContainer} />
        </View>
        <View style={styles.text}>
          {/* A transfer reads as two short lines, "from" then "→ to", each on one line; an income names its fund. */}
          {income ? <Text variant="titleSmall" numberOfLines={1}>{name(movement.to_fund_id)}</Text> : <>
            <Text variant="titleSmall" numberOfLines={1}>{name(movement.from_fund_id)}</Text>
            <Text variant="titleSmall" numberOfLines={1} style={{ color: colors.onSurfaceVariant }}>{`→ ${name(movement.to_fund_id)}`}</Text></>}
          <Text variant="bodySmall" numberOfLines={1} style={{ color: colors.onSurfaceVariant }}>{subtitle}</Text>
          {!!movement.note && <Text variant="bodySmall" numberOfLines={2} style={{ color: colors.onSurfaceVariant }}>{movement.note}</Text>}
        </View>
        <View style={styles.side}>
          <Text variant="titleMedium" style={[styles.amount, income && { color: positive }]}>{income ? '+' : ''}{amount}</Text>
          <DeleteAction disabled={!canWrite} name={`${kind} ${amount}`}
            title={income ? t("Eliminare questa entrata?") : t("Eliminare questo trasferimento?")}
            description={income ? t("Il saldo del fondo cala dell’importo. Le spese non cambiano. L’operazione non può essere annullata.")
              : t("I saldi dei due fondi tornano come prima del trasferimento. Le spese non cambiano. L’operazione non può essere annullata.")}
            onDelete={() => onRemove(movement)} />
        </View>
      </View>
    </View>;
  }, [names, positive, colors, canWrite, onRemove, formatAmount, formatDate, t]);
  return (
    // The glass group of the other screens (GlobalStyle, `data-glass-group`): one card per operation, 3 apart.
    <View {...{ dataSet: { glassGroup: 'true' } }}>
      <WindowedList items={movements} keyOf={movementKey} estimate={movementEstimate} gap={groupGap} label={t("Entrate e spostamenti")} renderItem={renderMovement} />
    </View>
  );
}

const movementKey = (movement: SyncedMovement) => movement.id;
// Row of 72 (a transfer's two lines and a note make it taller) + the card's border + the gap.
const movementEstimate = 72 + 2 + groupGap;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 72, paddingVertical: spacing.sm, paddingLeft: spacing.md, paddingRight: spacing.xs },
  tile: { width: 40, height: 40, borderRadius: radius.tile, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  // Amount over the bin: the text column keeps the width of the row.
  side: { flexShrink: 0, alignItems: 'flex-end', justifyContent: 'center' },
  amount: { paddingRight: spacing.sm, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
