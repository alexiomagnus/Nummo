import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// Paper's portal loses the currency of the archive: every panel must go through src/components/Portal.tsx.
test('i pannelli usano il Portal dell’app, che porta con sé la valuta dell’archivio', () => {
  const files = ['App.tsx', ...readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.tsx')).map((name) => `src/${name.replaceAll('\\', '/')}`)];
  const direct = files.filter((file) => /import \{[^}]*\bPortal\b[^}]*\} from 'react-native-paper'/.test(readFileSync(file, 'utf8')));
  assert.deepEqual(direct, ['src/components/Portal.tsx']);
});
