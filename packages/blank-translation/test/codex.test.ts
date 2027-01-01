import { existsSync } from 'node:fs';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { classify } from '../src/cli/model-client.ts';
import { codex } from '../src/codex.ts';
import { readModels } from '../src/model.ts';
import { translateMessages } from '../src/translate.ts';

// A stand-in for `codex`: it writes down how it was called and prints the events that the test gives it.

let root = '';
let command = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-codex-'));
  command = join(root, 'codex');
  vi.stubEnv('CODEX_API_KEY', undefined);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

/** `body` runs for `codex exec`. `print(...events)` ends it, and `answer(text)` is a good last message. */
async function program(body: string, { signedIn = true } = {}) {
  await writeFile(
    command,
    `#!${process.execPath}
const { appendFileSync, readFileSync, writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'login') {
  appendFileSync(${JSON.stringify(join(root, 'logins'))}, 'x');
  process.exit(${signedIn ? 0 : 1});
}
let input = '';
process.stdin.on('data', (d) => (input += d)).on('end', () => {
  const after = (flag) => args[args.indexOf(flag) + 1];
  const config = Object.fromEntries(args.flatMap((a, i) => (args[i - 1] === '--config' ? [[a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]] : [])));
  writeFileSync(${JSON.stringify(join(root, 'call.json'))}, JSON.stringify({
    args, input, config, cwd: process.cwd(), model: after('--model'),
    schema: JSON.parse(readFileSync(after('--output-schema'), 'utf8')),
    instructions: readFileSync(JSON.parse(config.model_instructions_file), 'utf8'),
  }));
  const print = (code, ...events) => process.stdout.write(events.map((e) => JSON.stringify(e) + '\\n').join(''), () => process.exit(code));
  const ids = JSON.parse(input).messages.map((m) => m.id);
  const answer = (text) => ({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({ translations: ids.map((id) => ({ id, text })) }) } });
  ${body}
});
`,
  );
  await chmod(command, 0o755);
}
const call = async () => JSON.parse(await readFile(join(root, 'call.json'), 'utf8'));
const logins = async () => (await readFile(join(root, 'logins'), 'utf8').catch(() => '')).length;

const request = { from: 'en', to: 'pl', messages: [{ id: 'aaaaaaaa1', source: 'Save file' }] };
const errorOf = (signal?: AbortSignal) =>
  Promise.resolve(codex('luna', { command })({ ...request, ...(signal ? { signal } : {}) })).then(
    () => undefined,
    (error: Error) => error,
  );
const good =
  "print(0, { type: 'turn.started' }, answer('Zapisz plik'), { type: 'turn.completed' });";

