import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProjectEnv } from '@expo/env';
import { FIREBASE_KEYS, devFileProblems } from './envPolicy.ts';
import { hybridEndpoint, probeEndpoint, checkHybridEndpoint } from './hybridPreflight.ts';
import type { Endpoint } from '../src/services/backendConfig.ts';
import { parseEnv } from 'node:util';

const toolRoot = fileURLToPath(new URL('..', import.meta.url));
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const localHost = (host: string) => host === 'localhost' || host === '127.0.0.1';

export function hybridEnvironment(root: string, shell: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const files = ['.env', '.env.local', '.env.development', '.env.development.local'];
  const problems = files.filter((file) => existsSync(join(root, file)))
    .flatMap((file) => devFileProblems(file, parseEnv(readFileSync(join(root, file), 'utf8'))));
  if (problems.length) throw new Error(problems.join('\n'));
  // Use Expo's existing parser (including expansion and file precedence), then freeze
  // the same configuration for Expo and the emulator. Never load production dotenv.
  const loaded = parseProjectEnv(root, { mode: 'development', systemEnv: { ...shell } }).env;
  const env: NodeJS.ProcessEnv = { ...shell, ...loaded, NODE_ENV: 'development', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_NUMMO_BACKEND: 'hybrid' };
  for (const key of FIREBASE_KEYS) if (!env[key]?.trim()) throw new Error(`${key} mancante: configura .env.local.`);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(env.EXPO_PUBLIC_FIREBASE_PROJECT_ID!)) throw new Error('ID progetto Firebase non valido.');
  if (env.EXPO_PUBLIC_AUTH_EMULATOR || env.EXPO_PUBLIC_FUNCTIONS_EMULATOR) throw new Error('Hybrid richiede Auth reale, senza emulatori Auth/Functions.');
  const endpoint = hybridEndpoint(env.EXPO_PUBLIC_FIRESTORE_EMULATOR);
  env.EXPO_PUBLIC_FIRESTORE_EMULATOR = `${endpoint.host}:${endpoint.port}`;
  return env;
}

async function localJson(url: string): Promise<any> {
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' || !localHost(parsed.hostname) || parsed.username || parsed.password) throw new Error('Hub non locale.');
  const response = await fetch(parsed, { signal: AbortSignal.timeout(1500), redirect: 'error' });
  if (!response.ok) throw new Error(`Hub locale: HTTP ${response.status}.`);
  return response.json();
}

// The project-specific locator is written by Firebase CLI. Match both its live PID
// and its registered Firestore endpoint; an open TCP port alone is insufficient.
export async function inspectHybridEmulator(project: string, endpoint: Endpoint, pid?: number): Promise<boolean> {
  try { await probeEndpoint(endpoint); } catch { return false; }
  try {
    const locator = json(join(tmpdir(), `hub-${project}.json`));
    for (const origin of locator.origins ?? []) {
      try {
        const hub = await localJson(`${origin}/`);
        if (hub.pid !== locator.pid || (pid !== undefined && hub.pid !== pid)) continue;
        const mapping = await localJson(`${origin}/emulators`);
        if (!localHost(mapping.firestore?.host) || mapping.firestore?.port !== endpoint.port) continue;
        // A real Firestore request ensures the listener is ready, not just bound.
        const result = await fetch(`http://${endpoint.host}:${endpoint.port}/v1/projects/${project}/databases/(default)/documents/config/owner`, {
          headers: { Authorization: 'Bearer owner' }, // Local emulator marker, no real credential.
          signal: AbortSignal.timeout(1500), redirect: 'error',
        });
        if (result.status === 200 || result.status === 404) return true;
      } catch { /* Try the other local hub origin. */ }
    }
  } catch { /* Missing/stale locator or an unrelated service: never reuse it. */ }
  throw new Error('La porta Firestore è occupata, ma il servizio non è riconosciuto come emulatore del progetto previsto. Nessun processo esistente è stato modificato.');
}

