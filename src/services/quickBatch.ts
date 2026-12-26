import { isUuid, parseExpenseRequest, sameFieldValue } from '../domain/contract.ts';
import type { ExpenseData } from '../domain/expense.ts';
import { parseSyncedExpense } from '../domain/firestore.ts';
import type { QuickWrite } from '../domain/quickAi.ts';
import { parseScannedReceiptData } from '../domain/scannedReceipt.ts';
import { checkSharedEntry, parseSyncedSharedEntry, parseSyncedSharedGroup, sameSharedEntryData } from '../domain/sharedExpense.ts';
import { checkNewMerchant } from './dataStore.ts';

// Both adapters check the complete transaction snapshot before inserting anything. Never
// recreate a subset of a previous batch if someone has since edited or deleted a row.
export function checkBatch(rows: readonly QuickWrite[], existing: readonly unknown[], groups: Map<string, unknown>) {
  const invalid = new Error('Controlla le voci prima di salvare.');
  if (!rows.length || rows.length > 30 || new Set(rows.map(r => r.id)).size !== rows.length) throw invalid;
  const count = existing.filter(Boolean).length;
  if (count && count !== rows.length) throw invalid;
  const now = new Date();
  rows.forEach((row, i) => {
    if (!isUuid(row.id)) throw invalid;
    if ('shared' in row) {
      const group = parseSyncedSharedGroup(groups.get(row.shared.group_id));
      const data = checkSharedEntry(row.shared, group);
      if (!group || data.kind !== 'expense' || !data.category_id || data.shares.length !== group.people.length + 1) throw invalid;
      const saved = parseSyncedSharedEntry(existing[i]);
      if (count && (!saved || !sameSharedEntryData(saved, data))) throw invalid;
    } else {
      const { expense_id, ...data } = row.request;
      if (expense_id !== row.id || !parseExpenseRequest(row.request, now) || !data.category_id || data.list_id) throw invalid;
      checkNewMerchant(data, row.merchant);
      if (row.receipt && !parseScannedReceiptData({ ...row.receipt })) throw new Error('Scontrino non valido.');
      const saved = parseSyncedExpense(existing[i]);
      if (count && (!saved || Object.entries(data).some(([key, value]) => !sameFieldValue(saved[key as keyof ExpenseData], value)))) throw invalid;
    }
  });
  return count === 0;
}
