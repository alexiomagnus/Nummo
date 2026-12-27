import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { aiChatData, aiChatTotal, chatPolicy, chatToResume, decodeAiChatField, expiredAiChats, parseAiChat, parseAiChatData, searchAiChats, sortAiChats, storedAiChat, type AiChat } from '../src/domain/aiChat.ts';
import { newDraft } from '../src/domain/expense.ts';
import type { QuickRow } from '../src/domain/quickAi.ts';
import { parseAiSettings } from '../src/domain/receiptAi.ts';

const row = (patch: Partial<QuickRow> = {}): QuickRow => ({ ...newDraft(), id: randomUUID(), kind: 'expense', groupId: '', payerId: '', foreign: '', amount: '10.10', description: 'Cena "da Gino"', date: '2026-12-20', ...patch });
const chat = (n: number, registered: boolean): AiChat => ({ id: randomUUID(), ...aiChatData(['x'], [row()], registered), created_at: '2026-01-01T00:00:00.000Z', updated_at: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString() });

test('chat salvata: andata e ritorno nel formato di Firestore', () => {
  const data = aiChatData(['Cena\n"da Gino" 10,10'], [row(), row({ kind: 'subscription', repeat: true, recurrence: 'monthly' })], false);
  const stored = storedAiChat(data);
  const read = { messages: decodeAiChatField(stored.messages), rows: decodeAiChatField(stored.rows), registered: stored.registered };
  assert.deepEqual(parseAiChatData(read), data);
  assert.equal(decodeAiChatField('{'), null);
  assert.equal(decodeAiChatField(['a']), null);
});

test('chat salvata: dati non validi rifiutati, messaggi più vecchi lasciati fuori', () => {
  const one = row();
  const valid = { messages: ['a'], rows: [one], registered: false };
  assert.ok(parseAiChatData(valid));
  for (const patch of [{ rows: [] }, { rows: [one, one] }, { rows: [{ ...one, id: 'x' }] }, { rows: [{ ...one, kind: 'other' }] }, { rows: [{ ...one, date: '2026-02-30' }] },
    { rows: [{ ...one, repeat: 'yes' }] }, { rows: Array.from({ length: 31 }, () => row()) }, { messages: 'a' }, { messages: [''] }, { messages: ['x'.repeat(4001)] }, { registered: 1 }])
    assert.equal(parseAiChatData({ ...valid, ...patch }), null, JSON.stringify(patch).slice(0, 80));
  assert.equal(parseAiChat({ ...valid, id: randomUUID(), created_at: 'ieri', updated_at: 'ieri' }), null);
  assert.throws(() => aiChatData(['a'], [], false));
  const many = aiChatData(Array.from({ length: 25 }, (_, i) => String(i)), [one], false).messages;
  assert.deepEqual([many.length, many[0], many.at(-1)], [chatPolicy.maxMessages, '5', '24']);
  // Control characters take six characters each in JSON: the latest messages that fit stay.
  const long = aiChatData(Array.from({ length: 20 }, () => '\u0001'.repeat(4000)), [one], false).messages;
  assert.ok(long.length > 0 && JSON.stringify(long).length <= chatPolicy.maxJson);
});

test('storico: ordine, totale e limite delle sole chat registrate', () => {
  const chats = [...Array.from({ length: 31 }, (_, i) => chat(i, true)), ...Array.from({ length: 40 }, (_, i) => chat(100 + i, false))];
  assert.equal(sortAiChats(chats)[0], chats.at(-1));
  assert.deepEqual(expiredAiChats(chats, 'new').sort(), [chats[0]!.id, chats[1]!.id].sort());
  assert.deepEqual(expiredAiChats(chats.slice(2), 'new'), []);
  assert.equal(aiChatTotal([row(), row({ amount: '0.20' })]), 1030);
  assert.equal(aiChatTotal([row(), row({ amount: '' })]), null);
  assert.deepEqual([parseAiSettings(null).keepChats, parseAiSettings('{"keepChats":false}').keepChats], [true, false]);
  assert.deepEqual([parseAiSettings('{"enabled":true}').introSeen, parseAiSettings('{"introSeen":true}').introSeen], [false, true]);
});

test('riapertura: l’ultimo testo se è una bozza, mai una bozza superata da un testo registrato', () => {
  const [old, registered, draft] = [chat(1, false), chat(2, true), chat(3, false)];
  assert.equal(chatToResume([old, registered]), null);
  assert.equal(chatToResume([old, registered, draft]), draft);
  assert.equal(chatToResume([registered, old].slice(1)), old);
  assert.equal(chatToResume([]), null);
});

test('ricerca nelle chat: messaggi e descrizioni, senza maiuscole né accenti', () => {
  const dinner = { ...chat(1, true), messages: ['Caffè con Anna'] };
  const fuel = { ...chat(2, false), messages: ['pieno'], rows: [row({ description: 'Benzina' })] };
  assert.deepEqual(searchAiChats([dinner, fuel], 'CAFFE'), [dinner]);
  assert.deepEqual(searchAiChats([dinner, fuel], 'benz'), [fuel]);
  assert.deepEqual(searchAiChats([dinner, fuel], '  '), [dinner, fuel]);
  assert.deepEqual(searchAiChats([dinner, fuel], 'treno'), []);
});

test('chat salvata: voci scansionate senza testo; lo scontrino resta nella bozza, non nel testo registrato', () => {
  const scan = { merchant: 'Conad', total_minor: 1010, date: '2026-12-20', items: ['Latte'], discount_minor: null, provider: 'gemini' as const };
  const scanned = row({ merchant: 'Conad', scan });
  const draft = aiChatData([], [scanned], false);
  assert.deepEqual([draft.messages, draft.rows[0]], [[], scanned]);
  assert.equal(aiChatData([], [scanned], true).rows[0]!.scan, undefined);
  assert.equal(parseAiChatData({ ...draft, rows: [{ ...scanned, scan: { ...scan, provider: 'x' } }] }), null);
  // Too long for the archive: the products go, the entries stay.
  const long = Array.from({ length: 10 }, () => row({ scan: { ...scan, items: Array.from({ length: 500 }, () => 'x'.repeat(60)) } }));
  assert.ok(aiChatData([], long, false).rows.every((item) => item.scan === undefined && item.amount === '10.10'));
});

test('chat salvata: il viaggio di una voce torna com’era e il totale è nella valuta dell’archivio', () => {
  const trip = { id: randomUUID(), currency: 'GBP' as const, rate: '1.1955' };
  const data = aiChatData(['cena 24'], [row({ amount: '24', trip }), row()], false);
  assert.deepEqual(parseAiChatData(JSON.parse(JSON.stringify(data)))?.rows[0]?.trip, trip);
  assert.equal(aiChatTotal(data.rows, 'EUR'), 2869 + 1010);
  for (const bad of [{ ...trip, id: 'x' }, { ...trip, currency: 'ZZZ' }, { ...trip, rate: '0' }, 'x', null]) assert.equal(parseAiChatData({ ...data, rows: [{ ...data.rows[0], trip: bad }] }), null);
});
