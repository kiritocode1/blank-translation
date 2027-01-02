import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from '@effect/vitest';
import { Effect, Fiber, Layer } from 'effect';
import { TestClock } from 'effect/testing';
import { type CommandInput, translate } from '../src/cli/commands.ts';
import { LocaleFiles, Lock, Output, SourceScanner } from '../src/cli/services.ts';
import { lockPath } from '../src/cli/store.ts';
import { blankTranslation } from '../src/index.ts';
import { sentenceModel } from './sentences.ts';

const SOURCES = ['one', 'two', 'three', 'four'].map((word) => `Save the ${word} file now`);

/** A local model that answers `answers` sentences and then hangs, as one that is too slow for the limit. */
const slow = (answers: number) => {
  let calls = 0;
  return sentenceModel(
    async (sentences) =>
      ++calls > answers ? new Promise(() => {}) : sentences.map(() => 'Datei jetzt sichern'),
    'computer',
  );
};

const setup = (answers: number, input: Partial<CommandInput> = {}) => {
  const files = new Map<string, string>();
  const lines: string[] = [];
  const messages = new Map(
    SOURCES.map((source, i) => [
      `id${i}`,
      { id: `id${i}`, source, elements: [], file: 'page.tsx', line: i, places: [`page.tsx:${i}`] },
    ]),
  );
  const program = translate({
    root: '/app',
    config: blankTranslation({ sourceLocale: 'en', locales: ['en', 'de'], model: slow(answers) }),
    localOnly: true,
    timeLimit: 40,
    ...input,
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Output.lines((line) => lines.push(line)),
        LocaleFiles.memory(files),
        Lock.memory,
        Layer.succeed(SourceScanner, {
          scan: () => Effect.succeed({ messages, warnings: [] }),
          unwrapped: () => Effect.succeed(new Map()),
        }),
      ),
    ),
  );
  const saved = () =>
    Object.keys(JSON.parse(files.get(join('/app', 'locales', 'de.json')) ?? '{}'));
  return { program, lines, saved };
};

/** The saves run on promises, which the test clock does not drive. */
const until = (ready: () => boolean) =>
  Effect.promise(async () => {
    for (let i = 0; i < 200 && !ready(); i++) await new Promise((r) => setTimeout(r, 5));
  });

describe('translate with a time limit', () => {
  it.effect('says what it does, reports progress and keeps every finished text', () =>
    Effect.gen(function* () {
      const { program, lines, saved } = setup(3);
      const fiber = yield* Effect.forkChild(program);
      yield* until(() => saved().length === 3);
      yield* TestClock.adjust('31 seconds');
      expect(lines).toEqual([
        'Translating 4 texts on this computer, for up to 40 seconds: de 4',
        'Saved so far: de 3/4',
        'Saved so far: de 3/4',
      ]);
      yield* TestClock.adjust('10 seconds');
      expect(yield* Fiber.join(fiber)).toBe(false);
      expect(lines).toContain('Stopped after 40 seconds. Saved: de 3/4');
      expect(saved()).toHaveLength(3);
    }),
  );

  it.effect('a run that ends in time reports as before', () =>
    Effect.gen(function* () {
      const { program, lines } = setup(4);
      expect(yield* program).toBe(true);
      expect(lines.at(-1)).toBe('de       4 translated');
      expect(lines.join('\n')).not.toContain('Stopped');
    }),
  );

  it.effect('a stop from outside prints the counts', () =>
    Effect.gen(function* () {
      const { program, lines, saved } = setup(2);
      const fiber = yield* Effect.forkChild(program);
      yield* until(() => saved().length === 2);
      yield* Fiber.interrupt(fiber);
      expect(lines.at(-1)).toBe('Saved: de 2/4');
    }),
  );
});

describe('the command as the build runs it', () => {
  let root = '';
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'bt-limit-'));
    await mkdir(join(root, 'src'));
    await writeFile(
      join(root, 'src/page.tsx'),
      "import { T } from 'blank-translation/react';\nexport const P = () => <T>Save the file now</T>;",
    );
    await writeFile(
      join(root, 'translation.ts'),
      `import { writeFileSync } from 'node:fs';
const model = () => { writeFileSync('called', ''); return new Promise(() => {}); };
export const bt = {
  sourceLocale: 'en', locales: ['en', 'de'], directory: 'locales', include: [], translateMessages: () => [],
  model: { reads: 'sentences', runsOn: 'computer', translate: model },
};`,
    );
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  const start = (...options: string[]) => {
    const main = join(import.meta.dirname, '../src/cli/main.ts');
    const args = [main, 'translate', '--local-only', '--attached', ...options];
    const child = spawn(process.execPath, args, { cwd: root });
    const exited = new Promise<number | null>((resolve) => child.on('exit', resolve));
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    return { child, exited, output: () => output };
  };

  it('ends by itself at the limit, although its input is still open', async () => {
    const { exited, output } = start('--time-limit', '1');
    expect(await exited).toBe(1);
    expect(output()).toContain('Stopped after 1 seconds. Saved: de 0/1');
  }, 20_000);

  it('stops and releases the lock when the bundler is gone', async () => {
    const { child, exited } = start();
    for (let i = 0; !existsSync(join(root, 'called')); i++) {
      if (i > 300) throw new Error('the model was never called');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const lock = await lockPath(join(root, 'locales'));
    expect(existsSync(lock)).toBe(true);
    child.stdin.end();
    expect(await exited).toBe(130);
    expect(existsSync(lock)).toBe(false);
  }, 20_000);

  it('a limit that is not a number is a setup problem', async () => {
    expect(await start('--time-limit', 'soon').exited).toBe(2);
  }, 20_000);
});
