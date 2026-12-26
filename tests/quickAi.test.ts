import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyQuickReply, prepareQuickWrite, quickPrompt, type QuickContext } from '../src/domain/quickAi.ts';
import { aiScanConsent, buildAiRequest, buildModelsRequest, defaultAiSettings, parseAiSettings, pdfPermission, readAiAnswer, readAiModels, recommendedModel, textPermission } from '../src/domain/receiptAi.ts';
import { parseAiReceipt } from '../src/domain/receipt.ts';
import { todayInRome } from '../src/domain/policy.ts';

const today = todayInRome();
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
  const rows = applyQuickReply(mixed, [], ctx, today);
  assert.equal(new Set(rows.map(r => r.id)).size, 3);
  const updated = applyQuickReply('{"entries":[{"row":2,"amount":"18.29"}]}', rows, ctx, today);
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
  const rows = applyQuickReply(mixed, [], ctx, today);
  const hidden = { ...ctx, settings: { ...defaultAiSettings, provider: 'gemini' as const, shareCategories: false, shareFunds: false, shareGroups: false } };
  const full = quickPrompt('Pasta',rows,ctx,today,'Italian');
  const filtered = quickPrompt('Pasta',rows,hidden,today,'English');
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
    assert.throws(() => applyQuickReply(raw,[],ctx,today));
  for (const patch of [{currency:'USD'},{date:'2099-12-01'},{amount:'1.234'},{category:'fake'},{kind:'subscription',frequency:'sometimes'}]) {
    const row = applyQuickReply(JSON.stringify({entries:[{...base,...patch}]}),[],ctx,today)[0]!;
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
  const prompt = quickPrompt(message, [], ctx, '2026-12-26', 'Italian');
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
    const rows = applyQuickReply(raw, [], ctx, today);
    assert.deepEqual(rows.map(r => [r.kind,r.amount]), [['expense','30'],['subscription','9'],['shared','40']]);
    assert.equal(rows[1]!.recurrence,'monthly');
    assert.equal(prepareQuickWrite(rows[2]!,ctx),'Scegli un gruppo esistente per dividere la spesa.');
    assert.throws(() => applyQuickReply('{"entries":[{"kind":"expense","amount":8}]}',rows,ctx,today));
    assert.throws(() => applyQuickReply('{"entries":[{"row":4,"kind":"expense"}]}',rows,ctx,today));
  }
});
