import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeQuickRows, prepareQuickWrite, quickPrompt, quickRowFromScan, readQuickReply, settledText, tripOfRow, withOnlyGroup, type QuickContext, type QuickRow } from '../src/domain/quickAi.ts';
import { aiScanConsent, buildAiRequest, buildModelsRequest, defaultAiSettings, parseAiSettings, pdfPermission, readAiAnswer, readAiModels, recommendedModel, textPermission } from '../src/domain/receiptAi.ts';
import { parseAiReceipt } from '../src/domain/receipt.ts';
import { civilToday } from '../src/domain/policy.ts';

const today = civilToday();
const ctx: QuickContext = {
  categories: [{ id: 'cat-id', label: 'Alimentari', icon: null }],
  funds: [{ id: 'fund-id', name: 'Carta' }],
  groups: [{ id: 'group-id', name: 'Vacanza', people: [{ name: 'Mario', id: 'other' }], self_id: 'self-id', created_at: '' }],
  settings: { ...defaultAiSettings, provider: 'gemini', enabled: true, shareCategories: true, shareGroups: true, shareFunds: true },
};
const base = { row: 0, amount: '15.33', currency: 'EUR', date: today, category: 'Alimentari', description: 'Cena', kind: 'expense', fund: 'Carta' };
const mixed = JSON.stringify({ entries: [base, { ...base, kind: 'subscription', frequency: 'monthly' },
  { ...base, kind: 'shared', group: 'Vacanza', payer: 'self' }] });

test('chat: drafts, exact cents, stable IDs on corrections, equal split and payer', () => {
  const { rows } = readQuickReply(mixed, '', ctx, today);
  assert.equal(new Set(rows.map(r => r.id)).size, 3);
  const again = JSON.parse(mixed);
  again.entries[1].amount = '18.29';
  const updated = mergeQuickRows(readQuickReply(JSON.stringify(again), '', ctx, today).rows, rows, rows).rows;
  assert.equal(updated[1]!.id, rows[1]!.id);
  assert.equal(rows[1]!.amount, '15.33');
  const prepared = updated.map(row => prepareQuickWrite(row, ctx));
  const [a,b,c] = prepared;
  assert.ok(a && typeof a !== 'string' && 'request' in a && a.request.recurrence === null);
  assert.ok(b && typeof b !== 'string' && 'request' in b);
  assert.deepEqual([b.request.recurrence,b.request.amount_minor,b.request.category_id], ['monthly',1829,'cat-id']);
  assert.ok(c && typeof c !== 'string' && 'shared' in c);
  assert.equal(c.shared.shares.reduce((n,s) => n+s.amount_minor,0),1533);
  assert.equal(c.shared.fund_id, 'fund-id');
  const other = prepareQuickWrite({ ...rows[2]!, payerId: 'other' }, ctx);
  assert.ok(typeof other !== 'string' && 'shared' in other && other.shared.fund_id === null);
  assert.equal(typeof prepareQuickWrite(rows[2]!, { ...ctx, groups: [] }), 'string');
});

test('chat: only authorized names, no archive IDs, people, user history or keys', () => {
  const { rows } = readQuickReply(mixed, '', ctx, today);
  const hidden = { ...ctx, settings: { ...defaultAiSettings, provider: 'gemini' as const, shareCategories: false, shareFunds: false, shareGroups: false } };
  const full = quickPrompt('Pasta','',ctx,today,'Italian');
  const filtered = quickPrompt('Pasta','',hidden,today,'English');
  for (const word of ['Alimentari','Vacanza','Carta']) {
    assert.ok(full.includes(word));
    assert.ok(!filtered.includes(word));
  }
  for (const word of ['group-id','fund-id','cat-id','Mario','self-id',rows[0]!.id]) assert.ok(!full.includes(word));
  assert.notEqual(aiScanConsent(ctx.settings),aiScanConsent(hidden.settings));
  assert.notEqual(textPermission(ctx.settings),textPermission(hidden.settings));
  assert.notEqual(pdfPermission(ctx.settings),pdfPermission(hidden.settings));
  assert.notEqual(textPermission(ctx.settings),textPermission({ ...ctx.settings,provider:'groq' }));
  assert.equal(parseAiSettings('{"shareFunds":"yes","quick":1}').shareFunds,false);
  // Names are included until switched off, and a refusal survives a reload.
  const names = parseAiSettings('{"provider":"gemini","quick":true,"shareGroups":false}');
  assert.deepEqual([names.shareCategories,names.shareFunds,names.shareGroups],[true,true,false]);
  assert.deepEqual(parseAiSettings(JSON.stringify(names)),names);
  // One switch: either of the two saved before turns it on, with no consent added.
  assert.deepEqual([names.enabled,names.consent,names.textConsent],[true,'',undefined]);
  assert.equal(parseAiSettings('{"quick":1}').enabled,false);
  // A consent given without the names does not cover them.
  const before = { ...names, shareCategories: false, shareFunds: false };
  assert.notEqual(textPermission(before),textPermission(names));
  assert.notEqual(aiScanConsent(before),aiScanConsent(names));
  assert.notEqual(pdfPermission(before),pdfPermission(names));
});

