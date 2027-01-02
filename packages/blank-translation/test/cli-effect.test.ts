import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { parseCommand } from '../src/cli/args.ts';
import { translateCommand } from '../src/cli/commands.ts';
import { lockPath } from '../src/cli/store.ts';
import { blankTranslation, type Model } from '../src/index.ts';

let root = '';
let log: string[] = [];
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-effect-'));
  await mkdir(join(root, 'src'));
  await writeFile(
    join(root, 'src/page.tsx'),
    "import { T } from 'blank-translation/react';\nexport const P = () => <><T>Inbox</T><T>Archive</T></>;",
  );
  log = [];
});
afterEach(() => rm(root, { recursive: true, force: true }));

const run = (model: Model) =>
  translateCommand({
    root,
    log: (line) => log.push(line),
    config: blankTranslation({ sourceLocale: 'en', locales: ['en', 'de', 'pl'], model }),
    client: { retries: 0, timeout: '5 seconds' },
  });

describe('translate', () => {
  test('a rejected key stops the run once, without a line per text', async () => {
    let calls = 0;
    const model: Model = async () => {
      calls++;
      // What generateText throws without AI_GATEWAY_API_KEY: a plain Error with this name.
      throw Object.assign(new Error('Unauthenticated request to AI Gateway.'), {
        name: 'GatewayAuthenticationError',
      });
    };
    await expect(run(model)).rejects.toThrow('Unauthenticated request to AI Gateway.');
    expect(log.join('\n')).not.toContain('src/page.tsx');
    // Two languages start at once. The second may already be calling, but no batch after the error does.
    expect(calls).toBeLessThanOrEqual(2);
  });

  test('with two hosted models, a rejected key of the second one is said at once, and of the first one is not', async () => {
    const rejected: Model = async () => {
      throw Object.assign(new Error('Unauthenticated'), { name: 'GatewayAuthenticationError' });
    };
    const empty: Model = async () => ({});
    const early = 'A model stopped, and the ones before it go on: Unauthenticated';
    const both = (models: Model[]) =>
      translateCommand({
        root,
        log: (line) => log.push(line),
        config: blankTranslation({ sourceLocale: 'en', locales: ['en', 'de'], model: models }),
        client: { retries: 0, timeout: '5 seconds' },
      });
    await expect(both([empty, rejected])).rejects.toThrow('Unauthenticated');
    expect(log).toContain(early);
    log = [];
    await expect(both([rejected, empty])).rejects.toThrow('Unauthenticated');
    expect(log).not.toContain(early);
  });

  test('a reason that is the same for many texts is printed once per language', async () => {
    const model: Model = async () => {
      throw new Error('socket hang up');
    };
    expect(await run(model)).toBe(false);
    const reasons = log.filter((line) => line.includes('socket hang up'));
    expect(reasons).toEqual([
      '  failed   2 texts: the model call failed: socket hang up',
      '  failed   2 texts: the model call failed: socket hang up',
    ]);
  });

  test('the setup rejects a concurrency below 1', () => {
    const model: Model = async () => ({});
    expect(() =>
      blankTranslation({ sourceLocale: 'en', locales: ['en'], model, concurrency: 0 }),
    ).toThrow('concurrency');
  });
});

describe('the command line', () => {
  test.each([
    [['translte'], 'Did you mean translate?'],
    [['check', '--prune'], 'check has no option --prune.'],
    [['review', '--acept', 'x'], 'Did you mean --accept?'],
    [['translate', 'pl'], 'Use --locale for a language.'],
  ])('%j is a usage error with exit code 2', (argv, text) => {
    const parsed = parseCommand(argv);
    expect(parsed).toMatchObject({ kind: 'answer', code: 2 });
    expect(parsed.kind === 'answer' && parsed.text).toContain(text);
  });

  test('--version prints the version of the package', async () => {
    const { version } = JSON.parse(
      await readFile(join(import.meta.dirname, '../package.json'), 'utf8'),
    );
    expect(parseCommand(['--version'])).toEqual({
      kind: 'answer',
      text: version,
      code: 0,
      stderr: false,
    });
  });

  // Windows has no way to send Ctrl+C to one program.
  test.skipIf(process.platform === 'win32')(
    'Ctrl+C aborts the model call, releases the lock and exits with 130',
    async () => {
      // A model that never answers, and records what happens to it.
      await writeFile(
        join(root, 'translation.ts'),
        `import { writeFileSync } from 'node:fs';
export const bt = {
  sourceLocale: 'en', locales: ['en', 'de'], directory: 'locales', include: [], translateMessages: () => [],
  model: ({ signal }) => {
    writeFileSync('called', '');
    return new Promise((_, reject) => signal?.addEventListener('abort', () => {
      writeFileSync('aborted', '');
      reject(new Error('aborted'));
    }));
  },
};`,
      );
      const child = spawn(
        process.execPath,
        [join(import.meta.dirname, '../src/cli/main.ts'), 'translate'],
        {
          cwd: root,
        },
      );
      let stdout = '';
      child.stdout.on('data', (chunk) => {
        stdout += chunk;
      });
      const exited = new Promise<number | null>((resolve) => child.on('exit', resolve));
      for (let waited = 0; !existsSync(join(root, 'called')); waited += 50) {
        if (waited > 15_000) throw new Error('the model was never called');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const lock = await lockPath(join(root, 'locales'));
      expect(existsSync(lock)).toBe(true);
      child.kill('SIGINT');
      expect(await exited).toBe(130);
      expect(stdout).toContain('Stopped. The translations saved so far are kept.');
      expect(existsSync(join(root, 'aborted'))).toBe(true);
      expect(existsSync(lock)).toBe(false);
    },
    30_000,
  );
});
