import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { BlankTranslationError, checkTranslation, parseMessage } from '../src/index.ts';
import { printMessage } from '../src/message.ts';
import type { ReadyModel } from '../src/model.ts';
import { splitMessage } from '../src/split.ts';
import { transform } from '../src/transform/transform.ts';
import { findUnwrapped } from '../src/transform/unwrapped.ts';
import { translateMessages } from '../src/translate.ts';

// What comes from a model, a file or a person can be anything. It gives a result or our own error, and never
// another one. Pieces of the real syntax in a random order come much further into a parser than random letters.

const pieces = (list: readonly string[], maxLength: number) =>
  fc.array(fc.constantFrom(...list), { maxLength }).map((all) => all.join(''));
const MESSAGE = [
  ...[
    '{',
    '}',
    "'",
    '#',
    '<x0>',
    '</x0>',
    '<x1/>',
    '</x1>',
    '{n, plural, ',
    'one {',
    'other {',
    '=1 {',
  ],
  ...[
    '{r, select, ',
    'a {',
    ',',
    ' ',
    '{name}',
    'Hello',
    '日本',
    '\n',
    '<',
    '/',
    '99999999999999999999',
  ],
  ...['\u0000', '\ud800', 'offset:1 ', 'selectordinal', '{constructor}', '{__proto__}'],
  '{toString, select, __proto__ {x} other {y}}',
];
const CODE = [
  ...[
    '<T>',
    '</T>',
    '{',
    '}',
    't(',
    "'x'",
    ')',
    '`',
    '$' + '{',
    '<b>',
    '</b>',
    'useT()',
    'const t = ',
    ';',
  ],
  ...[
    'x',
    ' ',
    'async ',
    '() => ',
    '?.',
    '? ',
    ': ',
    '[',
    ']',
    '...',
    '<></>',
    'return ',
    'await getT()',
  ],
  ...[
    '<Plural value={n} other="#"/>',
    '<Select value={r} other={<T>a</T>}/>',
    '<T context="a">',
    '<T {...p}>',
  ],
  ...[
    'function f({t}: {t: Translate}) {',
    'class A { m() {',
    'switch (x) { case 1: ',
    'for (const t of a) ',
  ],
];

/** Runs it, and lets only our own error pass. */
function survives<Result>(run: () => Result): Result | undefined {
  try {
    return run();
  } catch (error) {
    if (!(error instanceof BlankTranslationError)) throw error;
    return undefined;
  }
}

test('any message gives its parts or our error, and prints as what it was', async () => {
  await fc.assert(
    fc.property(pieces(MESSAGE, 14), (message) => {
      const nodes = survives(() => parseMessage(message));
      if (!nodes) return;
      expect(parseMessage(printMessage(nodes))).toEqual(nodes);
      for (const to of ['de', 'ja', 'ar']) {
        const split = splitMessage(message, { from: 'en', to });
        if (split.kind === 'sentences') parseMessage(split.join(split.sentences));
      }
    }),
    { numRuns: 10_000 },
  );
});

test('any answer of a model is judged', async () => {
  const source = 'Hi {name}, {n, plural, one {# <x0>file</x0>} other {# <x0>files</x0>}}';
  await fc.assert(
    fc.property(pieces(MESSAGE, 14), (target) => {
      const { verdict } = checkTranslation({ source, target, locale: 'de', sourceLocale: 'en' });
      expect(verdict).toMatch(/^(accept|review|reject)$/);
    }),
    { numRuns: 10_000 },
  );
});

test('any code is transformed or refused with our error', async () => {
  const imports = `import { T, Plural, Select, useT, getT, type Translate } from 'blank-translation/server';\n`;
  await fc.assert(
    fc.property(pieces(CODE, 12), (code) => {
      survives(() => transform(imports + code, 'a.tsx'));
      survives(() => findUnwrapped(imports + code, 'a.tsx'));
    }),
    { numRuns: 5_000 },
  );
});

/** What one call of a model does with one text. */
const reply = fc.constantFrom('good', 'broken', 'nothing', 'number', 'another text');
const call = fc.oneof(
  { arbitrary: fc.array(reply, { minLength: 3, maxLength: 3 }), weight: 6 },
  { arbitrary: fc.constant('throw' as const), weight: 1 },
);

test('whatever the models do, each text ends once, and only good ones are saved', async () => {
  const sources = ['Hello {name}, welcome', 'Delete {count} files now', 'Ask {owner} for it'];
  const messages = sources.map((source, i) => ({ id: `id${i}`, source }));
  const german = [
    'Hallo {name}, willkommen',
    'Lösche jetzt {count} Dateien',
    'Frag {owner} danach',
  ];
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.array(call, { maxLength: 4 }), { minLength: 1, maxLength: 3 }),
      fc.boolean(),
      async (scripts, laterModel) => {
        let calls = 0;
        const models = scripts.map((script): ReadyModel => {
          let turn = 0;
          return {
            reads: 'messages',
            runsOn: 'service',
            ask: async ({ messages: asked }) => {
              calls++;
              const answers = script[turn++] ?? ['good', 'good', 'good'];
              if (answers === 'throw') throw new Error('busy');
              const given: Record<string, unknown> = {};
              for (const { id } of asked) {
                const i = Number(id.slice(2));
                const kind = answers[i];
                if (kind === 'good') given[id] = german[i];
                if (kind === 'broken') given[id] = 'Ohne Variable';
                if (kind === 'number') given[id] = 3;
                if (kind === 'another text') given[id] = german[(i + 1) % 3];
              }
              return given as Record<string, string>;
            },
          };
        });
        const saved: string[] = [];
        const results = await translateMessages({
          models,
          laterModel,
          from: 'en',
          to: 'de',
          messages,
          onBatch: (batch) => void saved.push(...batch.map(({ id }) => id)),
        });
        expect(results.map(({ id }) => id)).toEqual(messages.map(({ id }) => id));
        expect(saved.sort()).toEqual(messages.map(({ id }) => id));
        for (const [i, result] of results.entries())
          if (result.status !== 'failed') expect(result.target).toBe(german[i]);
        // Three tries for each model at most.
        expect(calls).toBeLessThanOrEqual(models.length * 3);
      },
    ),
    { numRuns: 1_000 },
  );
});
