import { runHybrid } from '../../scripts/hybridRunner.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2]!;
const mode = process.argv[3];
process.on('message', (message) => { if (message === 'stop') process.emit('SIGINT'); });
// Do not keep the fixture alive solely for the Windows shutdown channel.
process.channel?.unref();
process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR = `127.0.0.1:${readFileSync(join(root, 'endpoint'), 'utf8')}`;
const expoCommand = [process.execPath, '-e',
  // Exits on its own when the runner is killed (kill -9 test), like a terminal-bound process would.
  "console.log('TEST_EXPO_READY'); process.on('SIGINT',()=>process.exit(0)); const p=process.ppid; setInterval(()=>{ if (process.ppid!==p) process.exit(0); },300)"];
// Deliberately crash a fake CLI after it has spawned a listening descendant:
// the runner must reap that process group even though its parent already exited.
const orphan = `const s=require('node:net').createServer(); s.listen(0,'127.0.0.1',()=>{require('node:fs').writeFileSync(${JSON.stringify(join(root, 'orphan-port'))},String(s.address().port)); process.send('ready');});`;
const failure = `const c=require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(orphan)}],{stdio:['ignore','ignore','ignore','ipc']}); c.on('message',()=>process.exit(17));`;
try {
  await runHybrid({ root, expoCommand: mode === 'expo-failure' ? [process.execPath, '-e', 'process.exit(19)'] : expoCommand,
    ...(mode === 'autosave' ? { autosaveMs: 1000 } : {}),
    ...(mode === 'failure' ? { firebaseCommand: [process.execPath, '-e', process.platform === 'win32' ? 'process.exit(17)' : failure, '--'] } : {}) });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
