import { expect, test } from 'vitest';
import { blankTranslation, type Model } from '../src/index.ts';

const setup = (model: unknown) => () =>
  blankTranslation({ sourceLocale: 'en', locales: ['en', 'de'], model: model as Model });
const translate = async () => ({});

test('a setup with something that is not a model says what is missing', () => {
  expect(setup('haiku')).toThrow('model must be a function, a model such as localModel()');
  expect(setup(undefined)).toThrow('model must be a function');
  expect(setup([])).toThrow('model is an empty list');
  expect(setup({ translate, runsOn: 'service' })).toThrow("needs reads: 'messages'");
  expect(setup([translate, { translate, reads: 'messages' }])).toThrow("needs runsOn: 'service'");
  expect(setup({ translate, reads: 'messages', runsOn: 'computer' })).not.toThrow();
  // The shape before 0.7.
  expect(setup(Object.assign(async () => ({}), { local: true }))).toThrow('no longer has');
});

test('a model that reads messages on this computer gets the whole message', async () => {
  const seen: string[] = [];
  const bt = blankTranslation({
    sourceLocale: 'en',
    locales: ['en', 'de'],
    model: {
      reads: 'messages',
      runsOn: 'computer',
      translate: async ({ messages }) => {
        seen.push(...messages.map((m) => m.source));
        return { a: 'Lies zuerst <x0>die Anleitung</x0>' };
      },
    },
  });
  const messages = [{ id: 'a', source: 'Read <x0>the guide</x0> first' }];
  expect(await bt.translateMessages({ to: 'de', messages })).toMatchObject([
    { status: 'accepted' },
  ]);
  expect(seen).toEqual(['Read <x0>the guide</x0> first']);
});
