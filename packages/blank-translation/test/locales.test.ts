import { expect, test, vi } from 'vitest';
import { defineLocales, readLocaleFile } from '../src/locales.ts';

const none = async () => ({ default: {} });
const locales = defineLocales('en', { de: none, 'pt-BR': none, 'zh-Hant': none });

test.each([
  ['de', 'de'],
  ['de-AT', 'de'],
  ['zh-Hant-TW', 'zh-Hant'],
  ['pt', 'pt-BR'],
  ['pt-PT', 'en'],
  ['d', 'en'],
  ['', 'en'],
  [undefined, 'en'],
  [[], 'en'],
  [['fr-FR', 'fr', 'de-CH'], 'de'],
  [['en-US', 'en', 'de'], 'en'],
])('load(%j) gives %s', async (wanted, locale) => {
  expect((await locales.load(wanted)).locale).toBe(locale);
});

const accepted = { source: 'Save', target: 'Speichern', state: 'accepted' };
const draft = { source: 'Open', target: 'Entwurf', state: 'review' };

test('a page never gets a draft, in either form of a locale file', async () => {
  const full = defineLocales('en', { de: async () => ({ default: { a: accepted, b: draft } }) });
  expect(await full.load('de')).toEqual({
    locale: 'de',
    sourceLocale: 'en',
    messages: { a: 'Speichern' },
  });
  // As the Vite plugin writes it, which already left the drafts out.
  const compact = defineLocales('en', { de: async () => ({ default: { a: 'Speichern' } }) });
  expect((await compact.load('de')).messages).toEqual({ a: 'Speichern' });
});

test('a language is downloaded once, and the source language never', async () => {
  const de = vi.fn(async () => ({ default: { a: 'Speichern' } }));
  const app = defineLocales('en', { de });
  const [first, second] = await Promise.all([app.load('de'), app.load('de-AT')]);
  expect(first).toBe(second);
  expect(de).toHaveBeenCalledTimes(1);
  expect((await app.load('en')).messages).toEqual({});
  expect(de).toHaveBeenCalledTimes(1);
});

test('a failed download is tried again', async () => {
  const de = vi.fn(async () => ({ default: { a: 'Speichern' } }));
  de.mockRejectedValueOnce(new Error('offline'));
  const app = defineLocales('en', { de });
  await expect(app.load('de')).rejects.toThrow('offline');
  expect((await app.load('de')).messages).toEqual({ a: 'Speichern' });
});

test.each([
  ['a list', [], 'de.json: not an object'],
  ['nothing', null, 'de.json: not an object'],
  ['text', 'x', 'de.json: not an object'],
  ['an entry without a source', { a: { target: 'x', state: 'review' } }, '"a" needs a source and'],
  ['an entry without a target', { a: { source: 'x', state: 'review' } }, '"a" needs a source and'],
  ['an unknown state', { a: { ...draft, state: 'done' } }, '"a" needs the state'],
])('a locale file that is %s is refused with its name', (_, value, message) => {
  expect(() => readLocaleFile(value, 'de.json')).toThrow(
    expect.objectContaining({ code: 'invalid-message', message: expect.stringContaining(message) }),
  );
});

test('fields that a team adds to an entry stay', () => {
  const entry = { ...draft, note: 'ask Ada' };
  expect(readLocaleFile({ a: entry }, 'de.json')).toEqual({ a: entry });
});
