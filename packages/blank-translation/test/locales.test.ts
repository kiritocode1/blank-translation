import { expect, test } from 'vitest';
import { defineLocales } from '../src/locales.ts';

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
