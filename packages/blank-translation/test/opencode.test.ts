import { existsSync } from 'node:fs';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { classify } from '../src/cli/model-client.ts';
import { readModels } from '../src/model.ts';
import { opencode } from '../src/opencode.ts';
import { translateMessages } from '../src/translate.ts';

// A stand-in for `opencode`: it writes down how it was called and prints the events that the test gives it.

let root = '';
let command = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-opencode-'));
  command = join(root, 'opencode');
  vi.stubEnv('OPENCODE_CONFIG', undefined);
  vi.stubEnv('OPENCODE_CONFIG_DIR', undefined);
  vi.stubEnv('XDG_CONFIG_HOME', root);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

/** `body` runs once the input is read. `print(code, ...events)` ends it, and `text(answer)` is an event. */
async function program(body: string) {
  await writeFile(
    command,
    `#!${process.execPath}
const { readdirSync, writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
let input = '';
process.stdin.on('data', (d) => (input += d)).on('end', () => {
  const { OPENCODE_CONFIG: file, OPENCODE_CONFIG_DIR: folder, OPENCODE_CONFIG_CONTENT: content } = process.env;
  writeFileSync(${JSON.stringify(join(root, 'call.json'))}, JSON.stringify({
    args, input, file, folder, inFolder: readdirSync(folder), cwd: process.cwd(), config: JSON.parse(content),
  }));
  const print = (code, ...events) => process.stdout.write(events.map((e) => JSON.stringify(e) + '\\n').join(''), () => process.exit(code));
  const text = (text) => ({ type: 'text', part: { type: 'text', text } });
  const ids = JSON.parse(input).messages.map((m) => m.id);
  const answer = (text) => JSON.stringify({ translations: ids.map((id) => ({ id, text })) });
  ${body}
});
`,
  );
  await chmod(command, 0o755);
}
const call = async () => JSON.parse(await readFile(join(root, 'call.json'), 'utf8'));
const request = { from: 'en', to: 'pl', messages: [{ id: 'aaaaaaaa1', source: 'Save file' }] };
const good =
  "print(0, { type: 'step_start' }, text(answer('Zapisz plik')), { type: 'step_finish' });";
const errorOf = () =>
  Promise.resolve(opencode(undefined, { command })(request)).then(
    () => undefined,
    (error: Error) => error,
  );

describe.skipIf(process.platform === 'win32')('opencode', () => {
  test('asks for one answer, as an agent without tools, in an empty folder', async () => {
    await program(good);
    const model = opencode('anthropic/claude-haiku-5-5', { command });
    const [result] = await translateMessages({
      ...request,
      models: readModels(model),
      instructions: 'Say "du".',
    });
    expect(result).toMatchObject({ status: 'accepted', target: 'Zapisz plik' });

    const { args, input, folder, inFolder, cwd, config } = await call();
    expect(args).toEqual(expect.arrayContaining(['run', '--standalone', '--title']));
    expect(args.slice(-2)).toEqual(['--model', 'anthropic/claude-haiku-5-5']);
    const agent = config.agent[args[args.indexOf('--agent') + 1]];
    expect(agent.permission).toEqual({ '*': 'deny' });
    expect(agent.prompt).toContain('Say "du".');
    expect(input).toContain('Save file');
    expect(args.join(' ')).not.toContain('Save file');
    // OpenCode reads AGENTS.md from both, so they must not be the person's own.
    expect(inFolder).toEqual([]);
    expect(cwd).toContain('blank-translation-opencode-');
    expect(existsSync(folder)).toBe(false);
  });

  test("without a name it takes OpenCode's own model, and the person's file still defines providers", async () => {
    await program(good);
    expect(await opencode(undefined, { command })(request)).toEqual({ aaaaaaaa1: 'Zapisz plik' });
    expect((await call()).args).not.toContain('--model');
    expect((await call()).file).toBeUndefined();

    vi.stubEnv('OPENCODE_CONFIG_DIR', root);
    await writeFile(join(root, 'opencode.json'), '{}');
    await opencode(undefined, { command })(request);
    expect((await call()).file).toBe(join(root, 'opencode.json'));
  });

  test('reads an answer between ``` lines, and takes other text as no answer', async () => {
    await program("print(0, text('```json\\n' + answer('Zapisz plik') + '\\n```'));");
    expect(await opencode(undefined, { command })(request)).toEqual({ aaaaaaaa1: 'Zapisz plik' });
    await program("print(0, text('Sure!'));");
    expect(await opencode(undefined, { command })(request)).toEqual({});
  });

  const failed = (type: string, message: string) =>
    `print(1, { type: 'error', error: ${JSON.stringify({ type, message })} });`;
  test.each([
    [
      'a used-up plan',
      failed('provider.free-limit', 'Free usage limit reached.'),
      'limit reached',
      'ModelFatal',
    ],
    [
      'an unknown model',
      failed('provider.no-route', 'Model unavailable: a/b'),
      'opencode models',
      'ModelFatal',
    ],
    ['a server error', failed('provider.error', 'socket closed'), 'socket closed', 'ModelFailed'],
    [
      'an old version',
      `console.error('Unrecognized flag: --standalone'); process.exit(1);`,
      'opencode upgrade',
      'ModelFatal',
    ],
  ])('%s', async (_, body, words, tag) => {
    await program(body);
    const error = await errorOf();
    expect(error?.message).toContain(words);
    expect(classify(error)._tag).toBe(tag);
  });

  test('not installed: says what to install and stops the run', async () => {
    const error = await errorOf();
    expect(error?.message).toContain('Install OpenCode: https://');
    expect(classify(error)._tag).toBe('ModelFatal');
  });
});
