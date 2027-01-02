import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { addVitePlugin, wrapEntry, wrapLayout, wrapNextConfig } from '../src/cli/edit-code.ts';
import { initCommand, localeIsRootParam } from '../src/cli/init.ts';

let root = '';
let log: string[] = [];
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-init-'));
  log = [];
});
afterEach(() => rm(root, { recursive: true, force: true }));

const app = async (dependencies: Record<string, string>, files: Record<string, string> = {}) => {
  await writeFile(join(root, 'package.json'), JSON.stringify({ dependencies }));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), content);
  }
};
const init = (locales = ['pl']) =>
  initCommand({
    root,
    log: (line) => log.push(line),
    sourceLocale: 'en',
    locales,
    model: 'gateway',
  });
const read = (path: string) => readFile(join(root, path), 'utf8');
const NEXT = { 'blank-translation': '0.4.0', ai: '7.1.20' };

describe('the request file of a Next.js app', () => {
  test('reads a cookie on Next.js before 16.3, which has no next/root-params', async () => {
    await app({ ...NEXT, next: '^16.2.0' }, { 'app/[locale]/layout.tsx': '' });
    await init();
    expect(await read('translation.request.ts')).not.toContain('next/root-params');
    expect(await read('translation.request.ts')).toContain("from 'next/headers'");
    expect(log.join('\n')).toContain('With Next.js 16.3 or later');
  });

  test('the installed version counts, not only the range', async () => {
    await app({ ...NEXT, next: '^16.0.0' }, { 'app/[locale]/layout.tsx': '' });
    await mkdir(join(root, 'node_modules/next'), { recursive: true });
    await writeFile(
      join(root, 'node_modules/next/package.json'),
      JSON.stringify({ version: '16.5.3' }),
    );
    await init();
    expect(await read('translation.request.ts')).toContain("from 'next/root-params'");
  });

  test('reads a cookie when the root layout is above [locale]', async () => {
    await app(
      { ...NEXT, next: '16.5.3' },
      { 'app/layout.tsx': '', 'app/[locale]/page.tsx': '', 'app/[locale]/layout.jsx': '' },
    );
    expect(localeIsRootParam(root)).toBe(false);
    await init();
    expect(await read('translation.request.ts')).not.toContain('next/root-params');
  });

  test.each(['tsx', 'ts', 'jsx', 'js'])(
    'finds a root layout in [locale] ending in .%s',
    async (end) => {
      await app({ ...NEXT, next: '16.5.3' }, { [`src/app/[locale]/layout.${end}`]: '' });
      expect(localeIsRootParam(root)).toBe(true);
    },
  );
});

test('an existing setup file keeps its languages: the locale index is left alone', async () => {
  await app(
    { ...NEXT, next: '16.5.3' },
    {
      'translation.ts':
        "export const bt = blankTranslation({ sourceLocale: 'en', locales: ['en', 'de'] });",
      'locales/index.ts':
        "export const locales = defineLocales('en', { de: () => import('./de.json') });",
    },
  );
  await init(['pl']);
  expect(await read('locales/index.ts')).toContain('de: ()');
  expect(await read('locales/index.ts')).not.toContain('pl');
  expect(log.join('\n')).toContain(
    'translation.ts exists, so init kept it and its languages. Add pl',
  );
});

describe('wrapNextConfig', () => {
  test('an import alone is not the plugin: it wraps the config and reuses the import', () => {
    const code =
      "import { withBlankTranslation } from 'blank-translation/next';\nexport default {};\n";
    const out = wrapNextConfig(code, 'next.config.ts');
    expect(out).toBe(
      "import { withBlankTranslation } from 'blank-translation/next';\nexport default withBlankTranslation({});\n",
    );
  });

  test('a comment that names the plugin is not the plugin', () => {
    const code = '// TODO: withBlankTranslation\nexport default {};\n';
    expect(wrapNextConfig(code, 'next.config.js')).toContain(
      'export default withBlankTranslation({})',
    );
  });

  test('a config wrapped by another plugin around ours is left as it is', () => {
    const code =
      "import { withBlankTranslation as bt } from 'blank-translation/next';\nexport default withSentry(bt({}));\n";
    expect(wrapNextConfig(code, 'next.config.ts')).toBe(code);
  });
});

