import { readFileSync } from 'node:fs';

const limits = [
  { file: 'AGENTS.md', bytes: 12 * 1024, lines: 150 },
  { file: 'HANDOFF.md', bytes: 4 * 1024, lines: 50 },
];

for (const limit of limits) {
  const content = readFileSync(new URL(`../${limit.file}`, import.meta.url));
  const source = content.toString('utf8');
  const lines = source === '' ? 0 : source.replace(/\n$/, '').split('\n').length;
  const result = `${limit.file}: ${content.length}/${limit.bytes} byte, ${lines}/${limit.lines} righe`;

  if (content.length > limit.bytes || lines > limit.lines) {
    console.error(result);
    process.exitCode = 1;
  } else {
    console.log(result);
  }
}
