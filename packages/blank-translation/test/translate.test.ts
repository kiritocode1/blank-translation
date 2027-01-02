import { expect, expectTypeOf, test } from 'vitest';
import { blankTranslation, type Model, type ModelRequest } from '../src/index.ts';
import { readModels } from '../src/model.ts';
import { translateMessages } from '../src/translate.ts';

const setup = (model: Model) =>
  blankTranslation({ sourceLocale: 'en', locales: ['en', 'de'], model, instructions: 'Be brief.' });
const messages = [{ id: 'a', source: 'Hi {name}', context: 'greeting' }];

test('saves a good answer and tells the model what it needs', async () => {
  const requests: ModelRequest[] = [];
  const bt = setup(async (request) => {
    requests.push(request);
    return { a: 'Hallo {name}' };
  });
  expect(await bt.translateMessages({ to: 'de', messages })).toEqual([
    { id: 'a', status: 'accepted', target: 'Hallo {name}', issues: [], attempts: 1 },
  ]);
  expect(requests).toEqual([{ from: 'en', to: 'de', messages, instructions: 'Be brief.' }]);
});

test('sends a rejected answer back with its issues', async () => {
  const seen: unknown[] = [];
  const bt = setup(async ({ messages: [message] }) => {
    seen.push(message?.rejected);
    return { a: seen.length === 1 ? 'Hallo' : 'Hallo {name}' };
  });
  const [result] = await bt.translateMessages({ to: 'de', messages });
  expect(result).toMatchObject({ status: 'accepted', attempts: 2 });
  expect(seen).toEqual([
    undefined,
    { target: 'Hallo', issues: [{ severity: 'reject', code: 'variable-lost', detail: 'name' }] },
  ]);
});

test('still says what was wrong when the model stops answering', async () => {
  let calls = 0;
  const bt = setup(async () => (++calls === 1 ? { a: 'Hallo' } : {}));
  const [result] = await bt.translateMessages({ to: 'de', messages });
  expect(result).toMatchObject({
    status: 'failed',
    reason: 'every answer was rejected',
    issues: [{ code: 'variable-lost', detail: 'name' }],
  });
});

test('gives up after three answers and never returns a rejected one', async () => {
  let calls = 0;
  const bt = setup(async () => {
    calls++;
    return { a: 'Hallo' };
  });
  const [result] = await bt.translateMessages({ to: 'de', messages });
  expect(calls).toBe(3);
  expect(result).toMatchObject({ status: 'failed', reason: 'every answer was rejected' });
  expect(result).not.toHaveProperty('target');
});

test('asks again only for what is missing, and one failed call does not lose the rest', async () => {
  const many = Array.from({ length: 45 }, (_, i) => ({ id: `m${i}`, source: `Text ${i}` }));
  const sizes: number[] = [];
  const bt = setup(async ({ messages: batch }) => {
    sizes.push(batch.length);
    if (batch.some((m) => m.id === 'm44')) throw new Error('rate limit');
    return Object.fromEntries(
      batch.filter((m) => m.id !== 'm3' || batch.length === 1).map((m) => [m.id, `Wort ${m.id}`]),
    );
  });
  const results = await bt.translateMessages({ to: 'de', messages: many });
  expect(results.map((r) => r.id)).toEqual(many.map((m) => m.id));
  expect(results.filter((r) => r.status === 'accepted')).toHaveLength(40);
  expect(results.at(-1)).toMatchObject({
    status: 'failed',
    reason: expect.stringContaining('rate limit'),
  });
  expect(sizes.sort((a, b) => a - b)).toEqual([1, 5, 20, 20]);
});

test('refuses a setup that cannot work', () => {
  const model: Model = async () => ({});
  const make =
    (locales: string[], sourceLocale = 'en') =>
    () =>
      blankTranslation({ sourceLocale, locales, model });
  const invalid = expect.objectContaining({ code: 'invalid-config' });
  expect(make(['de'])).toThrow(invalid);
  expect(make(['en', 'de', 'de'])).toThrow(invalid);
  expect(make(['en', 'pt_BR'])).toThrow(invalid);
});

// A setup file runs without a type check, so each of these gets here.
test.each([
  ['nothing', undefined, 'sourceLocale must be text'],
  ['no locales', { locales: undefined }, 'locales must be a list of texts'],
  ['locales as text', { locales: 'en' }, 'locales must be a list of texts'],
  ['a folder that is a number', { directory: 3 }, 'directory must be text'],
  ['one folder as text', { include: '../ui' }, 'include must be a list of texts'],
  ['instructions as an object', { instructions: {} }, 'instructions must be text'],
  ['terms as a list', { terms: ['withdraw'] }, 'terms must be such as'],
  ['a term without words', { terms: { withdraw: null } }, 'terms must be such as'],
  ['no model', { model: undefined }, 'model must be a function'],
])('says which option is wrong: %s', (_, wrong, message) => {
  const right = { sourceLocale: 'en', locales: ['en', 'de'], model: async () => ({}) };
  const config = wrong && { ...right, ...wrong };
  expect(() => blankTranslation(config as never)).toThrow(
    expect.objectContaining({ code: 'invalid-config', message: expect.stringContaining(message) }),
  );
});

