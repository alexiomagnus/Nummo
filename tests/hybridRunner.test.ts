import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { hybridEnvironment, lockConflictMessage, promoteArchive, recoverStaleLock, removeStaleConfigs, validateArchive } from '../scripts/hybridRunner.ts';

const publicEnv: NodeJS.ProcessEnv = { NODE_ENV: 'development', EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'demo-hybrid-unit', EXPO_PUBLIC_FIREBASE_API_KEY: 'demo-key',
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo-hybrid-unit.firebaseapp.com', EXPO_PUBLIC_FIREBASE_APP_ID: 'demo-app' };
function archive(path: string, value: string) {
  mkdirSync(join(path, 'firestore_export'), { recursive: true });
  writeFileSync(join(path, 'firebase-export-metadata.json'), JSON.stringify({ version: 'test', firestore: { metadata_file: 'firestore_export/data' } }));
  writeFileSync(join(path, 'firestore_export/data'), value);
}

test('hybrid: congela ambiente sviluppo per Expo/emulatore, senza leggere la produzione', () => {
  const root = mkdtempSync(join(tmpdir(), 'nummo-env-test-'));
  try {
    writeFileSync(join(root, '.env.local'), 'EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-from-local\n');
    writeFileSync(join(root, '.env.production.local'), 'EXPO_PUBLIC_FIREBASE_PROJECT_ID=real-production\n');
    const env = hybridEnvironment(root, publicEnv);
    assert.equal(env.EXPO_PUBLIC_FIREBASE_PROJECT_ID, 'demo-from-local');
    assert.equal(env.EXPO_PUBLIC_NUMMO_BACKEND, 'hybrid');
    assert.equal(env.EXPO_NO_DOTENV, '1');
    assert.equal(env.EXPO_PUBLIC_FIRESTORE_EMULATOR, '127.0.0.1:8180');
    assert.throws(() => hybridEnvironment(root, { ...publicEnv, EXPO_PUBLIC_AUTH_EMULATOR: 'localhost:9099' }), /Auth reale/);
    writeFileSync(join(root, '.env.local'), 'EXPO_PUBLIC_NUMMO_BACKEND=cloud\n');
    assert.throws(() => hybridEnvironment(root, publicEnv), /rimuovi/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('hybrid: un archivio danneggiato non viene trattato come primo avvio vuoto', () => {
  const root = mkdtempSync(join(tmpdir(), 'nummo-archive-test-'));
  try {
    assert.equal(validateArchive(join(root, 'absent')), false);
    writeFileSync(join(root, 'unknown-data'), 'originale');
    assert.throws(() => validateArchive(root), /Originali conservati/);
    assert.equal(readFileSync(join(root, 'unknown-data'), 'utf8'), 'originale');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('hybrid: promuove solo export completi e conserva la versione precedente', () => {
  const root = mkdtempSync(join(tmpdir(), 'nummo-promote-test-'));
  const data = join(root, 'data'), stage = join(root, 'stage'), backup = join(root, 'previous');
  try {
    archive(data, 'vecchio');
    mkdirSync(stage);
    assert.throws(() => promoteArchive(data, stage, backup), /Export assente/);
    assert.equal(readFileSync(join(data, 'firestore_export/data'), 'utf8'), 'vecchio');
    assert.equal(existsSync(backup), false);
    archive(stage, 'nuovo');
    promoteArchive(data, stage, backup);
    assert.equal(readFileSync(join(data, 'firestore_export/data'), 'utf8'), 'nuovo');
    assert.equal(readFileSync(join(backup, 'firestore_export/data'), 'utf8'), 'vecchio');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('hybrid: metadati fuori dalla cartella export sono rifiutati', () => {
  const root = mkdtempSync(join(tmpdir(), 'nummo-containment-test-'));
  try {
    const stage = join(root, 'stage');
    mkdirSync(stage);
    writeFileSync(join(root, 'outside'), 'test');
    for (const file of ['../outside', join(root, 'outside'), '.']) {
      writeFileSync(join(stage, 'firebase-export-metadata.json'), JSON.stringify({ firestore: { metadata_file: file } }));
      assert.throws(() => validateArchive(stage), /Originali conservati/);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('hybrid: il lock dice se la sessione è viva e quale cartella controllare', () => {
  const lock = JSON.stringify({ pid: 4242, project: 'demo-x', session: '/r/.firebase/hybrid-AbC', started: '2026-11-25T13:20:00.000Z' });
  const live = lockConflictMessage('/r/.firebase/hybrid.lock', lock, () => true);
  assert.match(live, /in corso \(PID 4242, avviata 2026-11-25T13:20:00.000Z\)/);
  assert.doesNotMatch(live, /rimuovi il lock/);
  const dead = lockConflictMessage('/r/.firebase/hybrid.lock', lock, () => false);
  assert.match(dead, /non è più attiva/);
  assert.match(dead, /Controlla \/r\/\.firebase\/hybrid-AbC/);
  // Locks from before the session folder was recorded, and unreadable ones.
  assert.match(lockConflictMessage('/l', JSON.stringify({ pid: 10069, project: 'p' }), () => false), /PID 10069\).*cartella non registrata/);
  assert.match(lockConflictMessage('/l', 'not json', () => true), /PID sconosciuto/);
});

test('hybrid: rimuove solo le configurazioni di sessioni terminate', () => {
  const root = mkdtempSync(join(tmpdir(), 'nummo-stale-test-'));
  try {
    for (const name of ['.nummo-hybrid-111.json', '.nummo-hybrid-222.json', '.nummo-hybrid-x.json', 'firebase.json']) writeFileSync(join(root, name), '{}');
    assert.deepEqual(removeStaleConfigs(root, (pid) => pid === 222), ['.nummo-hybrid-111.json']);
    assert.equal(existsSync(join(root, '.nummo-hybrid-111.json')), false);
    for (const name of ['.nummo-hybrid-222.json', '.nummo-hybrid-x.json', 'firebase.json']) assert.equal(existsSync(join(root, name)), true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('hybrid: un lock rimasto da una sessione chiusa male recupera il salvataggio più recente senza cancellare nulla', () => {
  const root = mkdtempSync(join(tmpdir(), 'nummo-recover-test-'));
  const lockPath = join(root, '.firebase/hybrid.lock');
  const data = join(root, 'emulator-data');
  const lockFor = (session: string, pid = 4242) => JSON.stringify({ pid, project: 'demo-x', session, started: '2026-12-19T21:19:30.472Z' });
  const write = (session: string, pid?: number) => { mkdirSync(session, { recursive: true }); writeFileSync(lockPath, lockFor(session, pid)); return lockFor(session, pid); };
  const dead = () => false;
  try {
    archive(data, 'avvio');
    // Nothing saved by the session: emulator-data stays, the lock is archived in the session folder.
    const empty = join(root, '.firebase/hybrid-empty');
    let text = write(empty);
    assert.match(recoverStaleLock(root, lockPath, text, dead), /Nessun salvataggio da recuperare/);
    assert.equal(existsSync(lockPath), false);
    assert.equal(readFileSync(join(empty, 'hybrid.lock.stale'), 'utf8'), text);
    assert.equal(readFileSync(join(data, 'firestore_export/data'), 'utf8'), 'avvio');
    // Autosave only: promoted, the replaced archive kept in previous.
    const saved = join(root, '.firebase/hybrid-saved');
    text = write(saved); archive(join(saved, 'autosave'), 'automatico');
    assert.match(recoverStaleLock(root, lockPath, text, dead), /Recuperato il salvataggio automatico/);
    assert.equal(readFileSync(join(data, 'firestore_export/data'), 'utf8'), 'automatico');
    assert.equal(readFileSync(join(saved, 'previous/firestore_export/data'), 'utf8'), 'avvio');
    // The final export wins over the autosave.
    const final = join(root, '.firebase/hybrid-final');
    text = write(final); archive(join(final, 'autosave'), 'vecchio'); archive(join(final, 'export'), 'finale');
    assert.match(recoverStaleLock(root, lockPath, text, dead), /Recuperato l'export finale/);
    assert.equal(readFileSync(join(data, 'firestore_export/data'), 'utf8'), 'finale');
    assert.equal(readFileSync(join(final, 'autosave/firestore_export/data'), 'utf8'), 'vecchio');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('hybrid: i casi non lineari restano al controllo manuale e non toccano lock e dati', () => {
  const root = mkdtempSync(join(tmpdir(), 'nummo-recover-refuse-test-'));
  const lockPath = join(root, '.firebase/hybrid.lock');
  const data = join(root, 'emulator-data');
  try {
    archive(data, 'avvio');
    const session = join(root, '.firebase/hybrid-x');
    mkdirSync(session, { recursive: true });
    const lock = (value: object) => { const text = JSON.stringify(value); writeFileSync(lockPath, text); return text; };
    const cases: [string, (pid: number) => boolean, RegExp][] = [
      [lock({ pid: 4242, project: 'p', session }), () => true, /in corso/],
      ['not json', () => false, /non è più attiva/],
      [lock({ pid: 4242, project: 'p' }), () => false, /cartella non registrata/],
      [lock({ pid: 4242, project: 'p', session: join(root, 'elsewhere') }), () => false, /non è più attiva/],
      [lock({ pid: 4242, project: 'p', session: join(root, '.firebase/hybrid-missing') }), () => false, /non è più attiva/],
    ];
    for (const [text, alive, message] of cases) {
      writeFileSync(lockPath, text);
      assert.throws(() => recoverStaleLock(root, lockPath, text, alive), message);
      assert.equal(readFileSync(lockPath, 'utf8'), text);
    }
    const text = lock({ pid: 4242, project: 'p', session });
    archive(join(session, 'previous'), 'mezzo');
    assert.throws(() => recoverStaleLock(root, lockPath, text, () => false), /promozione interrotta/);
    rmSync(join(session, 'previous'), { recursive: true });
    mkdirSync(join(session, 'autosave'));
    writeFileSync(join(session, 'autosave/garbage'), 'x');
    assert.throws(() => recoverStaleLock(root, lockPath, text, () => false), /Archivio locale non valido/);
    assert.equal(existsSync(lockPath), true);
    assert.equal(readFileSync(join(data, 'firestore_export/data'), 'utf8'), 'avvio');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
