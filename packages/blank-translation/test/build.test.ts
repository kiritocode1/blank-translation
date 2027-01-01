import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { translateInBuild } from '../src/build.ts';
import { translateCommand } from '../src/cli/commands.ts';
import { blankTranslation, type Model } from '../src/index.ts';
import { sentenceModel } from '../src/local.ts';

let root = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-build-'));
  delete process.env.BLANK_TRANSLATION_BUILD;
});
afterEach(async () => {
  delete process.env.BLANK_TRANSLATION_BUILD;
  await rm(root, { recursive: true, force: true });
});

/** A stand-in for the command: a script in the app folder. */
async function script(code: string): Promise<string[]> {
  const file = join(root, 'command.mjs');
  await writeFile(file, code);
  return [process.execPath, file];
}

describe('translateInBuild', () => {
  test('shows what the command prints, and runs once per app', async () => {
    const command = await script(
      "import { appendFileSync } from 'node:fs'; appendFileSync('runs', 'x'); console.log('pl  3 translated'); console.error('a notice');",
    );
    const lines: string[] = [];
    const first = translateInBuild({ root, log: (l) => lines.push(l), command });
    const second = translateInBuild({ root, log: (l) => lines.push(l), command });
    await Promise.all([first, second]);
    expect(lines.sort()).toEqual([
      'blank-translation  a notice',
      'blank-translation  pl  3 translated',
    ]);
    expect(await readFile(join(root, 'runs'), 'utf8')).toBe('x');
  });

  test('stops the command at the time limit and lets the build go on', async () => {
    const command = await script(
      "process.on('SIGINT', () => { console.log('Stopped. The translations saved so far are kept.'); process.exit(130); }); console.log('started'); setInterval(() => {}, 1000);",
    );
    const lines: string[] = [];
    const started = Date.now();
    await translateInBuild({
      root: join(root, '.'),
      log: (l) => lines.push(l),
      command,
      timeLimit: 0.5,
    });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(lines.at(-2)).toBe(
      'blank-translation  Stopped. The translations saved so far are kept.',
    );
    expect(lines.at(-1)).toContain('Stopped after 0.5 seconds');
  });

  test('a broken setup does not fail the build', async () => {
    const command = await script(
      "console.error('Could not find translation.ts'); process.exit(2);",
    );
    const lines: string[] = [];
    await translateInBuild({ root, log: (l) => lines.push(l), command });
    expect(lines).toEqual([
      'blank-translation  Could not find translation.ts',
      'blank-translation  The build goes on without new translations.',
    ]);
  });

  test('an app without a local model builds without a word', async () => {
    const command = await script(
      "console.log('No model in the setup file runs on this computer, so nothing was translated.');",
    );
    const lines: string[] = [];
    await translateInBuild({ root, log: (l) => lines.push(l), command });
    expect(lines).toEqual([]);
  });

  test('a worker of the same build skips it', async () => {
    // What a Next.js worker inherits from the process that started the build for this app.
    process.env.BLANK_TRANSLATION_BUILD = root;
    const command = await script("console.log('should not run');");
    const lines: string[] = [];
    await translateInBuild({ root, log: (l) => lines.push(l), command });
    expect(lines).toEqual([]);
  });

  test('a second app in the same process is not skipped', async () => {
    const other = await mkdtemp(join(tmpdir(), 'bt-build-other-'));
    try {
      const command = await script("console.log('translated');");
      const lines: string[] = [];
      await translateInBuild({ root, log: (l) => lines.push(l), command });
      await translateInBuild({ root: other, log: (l) => lines.push(l), command });
      expect(lines).toEqual(['blank-translation  translated', 'blank-translation  translated']);
    } finally {
      await rm(other, { recursive: true, force: true });
    }
  });

  test('a later build of the same app translates again', async () => {
    const command = await script("console.log('translated');");
    const lines: string[] = [];
    await translateInBuild({ root, log: (l) => lines.push(l), command });
    await translateInBuild({ root, log: (l) => lines.push(l), command });
    expect(lines).toHaveLength(2);
  });
});

describe('translate --local-only', () => {
  beforeEach(async () => {
    await mkdir(join(root, 'src'));
    await writeFile(
      join(root, 'src/page.tsx'),
      "import { T } from 'blank-translation/react';\nexport const P = () => <T>Turn off email notifications</T>;",
    );
  });

  test('never calls a hosted model', async () => {
    let hostedCalls = 0;
    const hosted: Model = async () => {
      hostedCalls++;
      return {};
    };
    const local = sentenceModel(async (s) => s.map(() => 'E-Mail-Benachrichtigungen ausschalten'), {
      local: true,
    });
    const ok = await translateCommand({
      root,
      log: () => {},
      localOnly: true,
      config: blankTranslation({
        sourceLocale: 'en',
        locales: ['en', 'de'],
        model: [local, hosted],
      }),
    });
    expect(ok).toBe(true);
    expect(hostedCalls).toBe(0);
    expect(await readFile(join(root, 'locales/de.json'), 'utf8')).toContain('ausschalten');
  });

  test('leaves for the hosted model what the local one should not do', async () => {
    await writeFile(
      join(root, 'src/page.tsx'),
      "import { T } from 'blank-translation/react';\nexport const P = () => <><T>Open</T><T>Turn off email notifications</T><T>You can withdraw from the contract today</T></>;",
    );
    const inferred: string[] = [];
    const asked: string[] = [];
    const local = sentenceModel(
      async (s) => {
        inferred.push(...s);
        return s.map((_, i) => `Das ist die Antwort ${'abc'[i]} ohne das Wort`);
      },
      { local: true },
    );
    const hosted: Model = async (r) => {
      asked.push(...r.messages.map((m) => m.source));
      return Object.fromEntries(r.messages.map((m) => [m.id, 'Jetzt widerrufen']));
    };
    const config = blankTranslation({
      sourceLocale: 'en',
      locales: ['en', 'de'],
      model: [local, hosted],
      terms: { withdraw: { de: 'widerruf' } },
    });
    const log: string[] = [];
    await translateCommand({ root, log: (l) => log.push(l), localOnly: true, config });
    expect(inferred).not.toContain('Open');
    expect(log.join('\n')).toContain('the local model leaves this text out');
    await translateCommand({ root, log: () => {}, config });
    expect(asked.sort()).toEqual(['Open', 'You can withdraw from the contract today']);
  });

  test('a local model that cannot run in a build still says why', async () => {
    const local: Model = Object.assign(
      async () => {
        throw new Error('NLLB has no code for "sr-Latn"');
      },
      { local: true },
    );
    const log: string[] = [];
    await translateCommand({
      root,
      log: (l) => log.push(l),
      localOnly: true,
      config: blankTranslation({
        sourceLocale: 'en',
        locales: ['en', 'de'],
        model: [local, async () => ({})],
      }),
    });
    expect(log.join('\n')).toContain('NLLB has no code');
  });

  test('without a local model, says so and changes nothing', async () => {
    const log: string[] = [];
    const hosted: Model = async () => ({});
    const ok = await translateCommand({
      root,
      log: (l) => log.push(l),
      localOnly: true,
      config: blankTranslation({ sourceLocale: 'en', locales: ['en', 'de'], model: hosted }),
    });
    expect(ok).toBe(true);
    expect(log).toEqual([
      'No model in the setup file runs on this computer, so nothing was translated.',
    ]);
  });
});
