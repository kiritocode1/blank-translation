import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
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

/** Builds an app that loads `locales/de.json`, and returns all the code that a visitor can get. */
async function builtCode(app: string): Promise<string> {
  const input = join(app, 'main.js');
  await writeFile(
    input,
    `import('./translations/de.json').then((file) => console.log(file.default));`,
  );
  await build({
    root: app,
    configFile: false,
    logLevel: 'silent',
    plugins: [blankTranslation({ translate: false })],
    build: { rollupOptions: { input } },
  });
  const assets = join(app, 'dist/assets');
  const names = await readdir(assets);
  return (await Promise.all(names.map((name) => readFile(join(assets, name), 'utf8')))).join();
}
const german = JSON.stringify({
  a: { source: 'The source text', target: 'Ein Entwurf', state: 'review' },
  b: { source: 'Another source', target: 'Fertig', state: 'accepted' },
});

describe('a Vite build leaves source texts and drafts out', () => {
  const folder = `directory: 'translations', model: async () => ({})`;

  test('also in a folder that only the setup file names', async () => {
    await setup(folder);
    await mkdir(join(root, 'translations'));
    await writeFile(join(root, 'translations/de.json'), german);
    const code = await builtCode(root);
    expect(code).toContain('Fertig');
    expect(code).not.toMatch(/The source text|Another source|Ein Entwurf/);
  });

  test('also in a folder that apps share by a link', async () => {
    const app = join(root, 'app');
    await mkdir(join(root, 'shared'));
    await mkdir(app);
    await writeFile(join(root, 'shared/de.json'), german);
    // Windows needs no rights for this kind of link.
    await symlink(join(root, 'shared'), join(app, 'translations'), 'junction');
    await setup(folder, 'app/translation.ts');
    const code = await builtCode(app);
    expect(code).toContain('Fertig');
    expect(code).not.toMatch(/The source text|Another source|Ein Entwurf/);
  });
});
