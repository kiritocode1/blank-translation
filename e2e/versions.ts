// Installs the packed package, as a user gets it, into new apps with other versions of Next.js, Vite and React than
// the examples use, and checks that they work.
//   pnpm test:oldest    the oldest versions that peerDependencies allow
//   pnpm test:upcoming  the versions that are not released yet, which CI tries every night
import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const packageRoot = join(import.meta.dirname, '../packages/blank-translation');
const { peerDependencies } = JSON.parse(
  await readFile(join(packageRoot, 'package.json'), 'utf8'),
) as { peerDependencies: Record<string, string> };

/** `>=16` is 16.0.0. */
const oldest = (name: string): string => {
  const major = /^>=(\d+)$/.exec(peerDependencies[name] ?? '')?.[1];
  if (!major) throw new Error(`peerDependencies has no range such as ">=16" for ${name}`);
  return `${major}.0.0`;
};
const upcoming = process.argv[2] === 'upcoming';
/** A version for each run: the oldest one that we allow, or the tag that the next release comes from. */
const pick = (name: string, tag: string): string => (upcoming ? tag : oldest(name));
const react = pick('react', 'canary');

const PAGE = `import { Plural, T, useT } from 'blank-translation/react';

export default function Page() {
  const t = useT();
  const n = 2;
  return (
    <main title={t('Your account')}>
      <T>You have <Plural value={n} one="# new message" other="# new messages" /> today.</T>
    </main>
  );
}
`;
const GERMAN = 'Sie haben heute 2 neue Nachrichten.';
/** A fixed model, so that the whole command runs without a real one. */
const SETUP = `import { blankTranslation } from 'blank-translation';

const german: Record<string, string> = {
  'Your account': 'Ihr Konto',
  'You have {n, plural, one {# new message} other {# new messages}} today.':
    'Sie haben heute {n, plural, one {# neue Nachricht} other {# neue Nachrichten}}.',
};
export const bt = blankTranslation({
  sourceLocale: 'en',
  locales: ['en', 'de'],
  model: async ({ messages }) =>
    Object.fromEntries(messages.map(({ id, source }) => [id, german[source] ?? ''])),
});
`;
const tsconfig = (include: string[]) =>
  JSON.stringify({
    compilerOptions: {
      target: 'es2022',
      lib: ['es2023', 'dom', 'esnext.disposable'],
      module: 'esnext',
      moduleResolution: 'bundler',
      jsx: 'react-jsx',
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      resolveJsonModule: true,
      allowImportingTsExtensions: true,
    },
    include,
  });
const TYPES = upcoming
  ? { typescript: 'latest', '@types/react': 'latest', '@types/node': 'latest' }
  : { typescript: '5.9.3', '@types/react': react, '@types/node': '24.0.0' };

const vite = {
  name: `Vite ${pick('vite', 'beta')}`,
  packages: {
    vite: pick('vite', 'beta'),
    '@vitejs/plugin-react': upcoming ? 'latest' : '5.0.0',
    vitest: upcoming ? 'latest' : '3.2.4',
    jsdom: upcoming ? 'latest' : '26.1.0',
    ...TYPES,
    '@types/react-dom': upcoming ? 'latest' : react,
  },
  files: {
    'index.html': '<div id="root"></div><script type="module" src="/src/main.tsx"></script>',
    'tsconfig.json': tsconfig(['src']),
    'vite.config.ts': `import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({ plugins: [react()], test: { environment: 'jsdom' } });
`,
    'src/App.tsx': PAGE,
    'src/main.tsx': `import { createRoot } from 'react-dom/client';
import App from './App.tsx';

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
`,
    'src/app.test.tsx': `import { renderToString } from 'react-dom/server';
import { TranslationProvider } from 'blank-translation/react';
import { expect, test } from 'vitest';
import { locales } from '../locales';
import App from './App';

const text = (html: string) => html.replaceAll('<!-- -->', '');

test('source text without a provider, and no marks of the editor', () => {
  expect(text(renderToString(<App />))).toBe(
    '<main title="Your account">You have 2 new messages today.</main>',
  );
});

test('German', async () => {
  const translations = await locales.load('de-AT');
  const app = <TranslationProvider translations={translations}><App /></TranslationProvider>;
  expect(text(renderToString(app))).toBe('<main title="Ihr Konto">${GERMAN}</main>');
});
`,
  },
  async check(root: string) {
    await bin(root, 'tsc');
    const start = performance.now();
    await bin(root, 'vitest', 'run');
    // Vitest waits 10 seconds for a server that does not close.
    const seconds = (performance.now() - start) / 1000;
    if (seconds > 9) throw new Error(`Vitest took ${seconds.toFixed(0)} seconds: does it hang?`);
    await bin(root, 'vite', 'build');
    const assets = join(root, 'dist/assets');
    const scripts = await Promise.all(
      (await readdir(assets)).map((file) => readFile(join(assets, file), 'utf8')),
    );
    if (!scripts.some((code) => code.includes('neue Nachrichten')))
      throw new Error('the build has no German text');
    if (scripts.some((code) => code.includes('data-bt-source')))
      throw new Error('the build has the marks of the in-app editor');
  },
};

