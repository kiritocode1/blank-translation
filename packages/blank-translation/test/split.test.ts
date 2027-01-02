import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { checkTranslation } from '../src/check/check.ts';
import { formatText } from '../src/format.ts';
import { parseMessage } from '../src/message.ts';
import { type Split, splitMessage } from '../src/split.ts';

const files = '{n, plural, one {# file} other {# files}}';

function sentences(split: Split) {
  if (split.kind !== 'sentences') throw new Error(`unsupported: ${split.reason}`);
  return split;
}

describe('splitMessage', () => {
  test('plain text is one sentence', () => {
    const split = sentences(splitMessage('Search messages', { from: 'en', to: 'de' }));
    expect(split.sentences).toEqual(['Search messages']);
    expect(split.join(['Nachrichten durchsuchen'])).toBe('Nachrichten durchsuchen');
  });

  test('a variable travels as a number', () => {
    const split = sentences(splitMessage('Good morning, {name}', { from: 'en', to: 'ja' }));
    expect(split.sentences).toEqual(['Good morning, 307']);
    expect(split.join(['おはようございます、307さん'])).toBe('おはようございます、{name}さん');
  });

  test('Polish gets a sentence for each of its plural forms', () => {
    const split = sentences(splitMessage(files, { from: 'en', to: 'pl' }));
    expect(split.sentences).toEqual(['1 file', '2 files', '5 files', '1.5 files']);
    const target = split.join(['1 plik', '2 pliki', '5 plików', '1,5 pliku']);
    expect(target).toBe('{n, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}}');
    expect(checkTranslation({ source: files, target, locale: 'pl' }).verdict).toBe('accept');
  });

  test('Japanese has one plural form', () => {
    const split = sentences(splitMessage(files, { from: 'en', to: 'ja' }));
    expect(split.sentences).toEqual(['2 files']);
    const target = split.join(['ファイル2件']);
    expect(target).toBe('{n, plural, other {ファイル#件}}');
    expect(checkTranslation({ source: files, target, locale: 'ja' }).verdict).toBe('accept');
  });

  test('an exact case stays, and Russian "one" avoids its number', () => {
    const source = '{n, plural, =1 {A single file} one {# file} other {# files}}';
    const split = sentences(splitMessage(source, { from: 'en', to: 'ru' }));
    expect(split.sentences).toEqual([
      'A single file',
      '21 files',
      '2 files',
      '5 files',
      '1.5 files',
    ]);
  });

  test('a select gets a sentence for each case', () => {
    const source = '{role, select, admin {You can delete messages.} other {Ask an admin.}}';
    const split = sentences(splitMessage(source, { from: 'en', to: 'de' }));
    expect(split.sentences).toEqual(['You can delete messages.', 'Ask an admin.']);
    expect(split.join(['Du kannst Nachrichten löschen.', 'Frag einen Admin.'])).toBe(
      '{role, select, admin {Du kannst Nachrichten löschen.} other {Frag einen Admin.}}',
    );
  });

  test('text around a plural is in every sentence', () => {
    const source = 'You have {n, plural, one {# message} other {# messages}} from {name}';
    const split = sentences(splitMessage(source, { from: 'en', to: 'de' }));
    expect(split.sentences).toEqual([
      'You have 1 message from 307',
      'You have 2 messages from 307',
    ]);
    const target = split.join(['Du hast 1 Nachricht von 307', 'Du hast 2 Nachrichten von 307']);
    expect(target).toBe(
      '{n, plural, one {Du hast # Nachricht von {name}} other {Du hast # Nachrichten von {name}}}',
    );
    expect(checkTranslation({ source, target, locale: 'de' }).verdict).toBe('accept');
  });

  test('two plurals get different numbers, and the outer number keeps its formatting', () => {
    const source =
      '{a, plural, one {# file} other {# files}} in {b, plural, one {# folder} other {# folders}}';
    const split = sentences(splitMessage(source, { from: 'en', to: 'ja' }));
    expect(split.sentences).toEqual(['2 files in 3 folders']);
    const target = split.join(['3フォルダ内の2ファイル']);
    expect(target).toBe(
      '{a, plural, other {{b, plural, other {#フォルダ内の{a, plural, other {#}}ファイル}}}}',
    );
    expect(checkTranslation({ source, target, locale: 'ja' }).verdict).toBe('accept');
    // # formats the number for the language. A plain {a} would show 1000.
    const shown = formatText({ nodes: parseMessage(target), locale: 'en-US' }, { a: 1000, b: 3 });
    expect(shown).toBe('3フォルダ内の1,000ファイル');
  });

  test('two plurals that both need 1 are left to another model', () => {
    // German "one" is only 1, so in "1 file in 1 folder" the two numbers cannot be told apart.
    const source =
      '{a, plural, one {# file} other {# files}} in {b, plural, one {# folder} other {# folders}}';
    expect(splitMessage(source, { from: 'en', to: 'de' })).toEqual({
      kind: 'unsupported',
      reason: 'numbers',
    });
  });

  test('numbers in the source text are not used as stand-ins', () => {
    const split = sentences(splitMessage('Error 307 for {name}', { from: 'en', to: 'de' }));
    expect(split.sentences).toEqual(['Error 307 for 418']);
    expect(split.join(['Fehler 307 für 418'])).toBe('Fehler 307 für {name}');
  });

  test('digits in the source written the Arabic way are not used as stand-ins', () => {
    const split = sentences(splitMessage('Error ٣٠٧ for {name}', { from: 'en', to: 'ar-EG' }));
    expect(split.sentences).toEqual(['Error ٣٠٧ for 418']);
    expect(split.join(['خطأ ٣٠٧ لـ ٤١٨'])).toBe('خطأ ٣٠٧ لـ {name}');
  });

  test('digits written the Arabic way come back', () => {
    const split = sentences(splitMessage('{name} joined', { from: 'en', to: 'ar-EG' }));
    expect(split.join(['انضم ٣٠٧'])).toBe('انضم {name}');
  });

  test('a lost number stays lost, so the checker rejects the answer', () => {
    const split = sentences(splitMessage('Hi {name}', { from: 'en', to: 'de' }));
    const target = split.join(['Hallo']);
    expect(checkTranslation({ source: 'Hi {name}', target, locale: 'de' }).verdict).toBe('reject');
  });

  test('special characters in an answer are quoted', () => {
    const split = sentences(splitMessage(files, { from: 'en', to: 'de' }));
    const target = split.join(['1 Datei {neu}', '2 Dateien #neu']);
    expect(target).toBe("{n, plural, one {# Datei '{'neu'}'} other {# Dateien '#'neu}}");
  });

  test('spaces at the ends are kept', () => {
    const source = '{n, plural, one {# file } other {# files }}';
    const split = sentences(splitMessage(source, { from: 'en', to: 'de' }));
    expect(split.join(['1 Datei', '2 Dateien'])).toBe(
      '{n, plural, one {# Datei } other {# Dateien }}',
    );
  });

  test.each([
    ['around the whole text', '<x0>Upgrade now</x0>', '<x0>Jetzt upgraden</x0>'],
    ['an icon at the start', '<x0/> Settings', '<x0/> Einstellungen'],
    ['an icon at the end', 'Next <x0/>', 'Weiter <x0/>'],
  ])('keeps an element %s', (_, source, expected) => {
    const split = sentences(splitMessage(source, { from: 'en', to: 'de' }));
    const answer = expected.replace(/<\/?x0\/?>/g, '').trim();
    expect(split.join([answer])).toBe(expected);
  });

  test('an element around a variable travels with its number', () => {
    const split = sentences(
      splitMessage('Good morning, <x0>{name}</x0>', { from: 'en', to: 'pl' }),
    );
    expect(split.sentences).toEqual(['Good morning, 307']);
    expect(split.join(['Dzień dobry, 307'])).toBe('Dzień dobry, <x0>{name}</x0>');
  });

  test('an element around # travels with the sample number', () => {
    const source = '{n, plural, one {<x0>#</x0> file} other {<x0>#</x0> files}}';
    const split = sentences(splitMessage(source, { from: 'en', to: 'de' }));
    const target = split.join(['1 Datei', '2 Dateien']);
    expect(target).toBe('{n, plural, one {<x0>#</x0> Datei} other {<x0>#</x0> Dateien}}');
    expect(checkTranslation({ source, target, locale: 'de' }).verdict).toBe('accept');
  });

  test.each(['Hi {name}, <x0>{name}</x0>', 'Hi <x0>{a}</x0> and <x1>{a}</x1>'])(
    'an element that could go on two numbers is left to another model: %s',
    (source) => {
      expect(splitMessage(source, { from: 'en', to: 'de' })).toEqual({
        kind: 'unsupported',
        reason: 'tags',
      });
    },
  );

  test('an element inside the text is left to a model that can place it', () => {
    const source = 'Read <x0>the guide</x0> first';
    expect(splitMessage(source, { from: 'en', to: 'de' })).toEqual({
      kind: 'unsupported',
      reason: 'tags',
    });
  });

  test('too many combinations are left to another model', () => {
    const source = Array.from({ length: 3 }, (_, i) => `{v${i}, plural, one {a} other {b}}`).join(
      ' ',
    );
    expect(splitMessage(source, { from: 'en', to: 'ar' })).toEqual({
      kind: 'unsupported',
      reason: 'cases',
    });
  });
});

