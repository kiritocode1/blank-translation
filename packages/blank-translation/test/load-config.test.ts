import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { bestAlias, readPaths } from '../src/cli/load-config.ts';

let root = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-config-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

const paths = async (map: Record<string, string[]>) => {
  await writeFile(join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { paths: map } }));
  return readPaths(root);
};

describe('bestAlias', () => {
  test('a key without * matches only itself', async () => {
    const aliases = await paths({
      '@app/model': ['src/model.ts'],
      '@app/models': ['src/models.ts'],
    });
    expect(bestAlias('@app/models', aliases)?.targets).toEqual([join(root, 'src/models.ts')]);
    expect(bestAlias('@app/model/x', aliases)).toBeUndefined();
  });

  test('an exact key does not swallow longer names', async () => {
    const aliases = await paths({ '@ui': ['src/ui/index.ts'], '@ui/*': ['src/ui/*'] });
    expect(bestAlias('@ui/button', aliases)).toEqual({
      targets: [join(root, 'src/ui/*')],
      star: 'button',
    });
    expect(bestAlias('@ui', aliases)?.targets).toEqual([join(root, 'src/ui/index.ts')]);
  });

  test('the longest prefix wins, whatever the order', async () => {
    const aliases = await paths({ '@app/*': ['src/*'], '@app/models/*': ['models/*'] });
    expect(bestAlias('@app/models/client', aliases)).toEqual({
      targets: [join(root, 'models/*')],
      star: 'client',
    });
  });

  test('the first wins a tie', async () => {
    const aliases = await paths({ 'x/*': ['first/*'], 'x/*.ts': ['second/*'] });
    expect(bestAlias('x/a.ts', aliases)?.targets).toEqual([join(root, 'first/*')]);
  });
});

const run = promisify(execFile);
const loader = new URL('../src/cli/load-config.ts', import.meta.url).href;

/** Loads translation.ts in a fresh Node, because the resolve hook is registered once per process. */
async function load(): Promise<string> {
  const script = `import { loadConfig } from ${JSON.stringify(loader)}; const c = await loadConfig(${JSON.stringify(root)}); console.log(c.sourceLocale + ' ' + c.directory);`;
  const { stdout } = await run(process.execPath, ['--input-type=module', '-e', script], {
    cwd: root,
  });
  return stdout.trim();
}

const setup = (from: string) =>
  writeFile(
    join(root, 'translation.ts'),
    `import { blankTranslation } from ${JSON.stringify(new URL('../src/index.ts', import.meta.url).href)};
import { style } from '${from}';
export const bt = blankTranslation({ sourceLocale: 'en', locales: ['en'], model: async () => ({}), directory: style });
`,
  );

describe('the setup file', () => {
  test('an alias comes before an installed package with the same name', async () => {
    await mkdir(join(root, 'node_modules/style-rules'), { recursive: true });
    await writeFile(
      join(root, 'node_modules/style-rules/package.json'),
      JSON.stringify({ name: 'style-rules', type: 'module', main: 'index.js' }),
    );
    await writeFile(
      join(root, 'node_modules/style-rules/index.js'),
      "export const style = 'package';",
    );
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'src/style.ts'), "export const style = 'alias';");
    await paths({ 'style-rules': ['./src/style.ts'] });
    await setup('style-rules');
    expect(await load()).toBe('en alias');
  });

  test('a #name alias works without an imports field in package.json', async () => {
    await writeFile(join(root, 'package.json'), JSON.stringify({ type: 'module' }));
    await mkdir(join(root, 'src/lib'), { recursive: true });
    await writeFile(join(root, 'src/lib/style.ts'), "export const style = 'hash alias';");
    await paths({ '#lib/*': ['./src/lib/*'] });
    await setup('#lib/style');
    expect(await load()).toBe('en hash alias');
  });
});
