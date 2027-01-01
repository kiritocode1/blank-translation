import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { localeDirectory } from '../src/setup-file.ts';
import { blankTranslation } from '../src/vite.ts';

let root = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-setup-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

const setup = (fields: string, name = 'translation.ts') =>
  writeFile(
    join(root, name),
    `import { blankTranslation as make } from 'blank-translation';
type Unused = { directory: string };
export const bt = make({ sourceLocale: 'en', locales: ['en', 'de'], ${fields} });`,
  );

test('the folder comes from the setup file', async () => {
  expect(localeDirectory(root)).toBe(join(root, 'locales'));
  await setup('model');
  expect(localeDirectory(root)).toBe(join(root, 'locales'));
  await setup(`directory: 'translations', model`);
  expect(localeDirectory(root)).toBe(join(root, 'translations'));
  expect(localeDirectory(root, 'other')).toBe(join(root, 'other'));
});

test('a computed folder is an error that says what to do, unless the plugin has it', async () => {
  await setup('directory: folder, model');
  expect(() => localeDirectory(root)).toThrow('"directory" in translation.ts must be fixed text');
  expect(localeDirectory(root, 'other')).toBe(join(root, 'other'));
});

test('a Vite build leaves source texts and drafts out, also in a folder that only the setup file names', async () => {
  await setup(`directory: 'translations', model: async () => ({})`);
  await mkdir(join(root, 'translations'));
  await writeFile(
    join(root, 'translations/de.json'),
    JSON.stringify({
      a: { source: 'The source text', target: 'Ein Entwurf', state: 'review' },
      b: { source: 'Another source', target: 'Fertig', state: 'accepted' },
    }),
  );
  await writeFile(
    join(root, 'main.js'),
    `import('./translations/de.json').then((file) => console.log(file.default));`,
  );
  await build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [blankTranslation({ translate: false })],
    build: { rollupOptions: { input: join(root, 'main.js') } },
  });
  const assets = join(root, 'dist/assets');
  const names = await readdir(assets);
  const code = (
    await Promise.all(names.map((name) => readFile(join(assets, name), 'utf8')))
  ).join();
  expect(code).toContain('Fertig');
  expect(code).not.toMatch(/The source text|Another source|Ein Entwurf/);
});
