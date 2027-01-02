import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { prepareLocales, runWithLog } from '../src/cli/commands.ts';
import { LocaleFiles, Lock } from '../src/cli/services.ts';
import { blankTranslation } from '../src/index.ts';

const library = join(import.meta.dirname, '..');
const APP = `import type { AppLocale } from 'blank-translation';
import { useLocale } from 'blank-translation/react';
import { getLocale } from 'blank-translation/server';
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Want = WANT;
export const a: Same<AppLocale, Want> = true;
export const b: Same<ReturnType<typeof useLocale>, Want> = true;
export const c: Same<Awaited<ReturnType<typeof getLocale>>, Want> = true;
`;

let root = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-app-locale-'));
  await mkdir(join(root, 'node_modules/@types'), { recursive: true });
  await symlink(library, join(root, 'node_modules/blank-translation'));
  for (const name of ['react', '@types/react'])
    await symlink(join(library, 'node_modules', name), join(root, 'node_modules', name));
  const compilerOptions = {
    strict: true,
    noEmit: true,
    module: 'esnext',
    moduleResolution: 'bundler',
    resolveJsonModule: true,
    skipLibCheck: true,
    types: [],
  };
  await writeFile(join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions }));
});
afterEach(() => rm(root, { recursive: true, force: true }));

/** What `tsc` prints for the app. Nothing when its types are right. */
const typecheck = () =>
  new Promise<string>((resolve) =>
    execFile(join(library, 'node_modules/.bin/tsc'), ['-p', root], (_, out) => resolve(out)),
  );

// Against the built package, because an app extends the interface in its type files.
describe.skipIf(!existsSync(join(library, 'dist/index.d.ts')))(
  "the type of the app's language",
  () => {
    test('is the languages of the setup file once the index is generated', async () => {
      await writeFile(join(root, 'app.ts'), APP.replace('WANT', "'en' | 'pl' | 'pt-BR'"));
      const config = blankTranslation({
        sourceLocale: 'en',
        locales: ['en', 'pl', 'pt-BR'],
        model: async () => ({}),
      });
      const prepare = Effect.gen(function* () {
        const held = yield* (yield* Lock).hold(join(root, config.directory));
        yield* (yield* LocaleFiles).makeDirectory(held.directory);
        yield* prepareLocales(held, config);
      });
      await runWithLog(Effect.scoped(prepare), () => {});
      expect(await typecheck()).toBe('');
    });

    test('is any text without the index', async () => {
      await writeFile(join(root, 'app.ts'), APP.replace('WANT', 'string'));
      expect(await typecheck()).toBe('');
    });
  },
);
