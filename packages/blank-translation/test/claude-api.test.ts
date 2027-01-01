import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { claudeApi } from '../src/claude.ts';
import { classify } from '../src/cli/model-client.ts';
import { readModels } from '../src/model.ts';
import { translateMessages } from '../src/translate.ts';

// The real SDK, against a server on this computer that answers in the format of the Claude API.

type Body = {
  model: string;
  system: { text: string; cache_control: unknown }[];
  messages: { content: string }[];
  output_config: { effort?: string; format: { type: string } };
};
type Reply = { status?: number; stop?: string; text?: (ids: string[]) => string };

let server: Server;
let bodies: Body[] = [];
let reply: Reply = {};
const good = (ids: string[]) =>
  JSON.stringify({ translations: ids.map((id) => ({ id, text: 'Zapisz plik' })) });

beforeEach(async () => {
  bodies = [];
  reply = {};
  server = createServer(async (request, response) => {
    let text = '';
    for await (const chunk of request) text += chunk;
    const body = JSON.parse(text) as Body;
    bodies.push(body);
    if (reply.status) {
      response.writeHead(reply.status, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ type: 'error', error: { type: 'x', message: 'said no' } }));
      return;
    }
    const asked = JSON.parse(body.messages[0]?.content ?? '{}') as { messages: { id: string }[] };
    const answer = (reply.text ?? good)(asked.messages.map(({ id }) => id));
    const usage = { input_tokens: 1, output_tokens: 1 };
    const message = { id: 'm', type: 'message', role: 'assistant', model: body.model, usage };
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const event of [
      { type: 'message_start', message: { ...message, content: [], stop_reason: null } },
      // Claude can think first, so the answer is not always the first block.
      { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: answer } },
      { type: 'content_block_stop', index: 1 },
      { type: 'message_delta', delta: { stop_reason: reply.stop ?? 'end_turn' }, usage },
      { type: 'message_stop' },
    ])
      response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
  vi.stubEnv('ANTHROPIC_AUTH_TOKEN', undefined);
  vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${port}`);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise((resolve) => server.close(resolve));
});

const request = { from: 'en', to: 'pl', messages: [{ id: 'aaaaaaaa1', source: 'Save file' }] };
const errorOf = (model = claudeApi()) =>
  Promise.resolve(model(request)).then(
    () => undefined,
    (error: Error) => error,
  );

test('sends one batch and reads the answer after the thinking', async () => {
  const model = claudeApi('sonnet', { effort: 'low' });
  const [result] = await translateMessages({
    ...request,
    models: readModels(model),
    instructions: 'Be brief.',
  });
  expect(result).toMatchObject({ status: 'accepted', target: 'Zapisz plik' });
  const [body] = bodies;
  expect(body).toMatchObject({
    model: 'claude-sonnet-5-6',
    output_config: { effort: 'low', format: { type: 'json_schema' } },
    system: [{ cache_control: { type: 'ephemeral' } }],
  });
  expect(body?.system[0]?.text).toContain('Be brief.');
});

test.each([
  [undefined, 'claude-haiku-5-5'],
  ['opus', 'claude-opus-5-6'],
  ['claude-haiku-4-5', 'claude-haiku-4-5'],
  // Not a name on every object.
  ['constructor', 'constructor'],
])('the model %s is %s, and no effort is sent unless asked', async (name, full) => {
  await claudeApi(name)(request);
  expect(bodies[0]?.model).toBe(full);
  expect(bodies[0]?.output_config).not.toHaveProperty('effort');
});

test.each([
  [401, 'ModelFatal'],
  [404, 'ModelFatal'],
  [429, 'ModelRetryable'],
  [529, 'ModelRetryable'],
  [400, 'ModelFailed'],
])('status %d is %s, after one call', async (status, tag) => {
  reply = { status };
  expect(classify(await errorOf())._tag).toBe(tag);
  expect(bodies).toHaveLength(1);
});

test.each([
  ['refusal', 'declined'],
  ['max_tokens', 'cut off'],
])('does not ask again after %s', async (stop, words) => {
  reply = { stop };
  const [result] = await translateMessages({ ...request, models: readModels(claudeApi()) });
  expect(result).toMatchObject({ status: 'failed', attempts: 1 });
  expect(result?.status === 'failed' && result.reason).toContain(words);
});

test('asks again after an answer that is not JSON', async () => {
  reply = { text: () => (bodies.length === 1 ? 'Here you go' : good(['aaaaaa'])) };
  const [result] = await translateMessages({ ...request, models: readModels(claudeApi()) });
  expect(result).toMatchObject({ status: 'accepted', attempts: 2 });
});

test('without a key, says where to put one and stops the run', async () => {
  vi.stubEnv('ANTHROPIC_API_KEY', undefined);
  // No sign-in of this computer either.
  vi.stubEnv('HOME', `${tmpdir()}/bt-no-home`);
  vi.stubEnv('XDG_CONFIG_HOME', `${tmpdir()}/bt-no-home`);
  const error = await errorOf();
  expect(error?.message).toContain('ANTHROPIC_API_KEY in .env.local');
  expect(classify(error)._tag).toBe('ModelFatal');
  expect(bodies).toHaveLength(0);
});