test('untrusted chat output: no partial replies, fabricated references or foreign amounts as EUR', () => {
  for (const raw of ['{}','{"entries":[null]}','{"entries":[{"row":2}]}','{"entries":[]}',JSON.stringify({entries:[base, {...base,kind:'delete'}]})])
    assert.throws(() => readQuickReply(raw,'',ctx,today));
  for (const patch of [{currency:'USD'},{date:'2099-12-01'},{amount:'1.234'},{category:'fake'},{kind:'subscription',frequency:'sometimes'}]) {
    const row = readQuickReply(JSON.stringify({entries:[{...base,...patch}]}),'',ctx,today).rows[0]!;
    assert.equal(typeof prepareQuickWrite(row,ctx),'string');
  }
  const receipt = parseAiReceipt('{"currency":"GBP","total":"35.10","discount_total":"7"}',[],today);
  assert.equal(receipt.foreignTotal,'35,10 GBP');
  assert.equal(parseAiReceipt('{"total":"35.10"}', [], today).foreignTotal, '35,10 ?');
  assert.equal(receipt.discountMinor,null);
});

test('four providers: small dual-purpose catalog, text only and purchase documents', () => {
  const recommended = { openai:'gpt-6-luna', gemini:'gemini-3.5-flash-lite', claude:'claude-haiku-5-5', groq:'qwen/qwen3.8-27b' } as const;
  const pdf = { mime:'application/pdf', base64:'JVBERi0=' };
  for (const provider of Object.keys(recommended) as (keyof typeof recommended)[]) {
    const model = recommended[provider];
    const names = [model,'unknown','whisper-1','gemini-live','claude-unknown'];
    const list = readAiModels(provider,200,{ data:names.map(id=>({id})),models:names.map(name=>({name,supportedGenerationMethods:['generateContent']})) });
    assert.deepEqual(list,[model]);
    assert.equal(recommendedModel(provider,list),model);
    const settings = { ...defaultAiSettings,provider,model };
    const text = buildAiRequest(settings,'example-key',null,'Example');
    assert.doesNotMatch(text.init.body,/example-key|input_image|image_url|inline_data/);
    const photo = buildAiRequest(settings,'example-key',{mime:'image/jpeg',base64:'ZmlsZQ=='},'Example');
    assert.match(photo.init.body,/ZmlsZQ==/);
    if(provider==='groq') {
      assert.equal(JSON.parse(text.init.body).reasoning_effort,'none');
      assert.equal(buildModelsRequest(settings,'example-key')!.url,'https://api.groq.com/openai/v1/models');
      assert.throws(()=>buildAiRequest(settings,'example-key',pdf,'Example'),/screenshot/);
    } else assert.match(buildAiRequest(settings,'example-key',pdf,'Example').init.body,/application\/pdf/);
  }
  assert.throws(() => readAiAnswer('gemini',200,{candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:'{}'}]}}]}));
  assert.throws(() => readAiAnswer('claude',200,{stop_reason:'max_tokens',content:[{type:'text',text:'{}'}]}));
  assert.throws(() => readAiAnswer('groq',200,{choices:[{finish_reason:'length',message:{content:'{}'}}]}));
  assert.equal(readAiAnswer('openai',200,{status:'completed',output:[{content:[{type:'output_text',text:'{}'}]}]}),'{}');
  assert.equal(readAiAnswer('gemini',200,{candidates:[{content:{parts:[{thought:true,text:'ignore'},{text:'{}'}]}}]}),'{}');
  assert.equal(readAiAnswer('groq',200,{choices:[{message:{content:'{}'}}]}),'{}');
});