describe('addVitePlugin', () => {
  test('adds to the exported config, not to a nested plugins list', () => {
    const code =
      "import react from '@vitejs/plugin-react';\nexport default defineConfig({ css: { postcss: { plugins: [] } }, plugins: [react()] });\n";
    const out = addVitePlugin(code, 'vite.config.ts') ?? '';
    expect(out).toContain('postcss: { plugins: [] }');
    expect(out).toContain('plugins: [blankTranslation(), react()]');
  });

  test('an import without the call adds the call with the imported name', () => {
    const code =
      "import { blankTranslation as bt } from 'blank-translation/vite';\nexport default { plugins: [] };\n";
    expect(addVitePlugin(code, 'vite.config.js')).toBe(
      "import { blankTranslation as bt } from 'blank-translation/vite';\nexport default { plugins: [bt()] };\n",
    );
  });

  test.each([
    ['a function config', 'export default defineConfig(() => ({ plugins: [react()] }));'],
    ['a variable', 'const config = { plugins: [react()] };\nexport default config;'],
    ['a satisfies cast', 'export default { plugins: [react()] } satisfies UserConfig;'],
  ])('finds the list in %s', (_, code) => {
    expect(addVitePlugin(code, 'vite.config.ts')).toContain(
      'plugins: [blankTranslation(), react()]',
    );
  });

  test('gives up, instead of guessing, when the exported value is not a config it can read', () => {
    expect(addVitePlugin('export default makeConfig();', 'vite.config.ts')).toBeNull();
  });
});

describe('wrapLayout', () => {
  const layout = `import type { ReactNode } from 'react';
import './globals.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="x">{children}</body>
    </html>
  );
}
`;

  test('puts the provider around the content of <body>', () => {
    const out = wrapLayout(layout, 'app/layout.tsx', { suspense: true }) ?? '';
    expect(out).toContain(
      '<body className="x"><Suspense><TranslationProvider>{children}</TranslationProvider></Suspense></body>',
    );
    expect(out).toContain(
      "import './globals.css';\nimport { Suspense } from 'react';\nimport { TranslationProvider } from 'blank-translation/server';",
    );
  });

  test('a [locale] folder names its languages, and needs no <Suspense>', () => {
    const languages = '../../locales';
    const out = wrapLayout(layout, 'layout.tsx', { suspense: false, languages }) ?? '';
    expect(out).toContain("import { locales } from '../../locales';");
    expect(out).toContain('export const generateStaticParams = ');
    expect(out).not.toContain('Suspense');
  });

  test('gives up when it does not find one <body>', () => {
    expect(
      wrapLayout('export default () => <Shell />;', 'layout.tsx', { suspense: true }),
    ).toBeNull();
  });
});

describe('wrapEntry', () => {
  test('loads the language before the app is rendered', () => {
    const code = `import { createRoot } from 'react-dom/client'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
`;
    expect(
      wrapEntry(code, 'src/main.tsx', '../locales'),
    ).toBe(`import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { TranslationProvider } from 'blank-translation/react';
import { locales } from '../locales';

const translations = await locales.load(navigator.languages);

createRoot(document.getElementById('root')!).render(
  <TranslationProvider translations={translations}><StrictMode>
    <App />
  </StrictMode></TranslationProvider>,
)
`);
  });

  test('gives up when the app is rendered in a function, where await does not work', () => {
    const code = 'function start() { root.render(<App />); }\nstart();';
    expect(wrapEntry(code, 'src/main.tsx', '../locales')).toBeNull();
  });
});

describe('the printed steps build in a new app', () => {
  test('a cookie is read inside <Suspense>, which cacheComponents needs', async () => {
    await app({ ...NEXT, next: '16.5.3' }, { 'app/layout.tsx': '' });
    await init();
    expect(log.join('\n')).toContain('<Suspense><TranslationProvider>');
    expect(log.join('\n')).not.toContain('generateStaticParams');
  });

  test('a [locale] folder names its languages, and needs no <Suspense>', async () => {
    await app({ ...NEXT, next: '16.5.3' }, { 'app/[locale]/layout.tsx': '' });
    await init(['pl', 'ja']);
    expect(log.join('\n')).toContain("import { locales } from '../../locales'");
    expect(log.join('\n')).toContain('locales.locales.map((locale) => ({ locale }))');
    expect(log.join('\n')).not.toContain('Suspense');
  });

  test.each([
    ["import { cookies } from 'next/headers';", true],
    ["import { locale } from 'next/root-params';", false],
  ])('a request file that was kept decides about <Suspense>: %s', async (code, suspense) => {
    await app(
      { ...NEXT, next: '16.5.3' },
      { 'src/app/[locale]/layout.tsx': '', 'translation.request.ts': code },
    );
    await init();
    expect(log.join('\n').includes('<Suspense>')).toBe(suspense);
    expect(log.join('\n')).toContain("import { locales } from '../../../locales'");
  });

  test.each([
    ['src/main.tsx', "from '../locales'"],
    ['main.tsx', "from './locales'"],
  ])('with the Vite entry %s, the locales are imported %s', async (entry, line) => {
    await app({ ...NEXT, vite: '8.4.6' }, { [entry]: '' });
    await init();
    expect(log.join('\n')).toContain(line);
  });
});
