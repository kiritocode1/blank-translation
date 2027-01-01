import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { reviewCommand } from '../src/cli/review.ts';
import { blankTranslation } from '../src/index.ts';

let root = '';
let log: string[] = [];
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-review-'));
  log = [];
  await mkdir(join(root, 'locales'), { recursive: true });
  await writeFile(
    join(root, 'locales/de.json'),
    JSON.stringify({ aaaa1111: { source: 'Save', target: 'Speichern', state: 'review' } }),
  );
});
afterEach(() => rm(root, { recursive: true, force: true }));

const review = (extra: { accept?: string[]; reject?: string[] }) =>
  reviewCommand({
    root,
    log: (line) => log.push(line),
    config: blankTranslation({
      sourceLocale: 'en',
      locales: ['en', 'de'],
      model: async () => ({}),
    }),
    ...extra,
  });

test.each([
  ['accept', { accept: [''] }],
  ['reject', { reject: ['  '] }],
])('an empty key for --%s changes nothing, instead of matching every key', async (flag, extra) => {
  expect(await review(extra)).toBe(false);
  expect(log).toContain(
    `error  --${flag} got an empty key. Give a key, the start of one, or "all"`,
  );
  expect(JSON.parse(await readFile(join(root, 'locales/de.json'), 'utf8')).aaaa1111.state).toBe(
    'review',
  );
});

test('a context copied into the translation is found by review too, so it cannot be approved', async () => {
  await mkdir(join(root, 'src'), { recursive: true });
  await writeFile(
    join(root, 'src/page.tsx'),
    'import { T } from \'blank-translation/react\';\nexport const P = () => <T context="Placeholder of the search field in the inbox">Save</T>;',
  );
  const { scan } = await import('../src/cli/scan.ts');
  const [message] = [...(await scan(root)).messages.values()];
  await writeFile(
    join(root, 'locales/de.json'),
    JSON.stringify({
      [message?.id ?? '']: {
        source: 'Save',
        target: 'Speichern (placeholder of the search field in the inbox)',
        state: 'review',
      },
    }),
  );
  expect(await review({ accept: ['all'] })).toBe(true);
  expect(log.join('\n')).toContain('context-leaked');
  const saved = JSON.parse(await readFile(join(root, 'locales/de.json'), 'utf8'));
  expect(saved[message?.id ?? ''].state).toBe('review');
});

test('a text without a glossary word cannot be approved', async () => {
  const withTerms = (accept: string[]) =>
    reviewCommand({
      root,
      log: (line) => log.push(line),
      config: blankTranslation({
        sourceLocale: 'en',
        locales: ['en', 'de'],
        model: async () => ({}),
        terms: { save: { de: 'sichern' } },
      }),
      accept,
    });
  expect(await withTerms(['aaaa'])).toBe(false);
  expect(log.join('\n')).toContain('cannot be approved: term-missing: "save" should be sichern');
  expect(JSON.parse(await readFile(join(root, 'locales/de.json'), 'utf8')).aaaa1111.state).toBe(
    'review',
  );
});

test.each([
  ['a short label', 'Save', 'a label of one or two words'],
  ['a longer text', 'Your order was sent today', 'the reason was not saved'],
])('%s that no check objects to still says why it may wait', async (_, source, reason) => {
  await writeFile(
    join(root, 'locales/de.json'),
    JSON.stringify({ aaaa1111: { source, target: 'Heute verschickt', state: 'review' } }),
  );
  expect(await review({})).toBe(true);
  expect(log.join('\n')).toContain(reason);
});
