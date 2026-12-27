// Only emulator commands opt in. Keep the system Java for other tools, including Android builds.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

const runtime = join(homedir(), '.local', 'share', 'nummo', 'java-25');
const bin = join(runtime, 'bin');
if (existsSync(join(bin, process.platform === 'win32' ? 'java.exe' : 'java'))) {
  process.env.JAVA_HOME = runtime;
  process.env.PATH = [bin, process.env.PATH].filter(Boolean).join(delimiter);
}
