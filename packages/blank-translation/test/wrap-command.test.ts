import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { runWithLog } from '../src/cli/commands.ts';
import { scan } from '../src/cli/scan.ts';
import { type WrapInput, wrap } from '../src/cli/wrap.ts';
import { blankTranslation } from '../src/index.ts';

const config = blankTranslation({
  sourceLocale: 'en',
  locales: ['en', 'de'],
  model: async () => ({}),
});
const PAGE = `export const Page = ({ n }) => (\n  <p>\n    Hello there\n  </p>\n);\n`;
const WRAPPED = `import { T } from 'blank-translation/react';\n\nexport const Page = ({ n }) => (\n  <p>\n    <T>Hello there</T>\n  </p>\n);\n`;

let root = '';
let log: string[] = [];
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-wrap-'));
  log = [];
  await mkdir(join(root, 'src/deep'), { recursive: true });
  await writeFile(join(root, 'src/page.jsx'), PAGE);
  await writeFile(join(root, 'src/deep/page.jsx'), PAGE);
});
afterEach(() => rm(root, { recursive: true, force: true }));

const run = (input: Partial<WrapInput> = {}) =>
  runWithLog(wrap({ root, config, ...input }), (line) => log.push(line));
const read = (path: string) => readFile(join(root, path), 'utf8');
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root });
const commit = () => {
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'app');
};

test('wraps every file, and translate then finds the texts', async () => {
  commit();
  expect(await run()).toBe(true);
  expect(await read('src/page.jsx')).toBe(WRAPPED);
  expect(await read('src/deep/page.jsx')).toBe(WRAPPED);
  expect(log[0]).toBe('Wrapped 2 texts:');
  const { messages } = await scan(root);
  expect([...messages.values()].map(({ source }) => source)).toEqual(['Hello there']);
});

test('changes only the file or folder that it is given', async () => {
  commit();
  await run({ path: 'src/deep' });
  expect(await read('src/page.jsx')).toBe(PAGE);
  expect(await read('src/deep/page.jsx')).toBe(WRAPPED);
  await expect(run({ path: 'sr' })).rejects.toThrow('There is no source code in sr');
});

test('a dry run changes nothing, and needs no git', async () => {
  await run({ dryRun: true });
  expect(log[0]).toBe('Would wrap 2 texts:');
  expect(await read('src/page.jsx')).toBe(PAGE);
});

test('refuses without git, unless it is forced', async () => {
  await expect(run()).rejects.toThrow('not in a git repository');
  expect(await read('src/page.jsx')).toBe(PAGE);
  await run({ force: true });
  expect(await read('src/page.jsx')).toBe(WRAPPED);
});

test('refuses a file with changes that are not committed, and changes no other one', async () => {
  commit();
  await writeFile(join(root, 'src/page.jsx'), `${PAGE}// mine\n`);
  await expect(run()).rejects.toThrow(/not committed[\s\S]*src\/page\.jsx[\s\S]*--force/);
  expect(await read('src/deep/page.jsx')).toBe(PAGE);
  // A change in a file that wrap does not touch, such as what init wrote, is no reason.
  await writeFile(join(root, 'src/page.jsx'), PAGE);
  await writeFile(join(root, 'translation.ts'), '// new');
  await run();
  expect(await read('src/page.jsx')).toBe(WRAPPED);
});

test('refuses a file that git does not know yet', async () => {
  commit();
  await writeFile(join(root, 'src/new.jsx'), PAGE);
  await expect(run()).rejects.toThrow('src/new.jsx');
});

test('lists what it leaves, with the reason', async () => {
  await writeFile(join(root, 'src/page.jsx'), "const A = () => <p>{ok ? 'Yes' : 'No'}</p>;");
  commit();
  await run();
  expect(log.join('\n')).toContain(
    "src/page.jsx:1  {ok ? 'Yes' : 'No'}\n      has text that <T> cannot see",
  );
});

test('a mistake in one file stops it before any file changes', async () => {
  await writeFile(
    join(root, 'src/zz.jsx'),
    "import { T } from 'blank-translation/react';\nconst A = () => <T>{ok ? 'Yes' : 'No'}</T>;",
  );
  commit();
  await expect(run()).rejects.toThrow('src/zz.jsx:2');
  expect(await read('src/page.jsx')).toBe(PAGE);
});
