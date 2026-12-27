// Isolated runner for the existing emulator suite and its audit cases.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'nummo-audit-firebase-'));
const project = 'demo-nummo';
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
const suite = quote(resolve('tests/emulator/firestore.e2e.ts'));
const integrity = quote(resolve('tests/emulator/integrity.e2e.ts'));
const node = quote(process.execPath);
const command = process.argv.includes('--browser-reload')
  ? `${node} ${suite} && cd ${quote(resolve('.'))} && NUMMO_AUDIT_FIRESTORE_RELOAD=1 ${node} tests/audit/browser.mjs dist-demo 1`
  : process.argv.includes('--integrity') ? `${node} ${integrity}` : `${node} ${suite} && ${node} ${integrity}`;
const ports = { auth: 29199, firestore: 28180, hub: 24400, logging: 24500 };
try {
  writeFileSync(join(dir, 'firestore.rules'), readFileSync('firestore.rules'));
  const emulators = Object.fromEntries(Object.entries(ports).map(([name, port]) => [name, { host: '127.0.0.1', port }]));
  const config = join(dir, 'firebase.json');
  writeFileSync(config, JSON.stringify({ firestore: { rules: 'firestore.rules' }, emulators: { ...emulators, ui: { enabled: false } } }));
  const result = spawnSync(resolve('node_modules/.bin/firebase'), [
    'emulators:exec', '--only', 'auth,firestore', '--project', project, '--config', config,
    '--import', resolve('emulator-seed'), command,
  ], {
    cwd: dir,
    stdio: 'inherit',
    env: { ...process.env, CI: '1', TMPDIR: dir, AUTH_PORT: String(ports.auth), FIRESTORE_PORT: String(ports.firestore) },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
