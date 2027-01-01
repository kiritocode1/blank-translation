import { describe, expect, test } from 'vitest';
import { labseMeaning } from '../src/local.ts';
import { plainText } from '../src/meaning.ts';

describe('plainText gives the meaning check the words a reader sees', () => {
  test.each([
    ['Save {count} files', 'Save {count} files'],
    ['Read the <x0>terms</x0> first.', 'Read the terms first.'],
    ['Line one\n  line two', 'Line one line two'],
    ['{n, plural, one {# file} other {# files}}', undefined],
    ['Broken {', undefined],
  ])('%j', (message, expected) => {
    expect(plainText(message)).toBe(expected);
  });
});

test('skips short labels and choices without loading the model', async () => {
  const check = labseMeaning({ cacheDir: '/nonexistent', onNotice: () => {} });
  expect(
    await check([
      { source: 'Save', target: 'Speichern', to: 'de' },
      { source: '{n, plural, one {# file} other {# files}}', target: 'x', to: 'de' },
    ]),
  ).toEqual([undefined, undefined]);
});
