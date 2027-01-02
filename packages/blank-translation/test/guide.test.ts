import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { parseCommand } from '../src/cli/args.ts';
import { transform } from '../src/transform/transform.ts';
import { findUnwrapped } from '../src/transform/unwrapped.ts';

const guide = readFileSync(new URL('../GUIDE.md', import.meta.url), 'utf8');
const blocks = (language: string) =>
  [...guide.matchAll(new RegExp(`\`\`\`${language}\\n(.*?)\`\`\``, 'gs'))].map(
    ([, code = '']) => code,
  );

test('every example in the guide is translated completely', () => {
  const examples = blocks('tsx');
  expect(examples.length).toBeGreaterThan(5);
  for (const code of examples) {
    const result = transform(code, 'example.tsx');
    expect(result?.messages.length, code).toBeGreaterThan(0);
    expect(result?.warnings, code).toEqual([]);
    expect(findUnwrapped(code, 'example.tsx'), code).toEqual([]);
  }
});

test('every command in the guide exists', () => {
  const commands = blocks('sh').flatMap((code) => code.trim().split('\n'));
  expect(commands.length).toBeGreaterThan(5);
  for (const line of commands) {
    const [, , ...args] = line.replace(/\s+#.*/, '').split(/\s+/);
    expect(parseCommand(args).kind, line).toBe('run');
  }
});