test('quick entry example: three new drafts without edit targets, even if Gemini numbers them', () => {
  const message = 'ieri 30 € di benzina, oggi 9 € al mese per la musica e 40 € di cena da dividere.';
  const prompt = quickPrompt(message, '', ctx, '2026-12-26', 'Italian');
  assert.ok(prompt.includes(message));
  const settings = { ...ctx.settings, model: 'gemini-3.5-flash-lite' };
  const request = buildAiRequest(settings, 'synthetic', null, prompt);
  assert.deepEqual(JSON.parse(request.init.body).generationConfig.responseSchema.required, ['entries']);
  const entries = [
    { ...base, description: 'Benzina', amount: 30, date: '2026-12-25' },
    { ...base, description: 'Musica', amount: 9, kind: 'subscription', frequency: 'monthly' },
    { ...base, description: 'Cena', amount: 40, kind: 'shared' },
  ];
  for (const raw of [JSON.stringify({entries: entries.map((e,i) => ({...e,row:i+1}))}),
    JSON.stringify(entries.map(({row,...e}) => e))]) {
    const { rows } = readQuickReply(raw, '', ctx, today);
    assert.deepEqual(rows.map(r => [r.kind,r.amount]), [['expense','30'],['subscription','9'],['shared','40']]);
    assert.equal(rows[1]!.recurrence,'monthly');
    // One group only: it is that one. With more, the user chooses.
    assert.equal(rows[2]!.groupId,'group-id');
    const two = { ...ctx, groups: [...ctx.groups, { ...ctx.groups[0]!, id: 'second', name: 'Casa' }] };
    const open = readQuickReply(raw, '', two, today).rows[2]!;
    assert.equal(prepareQuickWrite(open,two),'Scegli un gruppo esistente per dividere la spesa.');
    assert.equal(withOnlyGroup(open,two.groups),open);
    assert.equal(withOnlyGroup(open,ctx.groups).groupId,'group-id');
    assert.equal(withOnlyGroup(rows[0]!,ctx.groups),rows[0]);
  }
});

test('compila: solo una modifica al testo è una correzione, con il testo precedente e tutte le voci', () => {
  const first = quickPrompt('abbonamento da 10 euro', '', ctx, today, 'Italian');
  const next = quickPrompt('con categoria alimentari', 'abbonamento da 10 euro', ctx, today, 'Italian');
  assert.doesNotMatch(first, /previous/);
  assert.match(next, /only changes previous .*category/);
  assert.match(next, /"previous":"abbonamento da 10 euro","message":"con categoria alimentari"/);
  assert.match(next, /closest listed name/);
  assert.doesNotMatch(quickPrompt('x', '', { ...ctx, settings: { ...ctx.settings, shareCategories: false } }, today, 'Italian'), /closest listed name/);
  const whole = 'abbonamento da 10 euro, categoria alimentari';
  const reply = JSON.stringify({ text: whole, entries: [base] });
  assert.equal(settledText('con categoria alimentari', 'abbonamento da 10 euro', readQuickReply(reply, 'abbonamento da 10 euro', ctx, today).text), whole);
  // The same sentence with another amount replaces the old one, even if the AI takes it for a change (26 December, on report).
  const [old, now] = ['Abbonamento di amazon prime a 10 euro al mese', 'Abbonamento di amazon prime a 100 euro al mese'];
  assert.equal(settledText(now, old, `${old}\n${now}`), now);
  assert.equal(settledText('benzina 30', old, ''), 'benzina 30');
  // A new text, with the previous one given back by the AI (27 December, on report).
  const fresh = readQuickReply(JSON.stringify({ text: old, entries: [{ ...base, amount: '30.00' }, { ...base, amount: '4.5' }] }), old, ctx, today);
  assert.equal(settledText('benzina 30 e caffè 4,50', old, fresh.text, fresh.rows), 'benzina 30 e caffè 4,50');
  const changed = readQuickReply(JSON.stringify({ text: 'Amazon prime a 15 euro', entries: [{ ...base, amount: '15' }] }), old, ctx, today);
  assert.equal(settledText('fai 15 euro', old, changed.text, changed.rows), 'Amazon prime a 15 euro');
  assert.equal(readQuickReply(JSON.stringify({ text: 5, entries: [base] }), old, ctx, today).text, '');
  assert.equal(readQuickReply(reply, '', ctx, today).text, '', 'senza un testo prima non c’è nulla da correggere');
});