describe.skipIf(process.platform === 'win32')('codex', () => {
  test('asks for one answer, without commands, settings for code or a saved session', async () => {
    await program(good);
    const model = codex('sol', { command, effort: 'high' });
    const [result] = await translateMessages({
      ...request,
      models: readModels(model),
      instructions: 'Say "du".',
    });
    expect(result).toMatchObject({ status: 'accepted', target: 'Zapisz plik' });

    const { args, input, config, cwd, model: name, schema, instructions } = await call();
    expect(name).toBe('gpt-6.2-sol');
    expect(args).toEqual(
      expect.arrayContaining(['exec', '--ephemeral', '--ignore-user-config', 'read-only']),
    );
    expect(config).toMatchObject({
      model_reasoning_effort: '"high"',
      project_doc_max_bytes: '0',
      'features.shell_tool': 'false',
      'agents.enabled': 'false',
    });
    expect(config.developer_instructions).toContain('AGENTS.md');
    expect(schema.required).toEqual(['translations']);
    expect(instructions).toContain('Say "du".');
    expect(input).toContain('Save file');
    expect(args.join(' ')).not.toContain('Save file');
    // Its folder is empty but for its own two files, and gone afterwards.
    expect(cwd).toContain('blank-translation-codex-');
    expect(existsSync(cwd)).toBe(false);
  });

  test('takes Luna when no model is named, and checks the sign-in once', async () => {
    await program(good);
    vi.stubEnv('PATH', `${root}:${process.env.PATH}`);
    const model = codex();
    await model(request);
    await model(request);
    expect((await call()).model).toBe('gpt-6-luna');
    expect(await logins()).toBe(1);
  });

  test('with CODEX_API_KEY, it does not look for a sign-in', async () => {
    await program(good, { signedIn: false });
    vi.stubEnv('CODEX_API_KEY', 'test');
    expect(await codex('luna', { command })(request)).toEqual({ aaaaaaaa1: 'Zapisz plik' });
    expect(await logins()).toBe(0);
  });

  test('not signed in: says so before it asks for anything', async () => {
    await program(good, { signedIn: false });
    const error = await errorOf();
    expect(error?.message).toContain('codex login');
    expect(classify(error)._tag).toBe('ModelFatal');
    expect(existsSync(join(root, 'call.json'))).toBe(false);
  });

  test('after a person signs in, the same model works', async () => {
    await program(good, { signedIn: false });
    const model = codex('luna', { command });
    await expect(model(request)).rejects.toThrow('codex login');
    await program(good);
    expect(await model(request)).toEqual({ aaaaaaaa1: 'Zapisz plik' });
  });

  test('a stop also ends a sign-in check that hangs', async () => {
    await writeFile(command, '#!/bin/sh\nexec sleep 20\n');
    await chmod(command, 0o755);
    const error = await errorOf(AbortSignal.timeout(200));
    expect(error?.name).toBe('AbortError');
  });

  test('a warning before the answer does not count, and another shape is no answer', async () => {
    await program(
      "print(0, { type: 'item.completed', item: { type: 'error', message: 'old' } }, answer('Zapisz plik'));",
    );
    expect(await codex('luna', { command })(request)).toEqual({ aaaaaaaa1: 'Zapisz plik' });
    await program(
      "print(0, { type: 'item.completed', item: { type: 'agent_message', text: 'Sure!' } });",
    );
    expect(await codex('luna', { command })(request)).toEqual({});
  });

  const failed = (message: string) =>
    `print(1, { type: 'error', message: 'Reconnecting' }, { type: 'turn.failed', error: { message: ${JSON.stringify(message)} } });`;
  test.each([
    [
      'a model that the plan lacks',
      failed(
        JSON.stringify({ status: 400, error: { message: "The 'x' model is not supported." } }),
      ),
      "Codex: The 'x' model is not supported. To see the models of your plan",
      'ModelFatal',
    ],
    [
      'a used-up plan',
      failed("You've hit your usage limit. Try again at 3pm."),
      'again at 3pm',
      'ModelFatal',
    ],
    [
      'a sign-in that ended',
      failed('unexpected status 401 Unauthorized'),
      'codex login',
      'ModelFatal',
    ],
    ['a server error', failed('stream disconnected'), 'stream disconnected', 'ModelFailed'],
    [
      'an old version',
      `console.error("error: unexpected argument '--ignore-rules' found"); process.exit(2);`,
      'codex update',
      'ModelFatal',
    ],
  ])('%s', async (_, body, words, tag) => {
    await program(body);
    const error = await errorOf();
    expect(error?.message).toContain(words);
    expect(classify(error)._tag).toBe(tag);
    const { cwd } = await call();
    expect(existsSync(cwd)).toBe(false);
  });

  test('not installed: says what to install and stops the run', async () => {
    const error = await errorOf();
    expect(error?.message).toContain('Install Codex: https://');
    expect(classify(error)._tag).toBe('ModelFatal');
  });

  test('a stop ends the program and removes its folder', async () => {
    await program('setTimeout(() => {}, 20_000);');
    const stop = new AbortController();
    const ended = errorOf(stop.signal);
    await vi.waitFor(() => expect(existsSync(join(root, 'call.json'))).toBe(true), 5000);
    stop.abort();
    expect((await ended)?.name).toBe('AbortError');
    const { cwd } = await call();
    expect(existsSync(cwd)).toBe(false);
  });
});