test('only accepts your own locales', () => {
  const bt = setup(async () => ({}));
  expectTypeOf(bt.translateMessages).parameter(0).toHaveProperty('to').toEqualTypeOf<'en' | 'de'>();
  const model: Model = async () => ({});
  // @ts-expect-error The source locale must be one of the locales.
  expect(() => blankTranslation({ sourceLocale: 'fr', locales: ['en'], model })).toThrow();
});

test('reports a text that can never pass, without paying for it', async () => {
  const asked: string[] = [];
  const bt = setup(async ({ messages: batch }) => {
    asked.push(...batch.map((m) => m.id));
    return Object.fromEntries(batch.map((m) => [m.id, 'Speichern']));
  });
  const plurals = Array.from({ length: 12 }, (_, i) => `{n${i}, plural, one {a} other {b}}`).join(
    ' ',
  );
  const results = await bt.translateMessages({
    to: 'de',
    messages: [
      { id: 'big', source: plurals },
      { id: 'bad', source: 'Hi {' },
      { id: 'ok', source: 'Save' },
    ],
  });
  expect(results.map((r) => r.status)).toEqual(['failed', 'failed', 'accepted']);
  expect(asked).toEqual(['ok']);
});

test.each([
  null,
  undefined,
  { a: null },
  { a: { text: 'Hi' } },
  { __proto__: { a: 'Hallo {name}' } },
])('survives a model that returns %j', async (answer) => {
  const bt = setup(async () => answer as never);
  const [result] = await bt.translateMessages({ to: 'de', messages });
  expect(result).toMatchObject({ status: 'failed', reason: 'the model gave no answer' });
});

test.each([
  ['text', 'a string'],
  [3, 'a number'],
  [[{ id: 'a', text: 'Hallo {name}' }], 'a list'],
])('says what a model function returned instead of texts: %j', async (answer, got) => {
  const bt = setup(async () => answer as never);
  const [result] = await bt.translateMessages({ to: 'de', messages });
  expect(result).toMatchObject({
    status: 'failed',
    reason: `the model call failed: the model returned ${got}, not an object with the text for each id`,
  });
});

test('sends an accepted translation to review when its meaning check fails', async () => {
  const checked: unknown[] = [];
  const bt = blankTranslation({
    sourceLocale: 'en',
    locales: ['en', 'de'],
    model: async () => ({ a: 'Ihre Karte wurde belastet.', b: 'Gespeichert.' }),
    meaning: async (translations) => {
      checked.push(...translations);
      return translations.map((t) => (t.source.includes('not') ? 'scored low' : undefined));
    },
  });
  const results = await bt.translateMessages({
    to: 'de',
    messages: [
      { id: 'a', source: 'Your card was not charged.' },
      { id: 'b', source: 'Saved.' },
    ],
  });
  expect(results).toEqual([
    {
      id: 'a',
      status: 'review',
      target: 'Ihre Karte wurde belastet.',
      issues: [{ severity: 'review', code: 'meaning-lost', detail: 'scored low' }],
      attempts: 1,
    },
    { id: 'b', status: 'accepted', target: 'Gespeichert.', issues: [], attempts: 1 },
  ]);
  expect(checked).toEqual([
    { source: 'Your card was not charged.', target: 'Ihre Karte wurde belastet.', to: 'de' },
    { source: 'Saved.', target: 'Gespeichert.', to: 'de' },
  ]);
});

test('keeps the translations when the meaning check cannot run', async () => {
  const bt = blankTranslation({
    sourceLocale: 'en',
    locales: ['en', 'de'],
    model: async () => ({ a: 'Hallo {name}' }),
    meaning: async () => {
      throw new Error('download failed');
    },
  });
  const [result] = await bt.translateMessages({ to: 'de', messages });
  expect(result).toMatchObject({
    status: 'review',
    target: 'Hallo {name}',
    issues: [
      {
        severity: 'review',
        code: 'meaning-lost',
        detail: 'the meaning check failed: download failed',
      },
    ],
  });
});

test('with a later model, an answer without its glossary word is not kept when the next call fails', async () => {
  let calls = 0;
  const [result] = await translateMessages({
    models: readModels(async () => {
      if (++calls > 1) throw new Error('out of memory');
      return { a: 'Sie können den Vertrag heute kündigen' };
    }),
    laterModel: true,
    from: 'en',
    to: 'de',
    terms: { withdraw: ['widerruf'] },
    messages: [{ id: 'a', source: 'You can withdraw from the contract today' }],
  });
  expect(result).toMatchObject({
    status: 'failed',
    reason: 'the model call failed: out of memory',
  });
});
