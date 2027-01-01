import { useState } from 'react';
import { useTheme } from 'react-native-paper';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import type { Category } from '../../domain/category';
import type { Fund } from '../../domain/funds';
import type { OriginalAmount } from '../../domain/exchange';
import type { Occurrence } from '../../domain/history';
import { recurrenceLabels } from '../../domain/recurrence';
import type { SharedEntry, SharedGroup } from '../../domain/sharedExpense';
import { useI18n } from '../../i18n/I18nProvider';
import { FundAvatar, NoFundAvatar } from '../funds/FundAvatar';
import { personName } from '../shared/sharedText';
import { moneyOf } from '../trips/tripText';
import { DetailHero, DetailMarks, DetailMerchant, DetailScreen, InfoGroup, InfoRow, Mark, PrimaryAction } from './DetailScreen';
import { ProductsDialog } from './ProductsDialog';

// Detail screen of one expense of the Spese list (shell and Back in DetailScreen.tsx). Modifica opens the usual
// editor above it; deleting stays in the editor (no second way with its own logic).

// DOM id of the element around each card of the list (ExpenseList), a stable hook for checks in the browser.
export const expenseCardId = (expenseId: string) => `expense-card-${expenseId}`;

export type ExpenseDetailValue = {
  item: Occurrence; category?: Category;
  // undefined: no funds at all (no row); null: the expense has no fund (or a fund no longer listed).
  fund?: Fund | null;
  merchant?: string; products?: readonly string[]; pending: boolean;
  // A shared expense: the item is the owner's share of this entry.
  shared?: { entry: SharedEntry; group: SharedGroup };
  // The trip it belongs to, and what was paid in another currency.
  trip?: string; original?: OriginalAmount;
};

export function ExpenseDetail({ value, backLabel, onClose, onEdit, onOpenGroup }: { value: ExpenseDetailValue | null; backLabel: string; onClose: () => void; onEdit?: (expenseId: string) => void; onOpenGroup?: () => void }) {
  const { t } = useI18n();
  return <DetailScreen value={value} cardId={(shown) => expenseCardId(shown.item.expenseId)}
    label={(shown) => t("Dettagli di {p0}", { p0: shown.item.description })} backLabel={backLabel} onClose={onClose}>
    {(shown) => <ExpenseContent {...shown} onEdit={onEdit} onOpenGroup={onOpenGroup} />}
  </DetailScreen>;
}

function ExpenseContent({ item, category, fund, merchant, products, pending, shared, trip, original, onEdit, onOpenGroup }: ExpenseDetailValue & { onEdit?: (expenseId: string) => void; onOpenGroup?: () => void }) {
  const { t, language, formatAmount, formatDate, currency } = useI18n();
  const { colors } = useTheme();
  const [showProducts, setShowProducts] = useState(false);
  const muted = colors.onSurfaceVariant;
  const longDate = formatDate(item.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const rows = [
    <InfoRow key="date" icon={<SvgIcon shape={iconShapes.calendar} size={28} color={muted} />} label={t("Data")}
      value={longDate.charAt(0).toLocaleUpperCase() + longDate.slice(1)} />,
    <InfoRow key="category" icon={category?.icon ? <CategoryGlyph icon={category.icon} size={28} color={muted} />
      : <SvgIcon shape={iconShapes.tag} size={28} color={muted} />} label={t("Categoria")} value={category?.label ?? t("Senza categoria")} />,
  ];
  // No fund yet for a share someone else paid: it is chosen with the settlement.
  if (fund !== undefined && (!shared || shared.entry.payer_id === shared.group.self_id)) rows.push(<InfoRow key="fund" icon={fund ? <FundAvatar fund={fund} size={32} /> : <NoFundAvatar size={32} />}
    label={t("Fondo")} value={fund ? fund.name : t("Nessun fondo")} />);
  // The share is the large amount above (its mark says so): here only the group and the whole amount with who paid it.
  if (shared) rows.push(<InfoRow key="group" icon={<SvgIcon shape={iconShapes.users} size={28} color={muted} />} label={t("Gruppo")} value={shared.group.name} />,
    <InfoRow key="paid" icon={<SvgIcon shape={(currency === 'EUR' ? iconShapes.euro : iconShapes.wallet)} size={28} color={muted} />} value={formatAmount(shared.entry.amount_minor)}
      label={shared.entry.payer_id === shared.group.self_id ? t("Totale pagato da te") : t("Totale pagato da {p0}", { p0: personName(shared.group, shared.entry.payer_id, t) })} />);
  if (trip !== undefined) rows.push(<InfoRow key="trip" icon={<SvgIcon shape={iconShapes.compass} size={28} color={muted} />} label={t("Viaggio")} value={trip} />);
  if (original) {
    const money = moneyOf(original.currency, currency, language);
    rows.push(<InfoRow key="original" icon={<SvgIcon shape={iconShapes.wallet} size={28} color={muted} />} label={t("Pagato · {p0}", { p0: money.rate(original.rate) })} value={money.local(original.amount_minor)} />);
  }
  if (item.recurrence) rows.push(<InfoRow key="repeat" icon={<SvgIcon shape={iconShapes.rotateCcw} size={28} color={muted} />}
    label={t("Ripetizione")} value={t(recurrenceLabels[item.recurrence])} />);
  if (products) rows.push(<InfoRow key="products" icon={<SvgIcon shape={iconShapes.checklist} size={28} color={muted} />}
    label={t("Prodotti acquistati")} value={products.length === 0 ? t("Nessun prodotto spuntato") : products.length === 1 ? t("1 prodotto") : t("{p0} prodotti", { p0: products.length })}
    onPress={products.length > 0 ? () => setShowProducts(true) : undefined}
    accessibilityLabel={t("Prodotti acquistati di {p0}, {p1}", { p0: item.description, p1: products.length })} />);
  return <>
    <DetailHero largeIconTile icon={category?.icon ?? null} title={item.description} amount={formatAmount(item.amount_minor)}>
      {merchant && <DetailMerchant name={merchant} label={t("Esercente")} />}
      {(products || pending || shared) && <DetailMarks>
        {shared && <Mark icon={iconShapes.users} label={t("La tua quota")} background={colors.secondaryContainer} color={colors.onSecondaryContainer} />}
        {products && <Mark icon={iconShapes.checklist} label={t("Lista spesa")} background={colors.secondaryContainer} color={colors.onSecondaryContainer} />}
        {pending && <Mark icon={iconShapes.sync} label={t("In attesa di invio")} background={colors.surfaceVariant} color={colors.onSurfaceVariant} />}
      </DetailMarks>}
    </DetailHero>
    <InfoGroup rows={rows} />
    {onEdit && <PrimaryAction label={t("Modifica")} accessibilityLabel={t("Modifica {p0}", { p0: item.description })} icon={iconShapes.pencil}
      onPress={() => onEdit(item.expenseId)} />}
    {/* An expense of a synced group, changed there (from the transactions of a fund). */}
    {!onEdit && onOpenGroup && <PrimaryAction label={t("Apri il gruppo")} icon={iconShapes.users} onPress={onOpenGroup} />}
    {showProducts && products && <ProductsDialog description={item.description} products={products} onClose={() => setShowProducts(false)} />}
  </>;
}
