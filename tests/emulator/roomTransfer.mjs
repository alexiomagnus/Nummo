// Run from the repository root with node tests/emulator/roomTransfer.mjs.
// Use separate demo projects, ports, working directories and fresh Auth users.
import '../../scripts/emulatorJava.mjs';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const base = mkdtempSync(join(tmpdir(), 'nummo-transfer-'));
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
const cli = resolve('node_modules/.bin/firebase');
function emulator(name, offset, command) {
  const cwd = mkdtempSync(join(base, name));
  const ports = { auth: 19099, firestore: 18180, hub: 14500, logging: 14600 };
  const endpoints = Object.fromEntries(Object.entries(ports).map(([service, port]) => [service, { host: '127.0.0.1', port: port + offset }]));
  copyFileSync('firestore.rules', join(cwd, 'firestore.rules'));
  writeFileSync(join(cwd, 'firebase.json'), JSON.stringify({
    firestore: { rules: 'firestore.rules' }, emulators: { ...endpoints, ui: { enabled: false } },
  }));
  return { cwd, args: ['emulators:exec', '--project', 'demo-' + name, '--only', 'auth,firestore', command] };
}
try {
  const suite = [process.execPath, resolve('tests/emulator/roomTransfer.e2e.ts')].map(quote).join(' ');
  const second = emulator('second', 1, suite);
  const first = emulator('first', 0, 'cd ' + quote(second.cwd) + ' && ' + [cli, ...second.args].map(quote).join(' '));
  const result = spawnSync(cli, first.args, { cwd: first.cwd, stdio: 'inherit', env: { ...process.env, CI: '1', TMPDIR: base } });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(base, { recursive: true, force: true });
}
