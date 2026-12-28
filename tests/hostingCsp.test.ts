import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('Hosting: CSP limita gli script e include soltanto gli hash dei due script HTML statici', () => {
  const config = JSON.parse(readFileSync('firebase.json', 'utf8'));
  const policy = config.hosting.headers.find((entry: { source: string }) => entry.source === '**').headers
    .find((header: { key: string }) => header.key === 'Content-Security-Policy').value as string;
  const directives = Object.fromEntries(policy.split(';').map((entry) => {
    const [name, ...sources] = entry.trim().split(/\s+/);
    return [name, sources];
  }));
  const hashes = ['public/index.html', 'public/offline.html'].map((file) => {
    const html = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1, file);
    return "'sha256-" + createHash('sha256').update(scripts[0]![1]!).digest('base64') + "'";
  });
  assert.deepEqual(directives['script-src'], ["'self'", 'https://apis.google.com', 'https://www.gstatic.com', ...hashes]);
  assert.deepEqual(directives['script-src-attr'], ["'none'"]);
  assert.deepEqual(directives['worker-src'], ["'self'"]);
});

test('Hosting: un file statico mancante dà 404, mai la pagina dell’app conservata per un anno', () => {
  const { rewrites, headers } = JSON.parse(readFileSync('firebase.json', 'utf8')).hosting as { rewrites: { source: string; destination: string }[]; headers: { source: string; headers: { key: string; value: string }[] }[] };
  assert.equal(rewrites.length, 2);
  const page = rewrites[1]!;
  assert.equal(page.destination, '/index.html');
  const excluded = /^!\/@\(([^)]+)\)\/\*\*$/.exec(page.source)?.[1]?.split('|') ?? [];
  // Every folder whose files the browser keeps (`max-age`) stays out of the rewrite.
  const cached = headers.filter((rule) => rule.headers.some(({ key, value }) => key === 'Cache-Control' && value.includes('max-age'))).map((rule) => rule.source.split('/')[1]!);
  assert.deepEqual([...cached].sort(), [...excluded].sort());
  assert.ok(excluded.includes('_expo'));
});

test('Hosting: gli inviti si aprono nell’app Android, con lo stesso indirizzo in sito, manifest e link', () => {
  const { rewrites, appAssociation, ignore } = JSON.parse(readFileSync('firebase.json', 'utf8')).hosting;
  // `.well-known` is a hidden folder, left out of the upload: the file has a plain name and is served there by the first rewrite.
  assert.ok(ignore.includes('**/.*'));
  assert.equal(appAssociation, 'NONE');
  assert.deepEqual(rewrites[0], { source: '/.well-known/assetlinks.json', destination: '/assetlinks.json' });
  const [statement, ...rest] = JSON.parse(readFileSync('public/assetlinks.json', 'utf8'));
  assert.equal(rest.length, 0);
  assert.equal(statement.target.package_name, 'app.nummo.android');
  assert.match(statement.target.sha256_cert_fingerprints[0], /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  assert.match(readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8'), /android:autoVerify="true"[\s\S]*android:path="\/join"/);
  assert.match(readFileSync('src/services/roomInvitation.ts', 'utf8'), /'\/join#join='/);
});