test('ricompila: restano le modifiche a mano che il nuovo testo non cambia, gli ID e le voci tolte', () => {
  const read = (...entries: object[]) => readQuickReply(JSON.stringify({ entries: entries.map(e => ({ ...base, ...e })) }), '', ctx, today).rows;
  const before = read({ description: 'Cena', amount: '10' }, { description: 'Benzina', amount: '30' });
  const mine = before.map((row, i) => i ? row : { ...row, categoryId: 'other', amount: '11', date: '2026-01-02' });
  // The new text changes the amount only: it wins over the one written by hand, the rest stays.
  const one = mergeQuickRows(read({ description: 'Cena', amount: '12' }, { description: 'Benzina', amount: '30' }), before, mine);
  assert.deepEqual([one.rows[0]!.id, one.rows[0]!.amount, one.rows[0]!.categoryId, one.rows[0]!.date], [before[0]!.id, '12', 'other', '2026-01-02']);
  // An entry added in front does not move the others.
  const added = mergeQuickRows(read({ description: 'Pane', amount: '2' }, { description: 'Cena', amount: '10' }, { description: 'Benzina', amount: '30' }), before, mine).rows;
  assert.deepEqual(added.map(r => [r.description, r.amount]), [['Pane', '2'], ['Cena', '11'], ['Benzina', '30']]);
  assert.deepEqual(added.slice(1).map(r => r.id), before.map(r => r.id));
  // Removed by hand: it stays removed, also the time after.
  const removed = mergeQuickRows(read({ description: 'Cena', amount: '10' }, { description: 'Benzina', amount: '30' }), before, mine.slice(0, 1));
  assert.deepEqual(removed.rows.map(r => r.description), ['Cena']);
  assert.equal(mergeQuickRows(read({ description: 'Cena', amount: '10' }, { description: 'Benzina', amount: '30' }), removed.read, removed.rows).rows.length, 1);
  // A type changed by hand keeps its frequency with it.
  const typed = mergeQuickRows(read({ description: 'Cena', amount: '10' }), before.slice(0, 1), [{ ...before[0]!, kind: 'subscription', repeat: true, recurrence: 'monthly' }]).rows[0]!;
  assert.deepEqual([typed.kind, typed.repeat, typed.recurrence], ['subscription', true, 'monthly']);
});

test('esercente: letto dal testo, separato dalla descrizione, facoltativo e mai inviato dall’archivio', () => {
  const read = (entry: object, known = ctx) => readQuickReply(JSON.stringify({ entries: [{ ...base, ...entry }] }), '', known, today).rows[0]!;
  const steam = read({ description: 'Disco Elysium', merchant: '  Steam ' });
  assert.deepEqual([steam.description, steam.merchant], ['Disco Elysium', 'Steam']);
  const write = prepareQuickWrite(steam, ctx);
  assert.ok(typeof write !== 'string' && 'request' in write && write.merchant?.name === 'Steam' && write.request.merchant_id === write.merchant.id);
  assert.equal(read({}).merchant, '');
  assert.equal(read({ merchant: 5 }).merchant, '');
  assert.equal(read({ description: '', merchant: 'Lidl' }).description, 'Lidl');
  assert.equal(typeof prepareQuickWrite(read({ merchant: 'x'.repeat(200) }), ctx), 'object');
  // Written by hand, it stays when the text is read again without one.
  assert.equal(mergeQuickRows([read({})], [read({})], [{ ...read({}), merchant: 'Bar' }]).rows.length, 1);
  const before = read({});
  assert.equal(mergeQuickRows([read({ amount: '20' })], [before], [{ ...before, merchant: 'Bar' }]).rows[0]!.merchant, 'Bar');
  assert.doesNotMatch(quickPrompt('Pasta', '', { ...ctx, merchants: [write.merchant!] }, today, 'Italian'), /Steam/);
});

