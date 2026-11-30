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
