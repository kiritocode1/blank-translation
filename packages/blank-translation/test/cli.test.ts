import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { checkCommand, translateCommand } from '../src/cli/commands.ts';
import { addVitePlugin, wrapNextConfig } from '../src/cli/edit-code.ts';
import { initCommand } from '../src/cli/init.ts';
import { stripJsonComments } from '../src/cli/load-config.ts';
import { reviewCommand } from '../src/cli/review.ts';
import { scan } from '../src/cli/scan.ts';
import { lockPath } from '../src/cli/store.ts';
import { blankTranslation, type Model } from '../src/index.ts';
import { compactLocaleFile } from '../src/locale-files.ts';
import type { LocaleEntry } from '../src/locales.ts';

let root = '';
let log: string[] = [];
let asked: string[] = [];
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-'));
  await mkdir(join(root, 'src'));
  log = [];
  asked = [];
});
afterEach(() => rm(root, { recursive: true }));

const page = (jsx: string) =>
  writeFile(
    join(root, 'src/page.tsx'),
    `import { T } from 'blank-translation/react';\nexport const Page = () => <>${jsx}</>;`,
  );
const german: Model = async ({ messages }) => {
  asked.push(...messages.map((m) => m.source));
  return Object.fromEntries(messages.map((m) => [m.id, m.source.replace('Save', 'Speichern')]));
};
const options = (model = german) => ({
  root,
  log: (line: string) => log.push(line),
  config: blankTranslation({ sourceLocale: 'en', locales: ['en', 'de'], model }),
});
const file = () => join(root, 'locales/de.json');
const entries = async () =>
  Object.values(JSON.parse(await readFile(file(), 'utf8')) as Record<string, LocaleEntry>);

test('translates new text once and writes the files', async () => {
  await page('<T>Save</T><T>Save</T>');
  expect(await translateCommand(options())).toBe(true);
  expect(await entries()).toEqual([{ source: 'Save', target: 'Speichern', state: 'accepted' }]);
  expect(await readFile(join(root, 'locales/index.ts'), 'utf8')).toContain(
    "de: () => import('./de.json')",
  );
  expect(await readdir(join(root, 'locales'))).toEqual(['de.json', 'index.ts']);
  await translateCommand(options());
  expect(asked).toEqual(['Save']);
  expect(log.at(-1)).toBe('de       nothing new');
});

test('never overwrites a hand edit, and deletes unused text only when asked', async () => {
  await page('<T>Save</T>');
  await translateCommand(options());
  await writeFile(file(), (await readFile(file(), 'utf8')).replace('Speichern', 'Sichern'));
  await page('<T>Save</T><T>Save all</T>');
  await translateCommand(options());
  expect((await entries()).map((e) => e.target).sort()).toEqual(['Sichern', 'Speichern all']);
  await page('<T>Save all</T>');
  await translateCommand(options());
  expect(await entries()).toHaveLength(2);
  await translateCommand({ ...options(), prune: true });
  expect((await entries()).map((e) => e.target)).toEqual(['Speichern all']);
});

test('keeps text for review out of the app', async () => {
  await page('<T>Blank</T>');
  await translateCommand(options());
  expect((await entries())[0]?.state).toBe('review');
  expect(compactLocaleFile(await readFile(file(), 'utf8'), 'de.json')).toBe('{}');
});

test('reports a text that could not be translated and does not save it', async () => {
  await page('<T>Save</T>');
  const broken = options(async ({ messages }) =>
    Object.fromEntries(messages.map((m) => [m.id, '{'])),
  );
  expect(await translateCommand(broken)).toBe(false);
  expect(await entries()).toEqual([]);
  expect(log.join('\n')).toContain('src/page.tsx:2');
});

test('check finds missing and broken translations', async () => {
  await page('<T>Save {name}</T>');
  expect(await checkCommand(options())).toBe(false);
  expect(log.join('\n')).toContain('missing  src/page.tsx:2');
  await translateCommand(options());
  expect(await checkCommand(options())).toBe(true);
  await writeFile(
    file(),
    (await readFile(file(), 'utf8')).replace('Speichern {name}', 'Speichern'),
  );
  expect(await checkCommand(options())).toBe(false);
  expect(log.join('\n')).toContain('variable-lost');
});

test('does not touch a locale file it cannot read', async () => {
  await page('<T>Save</T>');
  await mkdir(join(root, 'locales'));
  await writeFile(file(), '{ broken');
  await expect(translateCommand(options())).rejects.toThrow('not valid JSON');
  expect(await readFile(file(), 'utf8')).toBe('{ broken');
});

