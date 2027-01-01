import { existsSync } from 'node:fs';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { claudeCode } from '../src/claude.ts';
import { classify } from '../src/cli/model-client.ts';
import { readModels } from '../src/model.ts';
import { translateMessages } from '../src/translate.ts';

// A stand-in for `claude`: it writes down how it was called and answers with what the test gives it.

let root = '';
let command = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-claude-'));
  command = join(root, 'claude');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

/** `body` runs in the stand-in, with `input` from stdin and `answer(text)` to print a good result. */
async function claude(body: string) {
  await writeFile(
    command,
    `#!${process.execPath}
const { writeFileSync } = require('node:fs');
let input = '';
process.stdin.on('data', (d) => (input += d)).on('end', () => {
  writeFileSync(${JSON.stringify(join(root, 'call.json'))}, JSON.stringify({ args: process.argv.slice(2), input, env: process.env, cwd: process.cwd() }));
  const ids = JSON.parse(input).messages.map((m) => m.id);
  const result = (fields) => ({ type: 'result', is_error: false, ...fields });
  const answer = (text) => result({ structured_output: { translations: ids.map((id) => ({ id, text })) } });
  const print = (value, code = 0) => process.stdout.write(JSON.stringify(value), () => process.exit(code));
  ${body}
});
`,
  );
  await chmod(command, 0o755);
}
const call = async () =>
  JSON.parse(await readFile(join(root, 'call.json'), 'utf8')) as {
    args: string[];
    input: string;
    env: Record<string, string>;
    cwd: string;
  };

const request = { from: 'en', to: 'pl', messages: [{ id: 'aaaaaaaa1', source: 'Save file' }] };
const errorOf = (signal?: AbortSignal) =>
  Promise.resolve(
    claudeCode('haiku', { command })({ ...request, ...(signal ? { signal } : {}) }),
  ).then(
    () => undefined,
    (error: Error) => error,
  );

describe.skipIf(process.platform === 'win32')('claudeCode', () => {
  test('asks for one answer, without tools, settings for code or a saved session', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'outer');
    await claude("print(answer('Zapisz plik'));");
    const model = claudeCode('sonnet', { command, effort: 'high' });
    const [result] = await translateMessages({
      ...request,
      models: readModels(model),
      instructions: 'Be brief.',
    });
    expect(result).toMatchObject({ status: 'accepted', target: 'Zapisz plik' });

    const { args, input, env, cwd } = await call();
    const after = (flag: string) => args[args.indexOf(flag) + 1];
    expect(after('--model')).toBe('sonnet');
    expect(after('--effort')).toBe('high');
    expect(after('--tools')).toBe('');
    expect(after('--system-prompt')).toContain('Be brief.');
    expect(args).toEqual(expect.arrayContaining(['--safe-mode', '--no-session-persistence']));
    // The texts go through the input, where no other user of the computer can read them.
    expect(input).toContain('Save file');
    expect(args.join(' ')).not.toContain('Save file');
    expect(env).not.toHaveProperty('CLAUDECODE');
    expect(env).not.toHaveProperty('CLAUDE_CODE_SESSION_ID');
    expect(cwd).not.toBe(process.cwd());
  });

  test('takes Haiku when no model is named', async () => {
    await claude("print(answer('Zapisz plik'));");
    vi.stubEnv('PATH', `${root}:${process.env.PATH}`);
    expect(await claudeCode()(request)).toEqual({ aaaaaaaa1: 'Zapisz plik' });
    const { args } = await call();
    expect(args[args.indexOf('--model') + 1]).toBe('haiku');
  });

  test('reads the result from a list of events, as with verbose settings', async () => {
    await claude("print([{ type: 'system' }, answer('Zapisz plik')]);");
    expect(await claudeCode('haiku', { command })(request)).toEqual({ aaaaaaaa1: 'Zapisz plik' });
  });

  test('a result without an answer counts as no answer, so the texts are asked for again', async () => {
    await claude('print(result({}));');
    expect(await claudeCode('haiku', { command })(request)).toEqual({});
  });

  test.each([
    [
      'not signed in',
      "print(result({ is_error: true, result: 'Not logged in · Please run /login' }), 1);",
      'claude auth login',
      'ModelFatal',
    ],
    [
      'a wrong model',
      "print(result({ is_error: true, api_error_status: 404, result: 'no model x' }), 1);",
      'Claude Code: no model x',
      'ModelFatal',
    ],
    [
      'a plan limit',
      "print(result({ is_error: true, api_error_status: 429, result: 'Limit reached, resets 3pm' }), 1);",
      'resets 3pm',
      'ModelFatal',
    ],
    [
      'a server error',
      "print(result({ is_error: true, api_error_status: 500, result: 'API Error: 500' }), 1);",
      'API Error: 500',
      'ModelFailed',
    ],
    [
      'an old version',
      "console.error('unknown option --safe-mode'); process.exit(1);",
      'claude update',
      'ModelFatal',
    ],
  ])('%s', async (_, body, words, tag) => {
    await claude(body);
    const error = await errorOf();
    expect(error?.message).toContain(words);
    expect(classify(error)._tag).toBe(tag);
  });

  test('not installed: says what to install and stops the run', async () => {
    const error = await errorOf();
    expect(error?.message).toContain('Install Claude Code: https://');
    expect(classify(error)._tag).toBe('ModelFatal');
  });

  test('a stop ends the program', async () => {
    await claude(
      `setTimeout(() => writeFileSync(${JSON.stringify(join(root, 'late'))}, ''), 1000);`,
    );
    const stop = new AbortController();
    const ended = errorOf(stop.signal);
    await vi.waitFor(() => expect(existsSync(join(root, 'call.json'))).toBe(true), 5000);
    stop.abort();
    expect((await ended)?.name).toBe('AbortError');
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(existsSync(join(root, 'late'))).toBe(false);
  });
});
