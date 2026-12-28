import { findCategoryByName, type Category } from './category.ts';
import { isUuid } from './contract.ts';
import { ownShare, parseSyncedSharedEntry, type SyncedSharedEntry, type SyncedSharedGroup } from './sharedExpense.ts';

// Collapse every counterparty into one anonymous side. A guest retains no roster,
// other people's shares or unrelated expenses once the live subscription ends.
const other = '00000000-0000-4000-8000-000000000001';
const self = '00000000-0000-4000-8000-000000000002';
export type PersonalLine = { source: string; entry: SyncedSharedEntry };
export function personalLines(group: SyncedSharedGroup, entries: readonly SyncedSharedEntry[], previous: PersonalLine[], resetAt = 0) {
  const prior = new Map(previous.map(p => [p.source, p.entry]));
  const result: PersonalLine[] = [];
  for (const e of entries) {
    // Editing an old expense or changing its civil date cannot bring it back.
    if (Date.parse(e.created_at) <= resetAt) continue;
    const paid = e.payer_id === group.self_id;
    const share = ownShare(group, e);
    if (!paid && !share) continue;
    const total = paid ? e.amount_minor : share;
    const shares = [];
    if (share) shares.push({ person_id: self, amount_minor: share });
    if (total > share) shares.push({ person_id: other, amount_minor: total - share });
    const old = prior.get(e.id);
    const payer_id = paid ? self : other;
    const unchanged = old?.created_at === e.created_at && old.payer_id === payer_id && old.amount_minor === total
      && old.kind === e.kind && old.date === e.date;
    const entry: SyncedSharedEntry = {
      id: old?.id ?? crypto.randomUUID(), group_id: group.id, kind: e.kind, amount_minor: total, date: e.date,
      description: e.description, payer_id, shares, category_id: old?.category_id ?? null,
      fund_id: unchanged ? old.fund_id : null, revision: e.revision, created_at: e.created_at, updated_at: e.updated_at,
    };
    result.push({ source: e.id, entry });
  }
  return result;
}
export function personalArchive(lines: PersonalLine[]) {
  return {
    groups: [...new Set(lines.map(l => l.entry.group_id))].map(id => ({
      id, self_id: self, name: '', people: [{ id: other, name: '' }], created_at: '',
    })),
    entries: lines.map(l => l.entry),
  };
}
export function readLines(value: unknown): PersonalLine[] {
  if (!Array.isArray(value)) throw Error();
  return value.map(line => {
    const entry = parseSyncedSharedEntry(line?.entry);
    if (!entry || !isUuid(line.source)) throw Error();
    return { source: line.source, entry };
  });
}

// A proposal is never a write. An existing personal assignment always wins.
export function proposedCategory(categories: readonly Category[], existing: string | null, suggestion?: string) {
  if (existing && categories.some(c => c.id === existing)) return existing;
  return suggestion ? findCategoryByName(categories, suggestion)?.id ?? '' : '';
}
