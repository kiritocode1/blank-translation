import { describe, expect, test } from 'vitest';
import { checkTranslation, parseMessage } from '../src/index.ts';
import { splitMessage } from '../src/split.ts';
import { transform } from '../src/transform/transform.ts';
import { findUnwrapped } from '../src/transform/unwrapped.ts';

// These look for work that grows with the square of the input, which is what makes a command stand still. The
// limits are about ten times what the work takes, so a slow machine passes, and work that is not linear does not.

const within = (limit: number, work: () => unknown) => {
  const start = performance.now();
  const result = work();
  expect(performance.now() - start).toBeLessThan(limit);
  return result;
};

/** What a model or a hostile text can repeat. Each one once made some pattern slow, or is close to one that did. */
const UNITS = ['a', 'A1', 'a-', 'a.b.', '1', '1 ', '1,', '03/04/', '.', '-', ' ', '\n', '"', "'"];
const WIDE = [
  '日',
  'ا',
  'é',
  '١٬',
  '\u00a0',
  '🙂',
  'a@',
  'a@b.',
  'www.',
  'http://a.b/',
  'the ',
  'Aa',
];

describe('an answer that a model repeated until its limit', () => {
  test.each([...UNITS, ...WIDE])('%j is rejected at once', (unit) => {
    const target = unit.repeat(100_000 / unit.length);
    const result = within(1500, () =>
      checkTranslation({
        source: 'Your file was saved.',
        target,
        locale: 'de',
        sourceLocale: 'en',
        context: 'used in src/settings/page.tsx',
      }),
    );
    expect(result).toMatchObject({ verdict: 'reject' });
  });
});

describe('a long text of the app', () => {
  // Nothing stops this early: the translation is as long as its source.
  test.each([...UNITS, ...WIDE])('%j is checked in linear time', (unit) => {
    const source = unit.repeat(16_000 / unit.length);
    within(1500, () => {
      checkTranslation({ source: `Hi ${source}`, target: `Ha ${source}`, locale: 'de' });
    });
  });

  test('a legal text of 50,000 characters', () => {
    const source = 'You may withdraw from the contract, no. 48213, within 14 days. '.repeat(800);
    const target = 'Sie können den Vertrag Nr. 48213 in 14 Tagen widerrufen, bitte. '.repeat(800);
    within(2500, () => checkTranslation({ source, target, locale: 'de', sourceLocale: 'en' }));
    within(1500, () => splitMessage(source, { from: 'en', to: 'de' }));
  });
});

describe('a large file', () => {
  const rows = Array.from(
    { length: 3000 },
    (_, i) => `<li><T>Row {n} of <b>{name}</b>, number ${i}</T></li>`,
  );
  const code = `import { T } from 'blank-translation/react';\nexport const A = ({ n, name }) => <ul>\n${rows.join('\n')}\n</ul>;`;

  test('with 3,000 texts is transformed in linear time', () => {
    const result = within(4000, () => transform(code, 'a.tsx'));
    expect(result).toHaveProperty('messages.length', 3000);
  });

  test('is searched for unwrapped text in linear time', () => {
    const plain = code.replace(/<\/?T>/g, '');
    expect(within(4000, () => findUnwrapped(plain, 'a.tsx'))).toHaveLength(3000);
  });

  test('a message with 20,000 parts is read in linear time', () => {
    expect(within(1500, () => parseMessage('{a} <x0/>'.repeat(10_000)))).toHaveLength(30_000);
  });
});