// Random messages built from words, variables, plurals and selects.
const word = fc.constantFrom('file', 'open', 'the', 'new', 'team', 'Ada', 'it’s', ':', '!');
const text = fc.array(word, { minLength: 1, maxLength: 3 }).map((w) => w.join(' '));
const plain = fc.oneof(
  text,
  fc.constantFrom('{name}', '{place}', '<x1>{who}</x1>').map((v) => ` ${v} `),
);
const caseText = fc.array(fc.oneof(plain, fc.constant('#')), { minLength: 1, maxLength: 3 });
const choice = fc.oneof(
  fc
    .tuple(caseText, caseText)
    .map(([one, other]) => `{n, plural, one {${one.join(' ')}} other {${other.join(' ')}}}`),
  fc.tuple(text, text).map(([admin, other]) => `{role, select, admin {${admin}} other {${other}}}`),
);
const message = fc
  .array(fc.oneof(plain, choice), { minLength: 1, maxLength: 3 })
  .map((parts) => parts.join(' '));

test('with answers that keep the numbers, every target passes the structural checks', async () => {
  const meaning = /unchanged|untranslated|wrong-script|commentary|repetition|context/;
  await fc.assert(
    fc.property(message, fc.constantFrom('de', 'pl', 'ar', 'ja', 'ru', 'fr'), (source, to) => {
      const structural = (target: string) =>
        checkTranslation({ source, target, locale: to }).issues.filter(
          (i) => i.severity === 'reject' && !meaning.test(i.code),
        );
      // "{n, plural, one {#} other {file}}" fails even as its own German translation.
      if (structural(source).length) return;
      const split = splitMessage(source, { from: 'en', to });
      if (split.kind !== 'sentences') return;
      expect(structural(split.join(split.sentences))).toEqual([]);
    }),
  );
});