test('scansione: diventa una voce da controllare, registrata con esercente e scontrino', () => {
  const scan = (value: object) => quickRowFromScan(parseAiReceipt(JSON.stringify(value), ctx.categories, today), 'gemini', { ...ctx, defaultFundId: 'fund-id' }, ',');
  const read = scan({ merchant: 'SPAZIO CONAD', description: 'Spesa', date: today, total: '24.75', currency: 'EUR', items: ['Latte', 'Pane'], discount_total: '1.20', category: 'Alimentari' });
  assert.deepEqual([read.kind, read.amount, read.description, read.merchant, read.date, read.categoryId, read.fundId, read.foreign], ['expense', '24,75', 'Spesa', 'Spazio Conad', today, 'cat-id', 'fund-id', '']);
  // The receipt follows what was corrected in the entry; products and discount stay as read.
  const write = prepareQuickWrite({ ...read, amount: '20', merchant: 'Conad' }, ctx);
  assert.ok(typeof write !== 'string' && 'request' in write);
  assert.equal(write.request.amount_minor, 2000);
  assert.deepEqual([write.merchant?.name, write.request.merchant_id], ['Conad', write.merchant?.id]);
  assert.deepEqual(write.receipt, { merchant: 'Conad', total_minor: 2000, date: today, items: ['Latte', 'Pane'], discount_minor: 120, provider: 'gemini' });
  // A merchant already saved is not created again.
  const known = prepareQuickWrite({ ...read, merchant: 'conad' }, { ...ctx, merchants: [write.merchant!] });
  assert.ok(typeof known !== 'string' && 'request' in known && known.merchant === undefined && known.request.merchant_id === write.merchant!.id);
  // Not read: left empty, never guessed; another currency is never converted.
  const partial = scan({ merchant: 'Bar', total: '10.00', currency: 'USD' });
  assert.deepEqual([partial.amount, partial.foreign, partial.date, partial.description], ['', '10,00 USD', '', 'Bar']);
  assert.equal(typeof prepareQuickWrite(partial, ctx), 'string');
  // Shared: the name of the merchant, as a saved one is written, and no receipt.
  const shared = prepareQuickWrite({ ...read, kind: 'shared', groupId: 'group-id', payerId: 'self-id' }, ctx);
  assert.ok(typeof shared !== 'string' && 'shared' in shared && !('receipt' in shared) && !('merchant' in shared));
  assert.equal(shared.shared.merchant, 'Spazio Conad');
  const spelled = prepareQuickWrite({ ...read, merchant: 'ebay', kind: 'shared', groupId: 'group-id', payerId: 'self-id' }, { ...ctx, merchants: [{ id: 'm-ebay', name: 'eBay' }] });
  assert.ok(typeof spelled !== 'string' && 'shared' in spelled && spelled.shared.merchant === 'eBay');
});

test('chat in viaggio: importi nella sua valuta, convertiti alla registrazione; quelli nella valuta dell’archivio restano tali', () => {
  const trip = { id: '7d2f0c1e-3b5a-4c6d-8e9f-0a1b2c3d4e5f', currency: 'GBP' as const, rate: '1.1955' };
  const abroad: QuickContext = { ...ctx, trip };
  assert.match(quickPrompt('cena 24', '', abroad, today, 'Italian'), /"currency":"GBP"/);
  const reply = JSON.stringify({ entries: [{ ...base, amount: '24.00', currency: 'GBP' }, { ...base, amount: '10', currency: 'EUR' }, { ...base, amount: '30', currency: 'USD' },
    { ...base, amount: '10', currency: 'GBP', kind: 'subscription', frequency: 'monthly' }, { ...base, amount: '10', currency: 'GBP', kind: 'shared', group: 'Vacanza', payer: 'self' }] });
  const { rows } = readQuickReply(reply, '', abroad, today);
  const [pounds, euros, dollars, series, shared] = rows.map((row) => prepareQuickWrite(row, abroad));
  assert.ok(typeof pounds === 'object' && 'request' in pounds && typeof euros === 'object' && 'request' in euros && typeof series === 'object' && 'request' in series && typeof shared === 'object' && 'shared' in shared);
  assert.deepEqual([pounds.request.amount_minor, pounds.request.currency, pounds.request.trip_id, pounds.request.original], [2869, 'EUR', trip.id, { currency: 'GBP', amount_minor: 2400, rate: '1.1955' }]);
  assert.deepEqual([euros.request.amount_minor, euros.request.trip_id, euros.request.original], [1000, trip.id, undefined]);
  assert.equal(rows[2]!.foreign, '30 USD');
  assert.equal(typeof dollars, 'string');
  // A subscription and a shared expense are only converted: a trip holds neither.
  assert.deepEqual([series.request.amount_minor, series.request.trip_id, series.request.original], [1196, undefined, undefined]);
  assert.equal(shared.shared.amount_minor, 1196);
  // Read again without changes: what was corrected by hand stays, with its currency.
  const again = readQuickReply(reply, '', abroad, today).rows;
  const mine = rows.map((row, i) => i === 0 ? { ...row, amount: '25' } : row);
  assert.deepEqual([mergeQuickRows(again, rows, mine).rows[0]!.amount, mergeQuickRows(again, rows, mine).rows[0]!.trip], ['25', trip]);
});

