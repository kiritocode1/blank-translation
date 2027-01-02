import { expect, test } from 'vitest';
import { blankTranslation, checkTranslation, type Model, type ModelRequest } from '../src/index.ts';
import { sentenceModel } from './sentences.ts';

const terms = {
  withdraw: { de: 'widerruf' },
  'supervisory authority': { de: ['Aufsichtsbehörde'] },
};
const source = 'You may withdraw your consent at any time.';
const right = 'Sie können Ihre Einwilligung jederzeit widerrufen.';
const wrong = 'Sie können Ihre Einwilligung jederzeit kündigen.';

const check = (target: string, text = source, locale = 'de') =>
  checkTranslation({ source: text, target, locale, terms: { withdraw: 'widerruf' } });

test('a translation without the glossary word waits for review', () => {
  expect(check(right).verdict).toBe('accept');
  expect(check(wrong)).toEqual({
    verdict: 'review',
    issues: [{ severity: 'review', code: 'term-missing', detail: '"withdraw" should be widerruf' }],
  });
});

test('the source word is found at the start of a word, the target word anywhere', () => {
  expect(
    check('Der Widerruf ist jederzeit möglich.', 'Withdrawal is possible at any time.').verdict,
  ).toBe('accept');
  // "withdraw" is not a word of "rewithdrawn", so the term does not apply.
  expect(check('Neu zurückgezogen.', 'Rewithdrawn.').verdict).toBe('accept');
  expect(
    checkTranslation({
      source,
      target: 'いつでも同意を撤回できます。',
      locale: 'ja',
      terms: { withdraw: ['撤回'] },
    }).verdict,
  ).toBe('accept');
});

const setup = (model: Model | Model[]) =>
  blankTranslation({ sourceLocale: 'en', locales: ['en', 'de', 'fr'], model, terms });
const messages = [{ id: 'a', source }];

test('a hosted model gets the words it needs and another try', async () => {
  const requests: ModelRequest[] = [];
  const bt = setup(async (request) => {
    requests.push(request);
    return { a: requests.length === 1 ? wrong : right };
  });
  const [result] = await bt.translateMessages({ to: 'de', messages });
  expect(result).toMatchObject({ status: 'accepted', target: right, attempts: 2 });
  expect(requests[0]?.terms).toEqual({ withdraw: ['widerruf'] });
  expect(requests[1]?.messages[0]?.rejected?.issues[0]?.code).toBe('term-missing');
});

test('after three answers without the word, the last one waits for review', async () => {
  const [result] = await setup(async () => ({ a: wrong })).translateMessages({
    to: 'de',
    messages,
  });
  expect(result).toMatchObject({ status: 'review', target: wrong, attempts: 3 });
});

test('an answer that only misses the word is kept when wrong answers follow it', async () => {
  const seen: unknown[] = [];
  const bt = setup(async ({ messages: [message] }) => {
    seen.push(message?.rejected?.target);
    // The source copied back is rejected.
    return { a: seen.length === 1 ? wrong : source };
  });
  const [result] = await bt.translateMessages({ to: 'de', messages });
  expect(result).toMatchObject({
    status: 'review',
    target: wrong,
    issues: [{ code: 'term-missing' }],
    attempts: 3,
  });
  // The model still sees its last answer, not the kept one.
  expect(seen).toEqual([undefined, wrong, source]);
});

test('a local model alone keeps its answer for review', async () => {
  const local = sentenceModel(async (sentences) => sentences.map(() => wrong), 'computer');
  const [result] = await setup(local).translateMessages({ to: 'de', messages });
  expect(result).toMatchObject({
    status: 'review',
    target: wrong,
    issues: [{ code: 'term-missing' }],
  });
});

test('a local model hands a text without the word to the next model', async () => {
  const local = sentenceModel(async (sentences) => sentences.map(() => wrong), 'computer');
  const hosted: Model = async ({ messages: batch }) =>
    Object.fromEntries(batch.map((m) => [m.id, right]));
  const [result] = await setup([local, hosted]).translateMessages({ to: 'de', messages });
  expect(result).toMatchObject({ status: 'accepted', target: right });
});

test('texts without a glossary word get no terms', async () => {
  let seen: ModelRequest | undefined;
  await setup(async (request) => {
    seen = request;
    return { a: 'Speichern' };
  }).translateMessages({ to: 'de', messages: [{ id: 'a', source: 'Save' }] });
  expect(seen).not.toHaveProperty('terms');
});

test('refuses a glossary for a locale the app does not have', () => {
  const model: Model = async () => ({});
  expect(() =>
    blankTranslation({
      sourceLocale: 'en',
      locales: ['en', 'de'],
      model,
      // @ts-expect-error "fr" is not one of the locales.
      terms: { withdraw: { fr: 'rétract' } },
    }),
  ).toThrow(expect.objectContaining({ code: 'invalid-config' }));
  expect(() =>
    blankTranslation({
      sourceLocale: 'en',
      locales: ['en', 'de'],
      model,
      terms: { withdraw: { de: [] } },
    }),
  ).toThrow(expect.objectContaining({ code: 'invalid-config' }));
});
