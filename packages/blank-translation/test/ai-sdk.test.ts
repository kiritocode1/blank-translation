import { MockLanguageModelV4 } from 'ai/test';
import { expect, test } from 'vitest';
import { aiSdk } from '../src/ai-sdk.ts';
import { readModels } from '../src/model.ts';
import { translateMessages } from '../src/translate.ts';

type Prompt = {
  messages: { id: string; text: string }[];
  pluralForms: string[];
  terms?: Record<string, string[]>;
};
type Answer = { id: string; text: string }[];

/** An AI SDK model that answers with what `reply` returns. */
const model = (reply: (prompt: Prompt) => Answer) =>
  rawModel((prompt) => JSON.stringify({ translations: reply(prompt) }));

/** The same, but `reply` returns the whole reply. */
const rawModel = (reply: (prompt: Prompt) => string, finish: 'stop' | 'length' = 'stop') =>
  new MockLanguageModelV4({
    doGenerate: async ({ prompt }) => {
      const user = prompt.find((message) => message.role === 'user');
      const part = user?.content[0];
      const request = JSON.parse(part && 'text' in part ? part.text : '{}') as Prompt;
      return {
        content: [{ type: 'text', text: reply(request) }],
        finishReason: { unified: finish, raw: undefined },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 1, text: 1, reasoning: 0 },
        },
        warnings: [],
      };
    },
  });

const request = {
  from: 'en',
  to: 'pl',
  messages: [
    { id: 'aaaaaaaa11', source: 'Save' },
    { id: 'aaaaaaaa22', source: 'Delete' },
  ],
};

test('matches answers to texts, also when two keys start the same', async () => {
  const translate = aiSdk(
    model(({ messages }) => messages.map((m) => ({ id: m.id, text: `PL ${m.text}` }))),
  );
  expect(await translate(request)).toEqual({ aaaaaaaa11: 'PL Save', aaaaaaaa22: 'PL Delete' });
});

test.each<[string, (prompt: Prompt) => Answer]>([
  [
    'counts instead of copying the ids',
    ({ messages }) => messages.map((m, i) => ({ id: `${i + 1}`, text: m.text })),
  ],
  ['uses an id twice', ({ messages: [m] }) => [m, m].map((x) => ({ id: x?.id ?? '', text: 'x' }))],
])('trusts nothing from a model that %s', async (_, reply) => {
  expect(await aiSdk(model(reply))(request)).toEqual({});
});

test('names the plural forms of the language', async () => {
  let forms: string[] = [];
  await aiSdk(
    model((prompt) => {
      forms = prompt.pluralForms;
      return [];
    }),
  )(request);
  expect(forms.sort()).toEqual(['few', 'many', 'one', 'other']);
});

test('sends the glossary words of the request', async () => {
  let seen: Prompt['terms'];
  await aiSdk(
    model((prompt) => {
      seen = prompt.terms;
      return [];
    }),
  )({ ...request, terms: { withdraw: ['odstąp'] } });
  expect(seen).toEqual({ withdraw: ['odstąp'] });
});

test('tells the model the shape of the answer, for providers that do not enforce the schema', async () => {
  const mock = model(() => []);
  await aiSdk(mock)(request);
  const system = mock.doGenerateCalls[0]?.prompt.find((message) => message.role === 'system');
  expect(system?.content).toContain('{"translations": [{"id": "...", "text": "..."}]}');
});

const wrongShape = ({ messages }: Prompt) => JSON.stringify({ messages });

test.each<[string, (prompt: Prompt) => string]>([
  ['another shape', wrongShape],
  ['a list with null', () => '{"translations": [null]}'],
  ['a sentence', () => 'Here are your translations.'],
  ['nothing', () => ''],
])('asks again after %s', async (_, reply) => {
  let calls = 0;
  const translate = aiSdk(
    rawModel((prompt) => {
      if (++calls === 1) return reply(prompt);
      return JSON.stringify({ translations: prompt.messages.map((m) => ({ ...m, text: 'PL' })) });
    }),
  );
  const results = await translateMessages({ ...request, models: readModels(translate) });
  expect(results.map(({ status, attempts }) => [status, attempts])).toEqual([
    ['accepted', 2],
    ['accepted', 2],
  ]);
});

test('gives up after three replies in the wrong shape', async () => {
  const mock = rawModel(wrongShape);
  const [result] = await translateMessages({ ...request, models: readModels(aiSdk(mock)) });
  expect(result).toMatchObject({ status: 'failed', reason: 'the model gave no answer' });
  expect(mock.doGenerateCalls).toHaveLength(3);
});

test('keeps the good texts when one text is missing', async () => {
  const reply = ({ messages: [a, b] }: Prompt) =>
    JSON.stringify({
      translations: [
        { id: a?.id, text: 'Zapisz' },
        { id: b?.id, text: null },
      ],
    });
  expect(await aiSdk(rawModel(reply))(request)).toEqual({ aaaaaaaa11: 'Zapisz' });
});

test('does not pay again for a reply that was cut off', async () => {
  const mock = rawModel(() => '{"translations": [{"id": "aaaa', 'length');
  const [result] = await translateMessages({ ...request, models: readModels(aiSdk(mock)) });
  expect(result).toMatchObject({ status: 'failed', attempts: 1 });
  expect(mock.doGenerateCalls).toHaveLength(1);
});
