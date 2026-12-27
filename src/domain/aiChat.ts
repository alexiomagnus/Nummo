// Saved chats of "AI" in Nuova spesa (pure, no SDK; 26 December 2026, on request). A chat is what the user wrote and the entries read
// from it: a draft until "Registra tutto", then read-only (`registered`), its entries keeping the IDs of the expenses they became.
// Archive data in both modes (Firestore `chats/{id}`, IndexedDB store `chats`), never sent to the AI and left out of the backups:
// the expenses are the data, a chat only tells how they were written.
import { isUtcTimestamp, isUuid } from './contract.ts';
import { defaultCurrency, isCurrency, type Currency } from './currency.ts';
import { isRate } from './exchange.ts';
import { newDraft } from './expense.ts';
import { isValidDate, civilToday } from './policy.ts';
import { rowAmount, type QuickRow } from './quickAi.ts';
import { searchKey } from './history.ts';
import { isRecurrence } from './recurrence.ts';
import { parseScannedReceiptData } from './scannedReceipt.ts';

// `maxJson`: length of `messages` and of `rows` as stored in Firestore, one JSON string each (firestore.rules). `maxRegistered`: how many
// registered chats are kept; drafts are never removed on their own.
export const chatPolicy = { maxMessages: 20, maxMessageLength: 4000, maxRows: 30, maxJson: 150000, maxRegistered: 30 } as const;

export type AiChatData = Readonly<{ messages: readonly string[]; rows: readonly QuickRow[]; registered: boolean }>;
export type AiChat = Readonly<AiChatData & { id: string; created_at: string; updated_at: string }>;

const template: QuickRow = { ...newDraft(), merchant: '', id: '', kind: 'expense', groupId: '', payerId: '', foreign: '' };
const rowFields = Object.keys(template) as (keyof QuickRow)[];
const maxField = 1000;

const object = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

function parseRow(value: unknown): QuickRow | null {
  const v = object(value);
  if (!v || !isUuid(v.id) || (v.kind !== 'expense' && v.kind !== 'subscription' && v.kind !== 'shared')) return null;
  const valid = rowFields.every((field) => typeof v[field] === typeof template[field] && (typeof v[field] !== 'string' || (v[field] as string).length <= maxField));
  if (!valid || (v.recurrence !== '' && !isRecurrence(v.recurrence)) || [v.date, v.firstPaymentDate].some((date) => date !== '' && !isValidDate(date as string))) return null;
  const trip = object(v.trip);
  if (v.trip !== undefined && !(trip && isUuid(trip.id) && isCurrency(trip.currency) && isRate(trip.rate))) return null;
  const row = { ...Object.fromEntries(rowFields.map((field) => [field, v[field]])), ...(trip ? { trip: { id: trip.id, currency: trip.currency, rate: trip.rate } } : {}) } as QuickRow;
  if (v.scan === undefined) return row;
  const scan = object(v.scan);
  const read = scan && parseScannedReceiptData(scan);
  return read && { ...row, scan: read };
}

// Untrusted input (a stored document).
export function parseAiChatData(v: Record<string, unknown>): AiChatData | null {
  const { messages, rows, registered } = v;
  if (!Array.isArray(messages) || messages.length > chatPolicy.maxMessages || typeof registered !== 'boolean'
    || !messages.every((m) => typeof m === 'string' && m !== '' && m.length <= chatPolicy.maxMessageLength)) return null;
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > chatPolicy.maxRows) return null;
  const parsed = rows.map(parseRow);
  if (parsed.some((row) => !row) || new Set(parsed.map((row) => row!.id)).size !== rows.length) return null;
  return { messages: [...messages as string[]], rows: parsed as QuickRow[], registered };
}
export function parseAiChat(value: unknown): AiChat | null {
  const v = object(value);
  if (!v || !isUuid(v.id) || !isUtcTimestamp(v.created_at) || !isUtcTimestamp(v.updated_at)) return null;
  const data = parseAiChatData(v);
  return data && { ...data, id: v.id, created_at: v.created_at, updated_at: v.updated_at };
}

// What is stored: every field of the rows, the latest messages that fit (none when every entry was scanned). The receipts read stay in a draft, unless
// too long; once registered they are in their own archive. Throws on entries that could not be read back.
export function aiChatData(messages: readonly string[], rows: readonly QuickRow[], registered: boolean): AiChatData {
  let kept = messages.slice(-chatPolicy.maxMessages);
  while (JSON.stringify(kept).length > chatPolicy.maxJson) kept = kept.slice(1);
  const full = rows.map((row) => ({ ...template, ...row }));
  const plain = registered || JSON.stringify(full).length > chatPolicy.maxJson;
  const data = parseAiChatData({ messages: kept, rows: plain ? full.map(({ scan: _, ...row }) => row) : full, registered });
  if (!data || JSON.stringify(data.rows).length > chatPolicy.maxJson) throw new Error('Testo o voci non validi.');
  return data;
}

// Firestore keeps the two lists as JSON strings: the Rules cannot check the items of a list, only its size.
export const storedAiChat = (data: AiChatData) => ({ messages: JSON.stringify(data.messages), rows: JSON.stringify(data.rows), registered: data.registered });
export function decodeAiChatField(value: unknown): unknown {
  if (typeof value !== 'string' || value.length > chatPolicy.maxJson) return null;
  try { return JSON.parse(value); } catch { return null; }
}

// Newest first, by the last change.
export const sortAiChats = (chats: readonly AiChat[]): AiChat[] =>
  [...chats].sort((a, b) => b.updated_at.localeCompare(a.updated_at) || a.id.localeCompare(b.id));
// What "AI" opens on: the latest text, if still a draft. One registered after it means that draft was left behind (27 December, on report: an
// old text came back after a newer one): it stays in "Storico".
export function chatToResume(chats: readonly AiChat[]): AiChat | null {
  const latest = sortAiChats(chats)[0];
  return latest && !latest.registered ? latest : null;
}
// The registered chats over the limit, once `added` more is registered.
export const expiredAiChats = (chats: readonly AiChat[], added: string): string[] =>
  sortAiChats(chats).filter((chat) => chat.registered && chat.id !== added).slice(chatPolicy.maxRegistered - 1).map((chat) => chat.id);
// "Cerca nello storico": what was written and what came out of it, whatever the case and the accents.
export function searchAiChats(chats: readonly AiChat[], query: string): readonly AiChat[] {
  const key = searchKey(query);
  return key ? chats.filter((chat) => [...chat.messages, ...chat.rows.map((row) => row.description)].some((text) => searchKey(text).includes(key))) : chats;
}
// Day of the last change, in the app's time zone.
export const aiChatDay = (chat: AiChat): string => civilToday(new Date(chat.updated_at));
// Sum of the amounts that can be read, in the archive's currency; null when an entry has none yet.
export function aiChatTotal(rows: readonly QuickRow[], home: Currency = defaultCurrency): number | null {
  let total = 0;
  for (const row of rows) {
    const amount = rowAmount(row, home);
    if (amount === null) return null;
    total += amount;
  }
  return total;
}
// "Registra tutto" of a chat already registered (here or on another device) may only find the same expenses again: if they were deleted
// since, an old draft must not bring them back.
export const chatAlreadyRegistered = 'Queste voci sono già registrate. Inizia un nuovo testo per aggiungere altre spese.';
