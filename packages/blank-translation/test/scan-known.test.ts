import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type KnownFiles, scan } from '../src/cli/scan.ts';

const reads = vi.hoisted((): string[] => []);
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof import('node:fs/promises')>();
  return {
    ...fs,
    readFile: (path: string, encoding: 'utf8') => {
      reads.push(path);
      return fs.readFile(path, encoding);
    },
  };
});

let root = '';
const page = (name: string, text: string) =>
  writeFile(
    join(root, name),
    `import { T } from 'blank-translation/react';\nexport const P = () => <T>${text}</T>;`,
  );
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-scan-'));
  await mkdir(join(root, 'src'));
  await page('src/a.tsx', 'Inbox');
  await page('src/b.tsx', 'Inbox');
  await writeFile(join(root, 'src/c.ts'), 'export const c = 1;');
});
afterEach(() => rm(root, { recursive: true, force: true }));

test('a second scan reads only what changed, and finds the same as a first one', async () => {
  const known: KnownFiles = new Map();
  const first = await scan(root, [], known);
  expect(await scan(root, [], known)).toEqual(first);
  reads.length = 0;
  await scan(root, [], known);
  expect(reads).toEqual([]);

  // The same length and the old modification time, as some tools leave it.
  await page('src/b.tsx', 'Draft');
  await utimes(join(root, 'src/b.tsx'), 0, 0);
  await rm(join(root, 'src/a.tsx'));
  const again = await scan(root, [], known);
  expect(reads).toEqual([join(root, 'src/b.tsx')]);
  expect([...again.messages.values()].map((m) => [m.source, m.places])).toEqual([
    ['Draft', ['src/b.tsx:2']],
  ]);
  expect(again).toEqual(await scan(root));
});