type Exit = { code: number | null; signal?: NodeJS.Signals | null; error?: Error };
type Managed = { child: ChildProcess; done: Promise<Exit>; result?: Exit };
function launch(command: string[], root: string, env: NodeJS.ProcessEnv, output?: (text: string) => void): Managed {
  const child = spawn(command[0]!, command.slice(1), { cwd: root, env, detached: process.platform !== 'win32', windowsHide: true,
    stdio: output ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
  const managed: Managed = { child, done: new Promise<Exit>((done) => {
    child.once('error', (error) => done({ code: null, error }));
    child.once('exit', (code, signal) => done({ code, signal }));
  }) };
  void managed.done.then((result) => { managed.result = result; });
  if (output) {
    child.stdout!.on('data', (data: Buffer) => output(data.toString()));
    child.stderr!.on('data', (data: Buffer) => output(data.toString()));
  }
  return managed;
}

async function stop(managed: Managed | undefined, timeout: number): Promise<void> {
  if (!managed) return;
  if (process.platform === 'win32') {
    if (!managed.result && managed.child.pid) {
      const killer = spawn('taskkill.exe', ['/PID', String(managed.child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      await new Promise<void>((done, reject) => {
        killer.once('error', reject);
        killer.once('exit', (code) => code === 0 || managed.result ? done() : reject(new Error('Arresto dei processi hybrid non riuscito.')));
      });
    }
    await managed.done;
    return;
  }
  if (!managed.result) {
    // Signal only the CLI first: Java must remain alive until export completes.
    managed.child.kill('SIGINT');
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([managed.done, new Promise<void>((done) => { timer = setTimeout(done, timeout); })]);
    clearTimeout(timer);
  }
  // Reap descendants even if the CLI crashed. This group belongs only to us.
  if (managed.child.pid) {
    try { process.kill(-managed.child.pid, 'SIGKILL'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ESRCH') throw e; }
  }
  await managed.done;
}

export function validateArchive(path: string): boolean {
  if (!existsSync(path) || readdirSync(path).length === 0) return false;
  try {
    const metadata = json(join(path, 'firebase-export-metadata.json'));
    if (Object.keys(metadata).some((key) => !['version', 'firestore'].includes(key))) throw new Error('Archivio multi-servizio.');
    const file = metadata.firestore?.metadata_file;
    if (typeof file !== 'string') throw new Error('Metadati non validi.');
    const inside = relative(resolve(path), resolve(path, file));
    if (!inside || inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)) throw new Error('Metadati non validi.');
    if (!existsSync(resolve(path, file))) throw new Error('Export incompleto.');
    return true;
  } catch {
    throw new Error(`Archivio locale non valido o non limitato a Firestore: ${path}. Originali conservati; nessun avvio con dati vuoti.`);
  }
}

export function promoteArchive(data: string, exported: string, backup: string): void {
  if (!validateArchive(exported)) throw new Error(`Export assente: originali conservati in ${data}; controlla ${exported}.`);
  if (existsSync(data)) renameSync(data, backup);
  try { renameSync(exported, data); }
  catch (error) { if (existsSync(backup)) renameSync(backup, data); throw error; }
}

// Full export through the running emulator's REST API, independent of the CLI's export-on-exit: used for the periodic autosave
// and on Windows, where kill('SIGINT') ends the CLI without its exit handler. The CLI writes the same metadata layout.
export async function exportSnapshot(endpoint: Endpoint, project: string, target: string): Promise<boolean> {
  mkdirSync(target, { recursive: true });
  const response = await fetch(`http://${endpoint.host}:${endpoint.port}/emulator/v1/projects/${project}:export`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ database: `projects/${project}/databases/(default)`, export_directory: target, export_name: 'firestore_export' }),
    signal: AbortSignal.timeout(45000), redirect: 'error',
  });
  if (!response.ok) throw new Error(`Export locale fallito: HTTP ${response.status}.`);
  writeFileSync(join(target, 'firebase-export-metadata.json'), JSON.stringify({ firestore: {
    path: 'firestore_export', metadata_file: 'firestore_export/firestore_export.overall_export_metadata',
  } }));
  return validateArchive(target);
}

// Replaces `<session>/autosave` only with a complete snapshot: the new export goes to a sibling folder first.
async function autosaveSession(endpoint: Endpoint, project: string, session: string): Promise<void> {
  const next = join(session, 'autosave-next'), current = join(session, 'autosave'), old = join(session, 'autosave-old');
  rmSync(next, { recursive: true, force: true });
  if (!await exportSnapshot(endpoint, project, next)) throw new Error('Salvataggio automatico vuoto.');
  rmSync(old, { recursive: true, force: true });
  if (existsSync(current)) renameSync(current, old);
  renameSync(next, current);
  rmSync(old, { recursive: true, force: true });
}

// Contents of `.firebase/hybrid.lock`: who holds the local archive and where its export goes. `session` and `started` are written
// once the session folder exists (locks from before 26 November have only `pid` and `project`).
export type HybridLock = { pid: number; project: string; session?: string; started?: string };

const processAlive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
};

// Emulator configurations `.nummo-hybrid-<pid>.json` left by sessions that ended without their cleanup (terminal closed,
// SIGKILL, crash). Only files whose process is gone are removed: a live session keeps its own.
export function removeStaleConfigs(root: string, alive: (pid: number) => boolean = processAlive): string[] {
  const removed: string[] = [];
  for (const name of readdirSync(root)) {
    const match = /^\.nummo-hybrid-(\d+)\.json$/.exec(name);
    if (!match || alive(Number(match[1]))) continue;
    rmSync(join(root, name), { force: true });
    removed.push(name);
  }
  return removed;
}

// Why a new start is refused, from the lock found on disk: a live holder means another session is running; a dead one means a
// session stopped without confirming its export (or was killed), and says which folder to inspect before removing the lock.
export function lockConflictMessage(lockPath: string, text: string, alive: (pid: number) => boolean = processAlive): string {
  let lock: Partial<HybridLock> = {};
  try { lock = JSON.parse(text) as Partial<HybridLock>; } catch { /* Unreadable: treated as an unknown holder. */ }
  const pid = Number.isInteger(lock.pid) && (lock.pid as number) > 0 ? lock.pid as number : null;
  const since = typeof lock.started === 'string' ? `, avviata ${lock.started}` : '';
  const folder = typeof lock.session === 'string' ? lock.session : '.firebase/hybrid-* (cartella non registrata nel lock)';
  if (pid !== null && alive(pid)) {
    return `Un'altra sessione hybrid è in corso (PID ${pid}${since}) e gestisce l'archivio locale (${lockPath}). Fermala con Ctrl+C nel suo terminale.`;
  }
  return `Una sessione hybrid precedente (PID ${pid ?? 'sconosciuto'}${since}) non è più attiva e non ha confermato l'export: il lock ${lockPath} è rimasto. `
    + `Controlla ${folder} (export, autosave, previous) e il log nel suo terminale, recupera il backup appropriato, poi rimuovi il lock. emulator-data/ non è stato toccato.`;
}

// A lock left by a session that is gone (terminal closed before 21 December, power off, kill -9, crash). The session imported
// emulator-data/ at its start, so its own final export, or else its latest autosave, is newer: promote it, keeping the replaced
// archive in `<session>/previous`, and archive the lock in the session folder. Nothing is deleted. Every case that is not plain
// (live or unknown holder, session folder missing or outside .firebase/, an existing `previous` from a half-done promotion,
// an invalid archive) keeps the refusal with the manual procedure. Returns what was done.
export function recoverStaleLock(root: string, lockPath: string, text: string, alive: (pid: number) => boolean = processAlive): string {
  const refuse = (detail?: string): never => {
    throw new Error(lockConflictMessage(lockPath, text, alive) + (detail ? `\n${detail}` : ''));
  };
  let lock: Partial<HybridLock> = {};
  try { lock = JSON.parse(text) as Partial<HybridLock>; } catch { refuse(); }
  const pid = Number.isInteger(lock.pid) && (lock.pid as number) > 0 ? lock.pid as number : null;
  if (pid === null || alive(pid) || typeof lock.session !== 'string') refuse();
  const session = resolve(lock.session as string);
  const inside = relative(join(resolve(root), '.firebase'), session);
  if (!/^hybrid-[^/\\]+$/.test(inside) || !existsSync(session)) refuse();
  const previous = join(session, 'previous');
  if (existsSync(previous)) refuse(`${previous} esiste già: promozione interrotta, serve un controllo manuale.`);
  const data = join(root, 'emulator-data');
  let source: { path: string; label: string } | undefined;
  try {
    validateArchive(data);
    for (const [name, label] of [['export', "l'export finale"], ['autosave', 'il salvataggio automatico']] as const) {
      const path = join(session, name);
      if (validateArchive(path)) { source = { path, label: `${label} del ${statSync(path).mtime.toLocaleString('it-IT')}` }; break; }
    }
  } catch (error) { refuse(error instanceof Error ? error.message : undefined); }
  if (source) promoteArchive(data, source.path, previous);
  let archived = join(session, 'hybrid.lock.stale');
  if (existsSync(archived)) archived = join(session, `hybrid.lock.stale-${Date.now()}`);
  renameSync(lockPath, archived);
  const since = typeof lock.started === 'string' ? `, avviata ${lock.started}` : '';
  return `Hybrid: la sessione precedente (PID ${pid}${since}) si è chiusa senza arresto ordinato. `
    + (source
      ? `Recuperato ${source.label} in emulator-data/ (le modifiche successive non erano salvate); archivio sostituito in ${previous}.`
      : 'Nessun salvataggio da recuperare: emulator-data/ resta com\'era.')
    + ` Lock archiviato in ${archived}.`;
}

type Options = {
  root: string; env?: NodeJS.ProcessEnv; expoArgs?: string[];
  // Commands may be replaced by the integration harness; never exposed as CLI flags.
  expoCommand?: string[]; firebaseCommand?: string[]; startupMs?: number; autosaveMs?: number;
};
export async function runHybrid(options: Options): Promise<void> {
  const { root } = options;
  const env = hybridEnvironment(root, options.env ?? process.env);
  const endpoint = hybridEndpoint(env.EXPO_PUBLIC_FIRESTORE_EMULATOR);
  const project = env.EXPO_PUBLIC_FIREBASE_PROJECT_ID!;
  let emulator: Managed | undefined, expo: Managed | undefined;
  let session: string | undefined, configPath: string | undefined, lock: string | undefined;
  let ready = false, exported = false, stopping = false, recoveryRequired = false;
  let primaryError: unknown;
  let signalStop!: () => void;
  let autosave: ReturnType<typeof setInterval> | undefined;
  let saving: Promise<void> = Promise.resolve();
  const interrupted = new Promise<void>((done) => { signalStop = () => { stopping = true; done(); }; });
  // SIGHUP is the terminal window closing: without a handler Node exits at once, skipping the export and leaving the lock.
  // Writes to the closed terminal then fail (EIO/EPIPE): ignore them so the shutdown below still runs to the end.
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
  const ignoreOutputError = () => {};
  for (const signal of signals) process.on(signal, signalStop);
  process.stdout.on('error', ignoreOutputError); process.stderr.on('error', ignoreOutputError);
  try {
    const lockPath = join(root, '.firebase', 'hybrid.lock');
    if (await inspectHybridEmulator(project, endpoint)) {
      console.log('Hybrid: riutilizzo Firestore locale del progetto previsto; non verrà arrestato da questo comando.');
      if (existsSync(lockPath)) {
        let holder: Partial<HybridLock> = {};
        try { holder = JSON.parse(readFileSync(lockPath, 'utf8')) as Partial<HybridLock>; } catch { /* Unknown holder. */ }
        if (Number.isInteger(holder.pid) && !processAlive(holder.pid as number)) {
          console.warn(`Hybrid: questo emulatore è rimasto da una sessione terminata (PID ${holder.pid}): nessuno salverà i suoi dati all'arresto. `
            + 'Per conservarli fermalo dopo un export manuale (firebase emulators:export), poi riavvia npm run dev.');
        }
      }
    } else {
      if (stopping) return;
      const data = join(root, 'emulator-data');
      mkdirSync(join(root, '.firebase'), { recursive: true });
      const held: HybridLock = { pid: process.pid, project };
      try { writeFileSync(lockPath, JSON.stringify(held), { flag: 'wx' }); lock = lockPath; }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        let text = '';
        try { text = readFileSync(lockPath, 'utf8'); } catch { /* Removed meanwhile: the message stays generic. */ }
        console.log(recoverStaleLock(root, lockPath, text));
        writeFileSync(lockPath, JSON.stringify(held), { flag: 'wx' }); lock = lockPath;
      }
      const hasData = validateArchive(data);
      removeStaleConfigs(root);
      session = mkdtempSync(join(root, '.firebase', 'hybrid-'));
      writeFileSync(lockPath, JSON.stringify({ ...held, session, started: new Date().toISOString() } satisfies HybridLock));
      const firebase = json(join(root, 'firebase.json'));
      firebase.emulators = { ...firebase.emulators, singleProjectMode: true,
        firestore: { ...firebase.emulators?.firestore, host: '127.0.0.1', port: endpoint.port } };
      configPath = join(root, `.nummo-hybrid-${process.pid}.json`);
      writeFileSync(configPath, JSON.stringify(firebase));
      const cliEnv: NodeJS.ProcessEnv = { ...env, XDG_CONFIG_HOME: join(session, 'cli-config') };
      delete cliEnv.FIREBASE_TOKEN; delete cliEnv.GOOGLE_APPLICATION_CREDENTIALS;
      console.log('Hybrid: avvio Firestore locale' + (hasData ? ' con import dei dati persistenti.' : ' (nessun archivio precedente).'));
      let outputTail = '';
      emulator = launch([...(options.firebaseCommand ?? [process.execPath, join(toolRoot, 'node_modules/firebase-tools/lib/bin/firebase.js')]),
        'emulators:start', '--only', 'firestore', '--project', project, '--config', configPath,
        ...(hasData ? ['--import', data] : []), '--export-on-exit', join(session, 'export')], root, cliEnv, (text) => {
        process.stdout.write(text);
        outputTail = (outputTail + text).slice(-4000);
        if (outputTail.includes('Export complete.')) exported = true;
      });
      const deadline = Date.now() + (options.startupMs ?? 90000);
      while (!ready && !stopping && Date.now() < deadline) {
        if (emulator.result) throw new Error(`Firestore terminato durante l'avvio (codice ${emulator.result.code ?? 'errore'}). Controlla il log sopra; dati originali intatti.`);
        try { ready = await inspectHybridEmulator(project, endpoint, emulator.child.pid); } catch { /* Still starting. */ }
        if (!ready) await Promise.race([pause(250), interrupted]);
      }
      if (!ready && !stopping) throw new Error('Timeout di avvio Firestore. Controlla Java e le porte di firebase.json; dati originali intatti.');
      // Covers what no signal handler can: power off (systemd stops the emulator together with this process), kill -9, crashes.
      // The next start promotes the latest snapshot (recoverStaleLock).
      let warned = false;
      const owned = emulator, folder = session;
      autosave = setInterval(() => {
        saving = saving.then(async () => {
          if (stopping || owned.result) return;
          try { await autosaveSession(endpoint, project, folder); }
          catch (error) {
            if (!warned) console.warn(`Hybrid: salvataggio automatico non riuscito (${error instanceof Error ? error.message : 'errore'}); riprovo.`);
            warned = true;
          }
        });
      }, options.autosaveMs ?? 120000);
    }
    if (stopping) return;
    await checkHybridEndpoint(env.EXPO_PUBLIC_FIRESTORE_EMULATOR);
    console.log('Hybrid: Firestore pronto; avvio Expo con Authentication reale e database locale.');
    expo = launch(options.expoCommand ?? [process.execPath, join(toolRoot, 'node_modules/expo/bin/cli'),
      'start', '--web', '--host', 'localhost', ...(options.expoArgs ?? [])], root, env);
    const result = await Promise.race([
      expo.done.then((result) => ({ service: 'Expo', result })),
      ...(emulator ? [emulator.done.then((result) => ({ service: 'Firestore', result }))] : []),
      interrupted.then(() => null),
    ]);
    if (result && (result.service === 'Firestore' || result.result.error || result.result.code !== 0)) {
      throw new Error(`${result.service} terminato (codice ${result.result.code ?? result.result.signal ?? 'errore'}). Arresto dei soli processi gestiti.`);
    }
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    try {
      if (emulator && ready) recoveryRequired = true;
      clearInterval(autosave);
      await saving;
      // Windows kill('SIGINT') terminates the CLI without its export-on-exit handler.
      // Save through the owned emulator before stopping its process tree.
      if (process.platform === 'win32' && emulator && ready && !emulator.result) {
        try { exported = await exportSnapshot(endpoint, project, join(session!, 'export')); }
        catch (error) { throw new Error(`${error instanceof Error ? error.message : 'Export locale fallito.'} Lock conservato.`); }
      }
      try { await stop(expo, 5000); } finally { await stop(emulator, 60000); }
      if (emulator && ready) {
        recoveryRequired = true;
        if (!exported || (process.platform !== 'win32' && emulator.result?.code !== 0)) throw new Error(`${primaryError instanceof Error ? primaryError.message + '\n' : ''}Export Firestore non confermato. Archivio precedente intatto; verifica ${session} prima di riavviare. Lock conservato per evitare un riavvio con dati precedenti.`);
        promoteArchive(join(root, 'emulator-data'), join(session!, 'export'), join(session!, 'previous'));
        recoveryRequired = false;
        console.log(`Hybrid: dati salvati in emulator-data/. Copia precedente conservata in ${session}/previous, se presente.`);
      }
    } catch (cleanupError) {
      if (primaryError instanceof Error && cleanupError instanceof Error && !cleanupError.message.includes(primaryError.message)) {
        throw new Error(`${primaryError.message}\n${cleanupError.message}`);
      }
      throw cleanupError;
    } finally {
      if (configPath) rmSync(configPath, { force: true });
      if (lock && !recoveryRequired) rmSync(lock, { force: true });
      for (const signal of signals) process.off(signal, signalStop);
      process.stdout.off('error', ignoreOutputError); process.stderr.off('error', ignoreOutputError);
    }
  }
}