test('viaggio cambiato in una voce: l’importo nella valuta del viaggio segue la scelta, quello nella valuta dell’archivio resta com’è', () => {
  const pounds = { id: '7d2f0c1e-3b5a-4c6d-8e9f-0a1b2c3d4e5f', currency: 'GBP' as const, rate: '1.1955' };
  const dollars = { id: '8d2f0c1e-3b5a-4c6d-8e9f-0a1b2c3d4e5f', currency: 'USD' as const, rate: '0.85' };
  const { rows } = readQuickReply(JSON.stringify({ entries: [{ ...base, amount: '30', currency: 'GBP' }, { ...base, amount: '30', currency: 'EUR' }] }), '', { ...ctx, trip: pounds }, today);
  const [local, home] = rows as [QuickRow, QuickRow];
  assert.deepEqual(tripOfRow(local, dollars, 'EUR'), dollars);
  assert.deepEqual(tripOfRow(home, dollars, 'EUR'), { id: dollars.id, currency: 'EUR', rate: '1' });
  assert.equal(tripOfRow(local, null, 'EUR'), undefined);
  // Without a trip the amount is in the archive's currency, also once one is chosen.
  const plain = { ...local, trip: tripOfRow(local, null, 'EUR') };
  const saved = prepareQuickWrite(plain, ctx);
  assert.ok(typeof saved === 'object' && 'request' in saved);
  assert.deepEqual([saved.request.amount_minor, saved.request.currency, saved.request.trip_id, saved.request.original], [3000, 'EUR', undefined, undefined]);
  assert.deepEqual(tripOfRow(plain, dollars, 'EUR'), { id: dollars.id, currency: 'EUR', rate: '1' });
  const moved = prepareQuickWrite({ ...local, trip: tripOfRow(local, dollars, 'EUR') }, ctx);
  assert.ok(typeof moved === 'object' && 'request' in moved);
  assert.deepEqual([moved.request.amount_minor, moved.request.trip_id, moved.request.original], [2550, dollars.id, { currency: 'USD', amount_minor: 3000, rate: '0.85' }]);
});

test('scansione in viaggio: totale nella valuta del viaggio o in quella dell’archivio, scontrino in quella dell’archivio', () => {
  const trip = { id: '7d2f0c1e-3b5a-4c6d-8e9f-0a1b2c3d4e5f', currency: 'GBP' as const, rate: '1.1955' };
  const abroad: QuickContext = { ...ctx, trip };
  const read = (currency: string) => quickRowFromScan(parseAiReceipt(JSON.stringify({ merchant: 'Tesco', description: 'Spesa', date: today, total: '24.00', currency, items: ['Tea'], discount_total: '2.00', category: 'Alimentari', uncertain: [] }), ctx.categories, today, 'GBP'), 'gemini', abroad, ',');
  const pounds = prepareQuickWrite(read('GBP'), abroad);
  assert.ok(typeof pounds === 'object' && 'request' in pounds);
  assert.deepEqual([pounds.request.amount_minor, pounds.receipt?.total_minor, pounds.receipt?.discount_minor], [2869, 2869, 239]);
  const euros = prepareQuickWrite(read('EUR'), abroad);
  assert.ok(typeof euros === 'object' && 'request' in euros);
  assert.deepEqual([euros.request.amount_minor, euros.request.original, euros.request.trip_id], [2400, undefined, trip.id]);
  assert.equal(read('USD').foreign, '24,00 USD');
});

test('chat con gli abbonamenti spenti: non sono chiesti e una voce che si ripete resta una spesa', () => {
  const off: QuickContext = { ...ctx, subscriptions: false };
  assert.doesNotMatch(quickPrompt('netflix 12 al mese', '', off, today, 'Italian'), /subscription \(/);
  assert.match(quickPrompt('netflix 12 al mese', '', ctx, today, 'Italian'), /subscription \(/);
  const [, second] = readQuickReply(mixed, '', off, today).rows;
  assert.deepEqual([second!.kind, second!.repeat, second!.recurrence], ['expense', false, '']);
});
