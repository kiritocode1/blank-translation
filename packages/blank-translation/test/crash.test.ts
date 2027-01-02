import { type ChildProcess, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { lockPath } from '../src/cli/store.ts';

// The real command in its own process, stopped at any moment. What is saved stays saved, every file can be read,
// and the next run does only the rest.

const cli = join(import.meta.dirname, '../src/cli/main.ts');
const TEXTS = 400;
let root = '';
let children: ChildProcess[] = [];

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'bt-crash-')));
  children = [];
  await mkdir(join(root, 'src'));
  const texts = Array.from({ length: TEXTS }, (_, i) => `<T>Message number ${i} for you</T>`);
  await writeFile(
    join(root, 'src/page.tsx'),
    `import { T } from 'blank-translation/react';\nexport const P = () => <>${texts.join('\n')}</>;`,
  );
  // Notes each text it is asked for, as a service does on its bill.
  await writeFile(
    join(root, 'translation.ts'),
    `import { appendFileSync } from 'node:fs';
import { blankTranslation } from '${new URL('../src/index.ts', import.meta.url).href}';
export const bt = blankTranslation({
  sourceLocale: 'en',
  locales: ['en', 'de', 'fr'],
  model: async ({ to, messages }) => {
    await new Promise((done) => setTimeout(done, 15));
    appendFileSync('asked', messages.map(({ id }) => to + id + '\\n').join(''));
    return Object.fromEntries(messages.map(({ id, source }) => [id, source.replace('Message number', 'Nachricht Nummer').replace('for you', 'hier')]));
  },
});`,
  );
});
afterEach(async () => {
  for (const child of children) child.kill('SIGKILL');
  await rm(await lockPath(join(root, 'locales')), { force: true });
  await rm(root, { recursive: true, force: true });
});

type Ended = { readonly code: number | null; readonly output: string };
function start(...args: string[]): { child: ChildProcess; ended: Promise<Ended> } {
  const child = spawn(process.execPath, [cli, ...args], { cwd: root, stdio: 'pipe' });
  children.push(child);
  let output = '';
  child.stdout?.on('data', (text) => (output += text));
  child.stderr?.on('data', (text) => (output += text));
  const ended = new Promise<Ended>((done) => child.on('close', (code) => done({ code, output })));
  return { child, ended };
}

type Entries = Record<string, { source: string; target: string; state: string }>;
const read = async (locale: string): Promise<Entries> => {
  const text = await readFile(join(root, `locales/${locale}.json`), 'utf8').catch(() => '{}');
  // Throws on half a file.
  return JSON.parse(text);
};
const saved = async () => {
  const [de, fr] = [await read('de'), await read('fr')];
  return [...Object.keys(de).map((id) => `de${id}`), ...Object.keys(fr).map((id) => `fr${id}`)];
};
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Resolves when the command has saved something and more is left. */
const working = async () => {
  for (let i = 0; i < 1000 && !(await saved()).length; i++) await wait(2);
};

test('killed again and again, it loses nothing and ends with every text', async () => {
  let before: string[] = [];
  for (let run = 0; run < 6; run++) {
    const { child, ended } = start('translate');
    await wait(150 + run * 45);
    child.kill('SIGKILL');
    await ended;
    const now = await saved();
    expect(now).toEqual(expect.arrayContaining(before));
    before = now;
  }
  const last = await start('translate').ended;
  expect(last).toMatchObject({ code: 0 });
  expect(await saved()).toHaveLength(TEXTS * 2);
  expect((await start('check').ended).code).toBe(0);
  // At most the calls that were running at each kill were paid for twice: six at a time, of 20 texts.
  const asked = (await readFile(join(root, 'asked'), 'utf8')).trim().split('\n').length;
  expect(asked).toBeLessThanOrEqual(TEXTS * 2 + 6 * 6 * 20);
  const left = (await readdir(join(root, 'locales'))).filter((name) => !/\.(json|ts)$/.test(name));
  expect(left.length).toBeLessThanOrEqual(6);
}, 60_000);

test('of several at the same time, one works and the others say so', async () => {
  const all = await Promise.all(Array.from({ length: 5 }, () => start('translate').ended));
  const done = all.filter(({ code }) => code === 0);
  expect(done.length).toBeGreaterThanOrEqual(1);
  for (const { code, output } of all) {
    if (code === 0) continue;
    expect(code).toBe(2);
    expect(output).toMatch(/Another blank-translation command/);
  }
  expect(await saved()).toHaveLength(TEXTS * 2);
  // Nobody paid twice.
  const asked = (await readFile(join(root, 'asked'), 'utf8')).trim().split('\n');
  expect(new Set(asked).size).toBe(asked.length);
}, 60_000);

// Windows has no way to send Ctrl+C to one program.
test.skipIf(process.platform === 'win32')(
  'Ctrl+C ends with 130, keeps what is saved and frees the lock',
  async () => {
    const { child, ended } = start('translate');
    await working();
    child.kill('SIGINT');
    const { code, output } = await ended;
    expect(code).toBe(130);
    expect(output).toContain('Stopped.');
    const kept = await saved();
    expect(kept.length).toBeGreaterThan(0);
    expect((await start('translate').ended).code).toBe(0);
    expect(await saved()).toEqual(expect.arrayContaining(kept));
  },
  60_000,
);
