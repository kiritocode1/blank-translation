import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseLocaleFileStrict } from '../src/cli/services.ts';
import { parseLocaleFile } from '../src/locale-files.ts';

const dist = join(import.meta.dirname, '../dist');

// Files that apps, browsers, Workers and bundler hooks load. Effect may only be in dist/cli.js.
const APP_ENTRIES = [
  'index',
  'ai-sdk',
  'claude',
  'codex',
  'opencode',
  'local',
  'editor',
  'react',
  'react-server',
  'react-provider',
  'react-marker',
  'server',
  'request',
  'vite',
  'next',
  'next-loader',
];
// Strings that only Effect's own code contains.
const EFFECT = /~effect\/|Semaphore|interruptUnsafe/;

/** The entry and every chunk it imports, directly or through another chunk. */
function filesOf(entry: string): string[] {
  const seen = new Set<string>();
  const stack = [`${entry}.js`];
  while (stack.length) {
    const file = stack.pop() ?? '';
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(join(dist, file), 'utf8');
    for (const [, chunk = ''] of code.matchAll(/from\s*"\.\/([^"]+)"/g)) stack.push(chunk);
  }
  return [...seen];
}

// `pnpm check` builds before it tests. Run `pnpm build` first to run this alone.
describe.skipIf(!existsSync(join(dist, 'cli.js')))('the Effect boundary in dist', () => {
  test.each(APP_ENTRIES)('%s imports no Effect code', (entry) => {
    const withEffect = filesOf(entry).filter((file) =>
      EFFECT.test(readFileSync(join(dist, file), 'utf8')),
    );
    expect(withEffect).toEqual([]);
  });

  test('the command contains Effect, so the test above can see it', () => {
    expect(EFFECT.test(readFileSync(join(dist, 'cli.js'), 'utf8'))).toBe(true);
  });
});

describe('the two locale file readers agree', () => {
  const entry = (state: string) => ({ source: 'Save', target: 'Speichern', state });
  test.each([
    ['an empty file', {}, true],
    ['an accepted entry', { a: entry('accepted') }, true],
    ['an entry with a note', { a: { ...entry('review'), note: 'mine' } }, true],
    ['an unknown state', { a: entry('done') }, false],
    ['a missing target', { a: { source: 'Save', state: 'accepted' } }, false],
    ['a number as source', { a: { ...entry('accepted'), source: 1 } }, false],
    ['null as an entry', { a: null }, false],
    ['an array', [], false],
  ])('%s', (_, value, valid) => {
    const content = JSON.stringify(value);
    const accepts = (parse: (content: string, path: string) => unknown) => {
      try {
        parse(content, 'de.json');
        return true;
      } catch {
        return false;
      }
    };
    expect(accepts(parseLocaleFileStrict)).toBe(valid);
    expect(accepts(parseLocaleFile)).toBe(valid);
  });

  test('broken JSON is invalid for both, with the same message', () => {
    expect(() => parseLocaleFileStrict('{ broken', 'de.json')).toThrow('de.json is not valid JSON');
    expect(() => parseLocaleFile('{ broken', 'de.json')).toThrow('de.json is not valid JSON');
  });
});