test('keeps what another person or program saves while it runs', async () => {
  await page('<T>Save</T>');
  await translateCommand(options());
  await page('<T>Save</T><T>Save all</T>');
  const slow: Model = async (request) => {
    const edited = (await readFile(file(), 'utf8')).replace('Speichern', 'Sichern');
    await writeFile(
      file(),
      edited.replace(
        '{',
        '{ "other": { "source": "a", "target": "b", "state": "accepted", "note": "mine" },',
      ),
    );
    return german(request);
  };
  await translateCommand(options(slow));
  expect((await entries()).map((e) => e.target).sort()).toEqual(['Sichern', 'Speichern all', 'b']);
  expect(await readFile(file(), 'utf8')).toContain('"note": "mine"');
});

test('refuses to run twice at the same time, and cleans up after a killed run', async () => {
  await page('<T>Save</T>');
  // The model takes a moment, so the second run meets the lock instead of starting after the first ends.
  const slow: Model = async (request) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return german(request);
  };
  const results = await Promise.allSettled([
    translateCommand(options(slow)),
    translateCommand(options(slow)),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  expect(asked).toEqual(['Save']);
  const lock = await lockPath(join(root, 'locales'));
  await writeFile(lock, '999999999');
  expect(await translateCommand(options())).toBe(true);
  expect(existsSync(lock)).toBe(false);
  // The lock never lands in the folder that people commit.
  expect(await readdir(join(root, 'locales'))).toEqual(['de.json', 'index.ts']);
});

test('a dry run calls no model and writes nothing', async () => {
  await page('<T>Save</T>');
  expect(await translateCommand({ ...options(), dryRun: true })).toBe(true);
  expect(asked).toEqual([]);
  expect(existsSync(join(root, 'locales'))).toBe(false);
  expect(log).toContain('  new      src/page.tsx:2  Save');
});

test('finds text in routes called public, in linked folders and in extra folders', async () => {
  const code = (text: string) =>
    `import { T } from 'blank-translation/react';\nexport const A = () => <T>${text}</T>;`;
  const shared = await mkdtemp(join(tmpdir(), 'bt-shared-'));
  await mkdir(join(root, 'app/public'), { recursive: true });
  await mkdir(join(root, 'dist'));
  await writeFile(join(root, 'app/public/page.tsx'), code('Public'));
  await writeFile(join(root, 'dist/page.tsx'), code('Built'));
  await writeFile(join(root, 'app/page.test.tsx'), code('Test'));
  await writeFile(join(shared, 'button.tsx'), code('Shared'));
  await symlink(root, join(root, 'app/circle'));
  const sources = async (include?: string[]) =>
    [...(await scan(root, include)).messages.values()].map((m) => m.source).sort();
  expect(await sources()).toEqual(['Public']);
  expect(await sources([shared])).toEqual(['Public', 'Shared']);
  await symlink(shared, join(root, 'app/shared'));
  expect(await sources()).toEqual(['Public', 'Shared']);
  await rm(shared, { recursive: true });
});

test('creates every locale file that the index imports', async () => {
  await page('<T>Save</T>');
  const config = blankTranslation({
    sourceLocale: 'en',
    locales: ['en', 'de', 'pt-BR'],
    model: german,
  });
  await translateCommand({ ...options(), config, locales: ['de'] });
  expect(await readFile(join(root, 'locales/index.ts'), 'utf8')).toContain(
    `'pt-BR': () => import('./pt-BR.json')`,
  );
  expect(await readFile(join(root, 'locales/pt-BR.json'), 'utf8')).toBe('{}\n');
});

describe('review', () => {
  const entry = (source: string, target: string, state: LocaleEntry['state'] = 'review') => ({
    source,
    target,
    state,
  });
  const seed = (content: Record<string, LocaleEntry>) =>
    mkdir(join(root, 'locales'), { recursive: true }).then(() =>
      writeFile(file(), JSON.stringify(content)),
    );
  const states = async () =>
    Object.fromEntries(
      Object.entries(JSON.parse(await readFile(file(), 'utf8')) as Record<string, LocaleEntry>).map(
        ([id, e]) => [id, e.state],
      ),
    );
  const review = (extra: { accept?: string[]; reject?: string[]; dryRun?: boolean } = {}) =>
    reviewCommand({ ...options(), ...extra });

  test('lists what waits, with the reason', async () => {
    await seed({
      aaaa1111: entry('Blank', 'Blank'),
      bbbb2222: entry('Save', 'Speichern', 'accepted'),
    });
    expect(await review()).toBe(true);
    expect(log).toContain('de       1 to review');
    expect(log).toContain('  "aaaa1111"');
    expect(log).toContain('    review  unchanged: same as the source');
    expect(log.join('\n')).not.toContain('bbbb2222');
  });

  test('approves by the start of a key and rejects by deleting', async () => {
    await seed({ aaaa1111: entry('Blank', 'Blank'), bbbb2222: entry('Open', 'Offen') });
    expect(await review({ accept: ['aaaa'], reject: ['bbbb2222'] })).toBe(true);
    expect(await states()).toEqual({ aaaa1111: 'accepted' });
  });

  test('changes nothing when one key is wrong, unclear or broken', async () => {
    const content = {
      aaaa1111: entry('Blank', 'Blank'),
      aaaa2222: entry('Open', 'Offen'),
      cccc3333: entry('Hi {name}', 'Hallo'),
    };
    const reasons = [
      [['zzzz'], 'not a key'],
      [['aaaa'], 'starts 2 keys'],
      [['cccc3333'], 'variable-lost'],
      [['aaaa1111', 'nope'], 'not a key'],
    ] as const;
    for (const [accept, reason] of reasons) {
      await seed(content);
      log = [];
      expect(await review({ accept: [...accept] })).toBe(false);
      expect(log.join('\n')).toContain(reason);
      expect(log.at(-1)).toBe('Nothing was changed.');
      expect(await states()).toEqual({
        aaaa1111: 'review',
        aaaa2222: 'review',
        cccc3333: 'review',
      });
    }
  });

  test('"all" approves every text that passes, and a dry run writes nothing', async () => {
    await seed({ aaaa1111: entry('Blank', 'Blank'), cccc3333: entry('Hi {name}', 'Hallo') });
    expect(await review({ accept: ['all'], dryRun: true })).toBe(true);
    expect(await states()).toEqual({ aaaa1111: 'review', cccc3333: 'review' });
    expect(await review({ accept: ['all'] })).toBe(true);
    expect(await states()).toEqual({ aaaa1111: 'accepted', cccc3333: 'review' });
    expect(log.some((line) => line.startsWith('  skip') && line.includes('cccc3333'))).toBe(true);
  });

  test('refuses to approve and reject the same text', async () => {
    await seed({ aaaa1111: entry('Blank', 'Blank') });
    expect(await review({ accept: ['all'], reject: ['aaaa'] })).toBe(false);
    expect(await states()).toEqual({ aaaa1111: 'review' });
  });
});

describe('init', () => {
  const app = async (dependencies: Record<string, string>, files: Record<string, string> = {}) => {
    await writeFile(join(root, 'package.json'), JSON.stringify({ dependencies }));
    for (const [path, content] of Object.entries(files)) {
      await mkdir(join(root, path, '..'), { recursive: true });
      await writeFile(join(root, path), content);
    }
  };
  const init = (extra: { dryRun?: boolean } = {}) =>
    initCommand({
      root,
      log: (line) => log.push(line),
      sourceLocale: 'en',
      locales: ['pl', 'pt-BR'],
      model: 'gateway',
      ...extra,
    });
  const read = (path: string) => readFile(join(root, path), 'utf8');

  test('sets up a Next.js app with a [locale] folder, and a second run changes nothing', async () => {
    await app(
      { next: '16.5.3', 'blank-translation': '0.4.0', ai: '7.1.20' },
      {
        'app/[locale]/layout.tsx': 'export default function L() {}',
        'next.config.ts':
          "import type { NextConfig } from 'next';\n\nconst nextConfig: NextConfig = {};\nexport default nextConfig;\n",
      },
    );
    expect(await init()).toBe(true);
    expect(await read('translation.ts')).toContain("locales: ['en', 'pl', 'pt-BR']");
    expect(await read('translation.request.ts')).toContain("from 'next/root-params'");
    expect(await read('next.config.ts')).toBe(
      "import type { NextConfig } from 'next';\nimport { withBlankTranslation } from 'blank-translation/next';\n\nconst nextConfig: NextConfig = {};\nexport default withBlankTranslation(nextConfig);\n",
    );
    expect(await read('locales/pt-BR.json')).toBe('{}\n');
    expect(await read('locales/index.ts')).toContain("'pt-BR': () => import('./pt-BR.json')");
    expect(log.join('\n')).toContain('app/[locale]/layout.tsx');
    expect(log.join('\n')).not.toContain('Install');

    const before = await Promise.all(['translation.ts', 'next.config.ts'].map(read));
    log = [];
    expect(await init()).toBe(true);
    expect(await Promise.all(['translation.ts', 'next.config.ts'].map(read))).toEqual(before);
    expect(log).toContain('  kept     next.config.ts  already uses the plugin');
  });

  test('reads the language from a cookie without a [locale] folder, and says what to install', async () => {
    await app({ next: '16.5.3' });
    await writeFile(join(root, 'pnpm-lock.yaml'), '');
    expect(await init()).toBe(true);
    expect(await read('translation.request.ts')).toContain('cookies()');
    expect(await read('next.config.ts')).toContain('withBlankTranslation({})');
    expect(log.join('\n')).toContain('pnpm add blank-translation ai');
  });

  test('adds the plugin before React in a Vite config', async () => {
    const config =
      "import react from '@vitejs/plugin-react';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({ plugins: [react()] });\n";
    await app({ vite: '8.4.6' }, { 'vite.config.ts': config });
    expect(await init()).toBe(true);
    expect(await read('vite.config.ts')).toContain('plugins: [blankTranslation(), react()]');
    expect(await read('vite.config.ts')).toContain(
      "import { blankTranslation } from 'blank-translation/vite';",
    );
    expect(existsSync(join(root, 'translation.request.ts'))).toBe(false);
  });

  test('a dry run writes nothing', async () => {
    await app({ next: '16.5.3' });
    expect(await init({ dryRun: true })).toBe(true);
    expect(await readdir(root)).toEqual(['package.json', 'src']);
    expect(log).toContain('  would create translation.ts');
  });

  test('explains what it cannot do', async () => {
    await app({ express: '5' });
    await expect(init()).rejects.toThrow('Next.js and Vite');
    await app({ next: '16.5.3' });
    await expect(
      initCommand({ root, log: () => {}, sourceLocale: 'en', model: 'gateway', locales: [] }),
    ).rejects.toThrow('--locale pl');
    await expect(
      initCommand({
        root,
        log: () => {},
        sourceLocale: 'en',
        model: 'gateway',
        locales: ['xx-nope-123'],
      }),
    ).rejects.toThrow('not a locale');
    expect(wrapNextConfig('module.exports = {};', 'next.config.js')).toBeNull();
    expect(addVitePlugin('export default {};', 'vite.config.ts')).toBeNull();
  });
});

describe('the setup file', () => {
  const cli = join(import.meta.dirname, '../src/cli/main.ts');
  const setup = `export const bt = {
    sourceLocale: 'en', locales: ['en'], directory: 'locales', include: [],
    model: [], translateMessages: async () => [], instructions,
  };`;

  test('may import without an extension, with .js for .ts, and through tsconfig paths', async () => {
    await mkdir(join(root, 'src/lib'), { recursive: true });
    await writeFile(join(root, 'src/lib/style.ts'), "export const style: string = 'informal';\n");
    await writeFile(join(root, 'src/lib/index.ts'), "export { style } from './style.js';\n");
    await writeFile(
      join(root, 'tsconfig.json'),
      '{\n  // Next.js writes comments\n  "compilerOptions": { "paths": { "@/*": ["./src/*"], }, },\n}\n',
    );
    await writeFile(
      join(root, 'translation.ts'),
      `import { style } from '@/lib';\nimport { style as again } from './src/lib/style';\nconst instructions = style + again;\n${setup}`,
    );
    // Without "type", Node warns about each of these files, unless the command says that they are modules.
    await writeFile(join(root, 'package.json'), '{}');
    const { stderr } = await promisify(execFile)(process.execPath, [cli, 'find'], { cwd: root });
    expect(stderr).toBe('');
  });

  test('names the file when it cannot be loaded', async () => {
    await writeFile(join(root, 'translation.ts'), `import { x } from './missing';\n${setup}`);
    const run = promisify(execFile)(process.execPath, [cli, 'check'], { cwd: root });
    await expect(run).rejects.toThrow(/Could not load .*translation\.ts: Cannot find module/);
  });

  test('tsconfig comments and trailing commas are read, also inside strings', () => {
    const text = '{ "a": "http://x", // note\n "b": [1, 2,], /* c */ "c": "/* kept */", }';
    expect(JSON.parse(stripJsonComments(text))).toEqual({
      a: 'http://x',
      b: [1, 2],
      c: '/* kept */',
    });
  });
});

test('an app without a single message is not a pass', async () => {
  await page('<p>Save</p>');
  expect(await checkCommand(options())).toBe(false);
  expect(log.join('\n')).toContain('npx blank-translation find');
  log.length = 0;
  expect(await translateCommand(options())).toBe(true);
  expect(log.join('\n')).toContain('npx blank-translation find');
});

test('check fails on an accepted translation without a word the glossary added later', async () => {
  await page('<T>Save</T>');
  await translateCommand(options());
  const withTerms = {
    ...options(),
    config: blankTranslation({
      sourceLocale: 'en',
      locales: ['en', 'de'],
      model: german,
      terms: { save: { de: 'sichern' } },
    }),
  };
  expect(await checkCommand(withTerms)).toBe(false);
  expect(log.join('\n')).toContain('term-missing: "save" should be sichern');
  await writeFile(file(), (await readFile(file(), 'utf8')).replace('Speichern', 'Sichern'));
  expect(await checkCommand(withTerms)).toBe(true);
});
