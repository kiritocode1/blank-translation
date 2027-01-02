import { describe, expect, test } from 'vitest';
import { checkTranslation, type IssueCode } from '../src/index.ts';

// One line for each rule, with everything that the checker says. Another rule often rejects the same text, so a test
// of only the verdict would not notice when a rule is gone.

type Row = readonly [source: string, target: string, locale: string, says: readonly string[]];
const RULES: readonly Row[] = [
  ['Read <x0>this</x0>', 'Lies <x0>das</x0> <x1>hier</x1>', 'de', ['reject', 'tag-unknown: x1']],
  ['One<x0/>two', 'Eins<x0>zwei</x0>', 'de', ['reject', 'tag-filled: x0', 'tag-repeated: x0']],
  ['One<x0/>two', 'Eins<x0/><x0/>zwei', 'de', ['reject', 'tag-repeated: x0']],
  [
    'Read <x0>the guide</x0> now',
    'Lies <x0>die</x0> jetzt <x0>Anleitung</x0>',
    'de',
    ['review', 'tag-split: x0'],
  ],
  [
    '<x0>Read <x1>this</x1></x0> now',
    '<x0>Lies</x0> <x1>das</x1> jetzt',
    'de',
    ['review', 'tag-moved: x1'],
  ],
  ['Hi {name}', 'Hallo {name}, {name}', 'de', ['review', 'variable-repeated: name']],
  ['Hi {name}', 'Hallo {name} von {team}', 'de', ['reject', 'variable-unknown: team']],
  [
    '{home} vs {away}',
    '{home} : {away}',
    'de',
    ['review', 'no-words: the translation has no words'],
  ],
  ['Save the file', '!!!', 'de', ['reject', 'no-words: the translation has no words']],
  [
    '{n, plural, one {# file} other {# files}}',
    '{n, select, one {# Datei} other {# Dateien}}',
    'de',
    ['reject', 'choice-kind: n', 'variable-lost: n when n=one', 'variable-lost: n when n=other'],
  ],
  [
    'You are {role, select, admin {boss} other {member}}',
    'Du bist {role, select, admin {Chef} user {Nutzer} other {Mitglied}}',
    'de',
    ['reject', 'case-unknown: role: user'],
  ],
  [
    'You are {role, select, admin {boss} owner {owner} other {member}}',
    'Du bist {role, select, admin {Chef} other {Mitglied}}',
    'de',
    ['reject', 'case-missing: role: owner'],
  ],
  [
    '{n, plural, one {# file} other {# files}}',
    '{n, plural, one {# Datei} few {# Dateien} other {# Dateien}}',
    'de',
    ['reject', 'case-unknown: n: few'],
  ],
  [
    '{n, plural, one {# file} other {# files}}',
    '{n, plural, one {# plik} few {# pliki} other {# pliku}}',
    'pl',
    ['reject', 'case-missing: n: many'],
  ],
  ['{n, plural, one {# file} other {# files}}', '{n}個のファイル', 'ja', ['accept']],
  [
    '{n, plural, one {# file} other {# files}}',
    'Viele Dateien',
    'de',
    ['reject', 'choice-lost: n', 'variable-lost: n'],
  ],
  [
    '{n, plural, one {One file} other {# files}}',
    '{n, plural, one {Eine Datei} other {Dateien}}',
    'de',
    ['reject', 'variable-lost: n when n=other'],
  ],
  [
    '{n, selectordinal, one {#st} other {#th}} place',
    '{n, selectordinal, other {#.}} Platz',
    'de',
    ['accept'],
  ],
  [
    '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} place',
    '{n, plural, one {#.} other {#.}} Platz',
    'de',
    ['reject', 'choice-kind: n'],
  ],
  [
    'Due 03/04/2026',
    'Fällig am 03/04/2026',
    'de',
    ['review', 'date-order: 03/04/2026 is month/day/year, but de reads day/month/year'],
  ],
  ['Due 03/04/2026', 'Fällig am 04.03.2026', 'de', ['accept']],
  ['Due 03/03/2026', 'Fällig am 03/03/2026', 'de', ['accept']],
  ['Due 03/04/2026', 'Fällig am 05.06.2026', 'de', ['accept']],
  ['Due 2026-04-03', 'Fällig am 2026-04-03', 'de', ['accept']],
  [
    'See https://a.example/x now',
    'Siehe https://b.example/x jetzt',
    'de',
    ['review', 'new-url: https://b.example/x', 'value-lost: https://a.example/x'],
  ],
  ['See https://a.example/x.', 'Siehe https://a.example/x!', 'de', ['accept']],
  ['See this page', 'Siehe https://b.example', 'de', ['review', 'new-url: https://b.example']],
  ['Rate 1.5%', 'Satz 1,5 %', 'de', ['accept']],
  ['Rate 1.5%', 'Satz -1,5 %', 'de', ['reject', 'value-lost: 1.5']],
  ['Total -1500', 'Summe 1500', 'de', ['reject', 'value-lost: -1500']],
  ['Total 1,234', 'Summe 1.234', 'de', ['accept']],
  ['Total 1,234,567', 'الإجمالي ١٬٢٣٤٬٥٦٧', 'ar', ['accept']],
  ['Lakh 10,00,000', 'Lakh 1.000.000', 'de', ['accept']],
  [
    'IBAN DE89 3704 0044 0532 0130 00',
    'IBAN DE89 3704 0044 0532 0130 01',
    'de',
    ['reject', 'value-lost: 89370400440532013000'],
  ],
  [
    'IBAN DE89 3704 0044 0532 0130 00',
    'IBAN DE89370400440532013000',
    'de',
    ['review', 'name-lost: DE89'],
  ],
  ['Code A-123 456 items', '456 Teile, Code A-123', 'de', ['accept']],
  ['Since 2025-2026', 'Seit 2025 bis 2026', 'de', ['accept']],
  ['Saved', '\u2067محفوظ\u2069', 'ar', ['accept']],
  [
    'Saved',
    '\u2067محفوظ',
    'ar',
    ['reject', 'unbalanced-direction: a text direction mark is not closed'],
  ],
  [
    'Saved',
    'محفوظ\u2069',
    'ar',
    ['reject', 'unbalanced-direction: a text direction mark is not closed'],
  ],
  [
    'Saved',
    '\u202bمحفوظ',
    'ar',
    ['reject', 'unbalanced-direction: a text direction mark is not closed'],
  ],
  ['Saved', '\u202bمحفوظ\u202c', 'ar', ['accept']],
  [
    'Saved',
    'محفوظ\u202c\u202b',
    'ar',
    ['reject', 'unbalanced-direction: a text direction mark is not closed'],
  ],
  [
    'Saved',
    'Gespeichert\u0007',
    'de',
    ['reject', 'control-character: control or replacement character'],
  ],
  [
    'Saved it',
    'Das ist jetzt alles ganz wunderbar gespeichert worden und zwar sicher',
    'de',
    ['reject', 'too-long: 69 characters from 8'],
  ],
  [
    'A short text here',
    'Ein kurzer Text der hier doch etwas laenger wird als noetig und mehr',
    'de',
    ['review', 'too-long: 68 characters from 17'],
  ],
  [
    '{n, plural, one {One file} other {# files}}',
    '{n, plural, =1 {Eine Datei} one {# Datei} other {# Dateien}}',
    'de',
    ['accept'],
  ],
  [
    '{n, plural, one {<x0>One</x0> file} other {# files}}',
    '{n, plural, =1 {Eine Datei} one {<x0>#</x0> Datei} other {# Dateien}}',
    'de',
    ['reject', 'tag-lost: x0 when n==1'],
  ],
];

test.each(RULES)('%j as %j in %s', (source, target, locale, says) => {
  const { verdict, issues } = checkTranslation({ source, target, locale, sourceLocale: 'en' });
  expect([verdict, ...issues.map(({ code, detail }) => `${code}: ${detail}`)]).toEqual(says);
});

describe('the length of a translation', () => {
  const lengthIssue = (source: number, target: number) => {
    const text = (length: number) =>
      'abcde fghij '
        .repeat(1000)
        .slice(0, length - 1)
        .concat('x');
    const { issues } = checkTranslation({
      source: text(source),
      target: text(target),
      locale: 'de',
    });
    return issues.find(({ code }): boolean => code === ('too-long' satisfies IssueCode))?.severity;
  };
  test.each([
    [10, 60, undefined],
    [10, 61, 'reject'],
    [25, 75, undefined],
    [25, 76, 'review'],
    [25, 125, 'review'],
    [25, 126, 'reject'],
    // Above 2,000 characters, this is decided before the other checks.
    [400, 2000, 'review'],
    [399, 2001, 'reject'],
    [700, 2001, undefined],
    [500, 2001, 'review'],
  ])('%i characters as %i: %s', (source, target, severity) => {
    expect(lengthIssue(source, target)).toBe(severity);
  });
});