const next = {
  name: `Next.js ${pick('next', 'canary')}`,
  packages: { next: pick('next', 'canary'), ...TYPES },
  files: {
    // As create-next-app writes it. Without it, this version of Next.js picks another module resolution.
    'tsconfig.json': tsconfig(['app', '*.ts']),
    'app/page.tsx': PAGE,
    'app/layout.tsx': `export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`,
  },
  async check(root: string) {
    for (const [port, ...flags] of [['4111'], ['4112', '--webpack']] as const) {
      await rm(join(root, '.next'), { recursive: true, force: true });
      await bin(root, 'next', 'build', ...flags);
      const server = spawn(process.execPath, [binPath(root, 'next'), 'start', '-p', port], {
        cwd: root,
        stdio: 'ignore',
      });
      try {
        const html = await page(`http://localhost:${port}`, { cookie: 'locale=de' });
        for (const text of [GERMAN, 'title="Ihr Konto"'])
          if (!html.replaceAll('<!-- -->', '').includes(text))
            throw new Error(`the page ${flags.join(' ')} has no "${text}"`);
      } finally {
        server.kill();
      }
    }
  },
};

async function page(url: string, headers: Record<string, string>): Promise<string> {
  for (let tries = 0; ; tries++) {
    try {
      return await (await fetch(url, { headers })).text();
    } catch (error) {
      if (tries === 60) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

const binPath = (root: string, name: string) => join(root, 'node_modules/.bin', name);
/** In CI, Vitest and Next.js behave as they do for a user's build. */
const bin = (root: string, name: string, ...args: string[]) =>
  run(binPath(root, name), args, { cwd: root, env: { ...process.env, NO_COLOR: '1' } });

const folder = await mkdtemp(join(tmpdir(), 'bt-oldest-'));
try {
  await run('pnpm', ['pack', '--pack-destination', folder], { cwd: packageRoot });
  const tarball = (await readdir(folder)).find((name) => name.endsWith('.tgz')) ?? '';
  const results = await Promise.allSettled(
    [vite, next].map(async ({ name, packages, files, check }) => {
      const root = join(folder, name.replace(/\W+/g, '-').toLowerCase());
      const manifest = {
        private: true,
        dependencies: {
          react,
          'react-dom': react,
          'blank-translation': `file:${join(folder, tarball)}`,
        },
        devDependencies: packages,
      };
      for (const [path, content] of Object.entries({
        ...files,
        'package.json': JSON.stringify(manifest),
      })) {
        await mkdir(dirname(join(root, path)), { recursive: true });
        await writeFile(join(root, path), content);
      }
      const step = async (what: string, work: () => Promise<unknown>) => {
        try {
          await work();
        } catch (error) {
          const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
          throw new Error(
            `${name}: ${what} failed: ${(error as Error).message}\n${stdout}${stderr}`,
          );
        }
      };
      await step('install', () =>
        run(
          'npm',
          [
            'install',
            '--no-audit',
            '--no-fund',
            // A version that is not released yet is outside of every peer range.
            ...(upcoming ? ['--legacy-peer-deps', '--prefer-online'] : ['--prefer-offline']),
          ],
          { cwd: root },
        ),
      );
      await step('init', () =>
        bin(root, 'blank-translation', 'init', '--locale', 'de', '--model', 'local'),
      );
      await writeFile(join(root, 'translation.ts'), SETUP);
      await step('translate', () => bin(root, 'blank-translation', 'translate'));
      await step('check', () => bin(root, 'blank-translation', 'check'));
      await step('the app', () => check(root));
      const installed = async (of: string) =>
        JSON.parse(await readFile(join(root, 'node_modules', of, 'package.json'), 'utf8')).version;
      const bundler = 'next' in packages ? 'next' : 'vite';
      console.log(
        `ok  ${name} (${await installed(bundler)}) with React ${await installed('react')}`,
      );
    }),
  );
  for (const result of results) {
    if (result.status === 'fulfilled') continue;
    console.error((result.reason as Error).message);
    process.exitCode = 1;
  }
} finally {
  await rm(folder, { recursive: true, force: true, maxRetries: 5 });
}
