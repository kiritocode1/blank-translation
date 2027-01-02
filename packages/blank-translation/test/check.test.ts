import { describe, expect, expectTypeOf, test } from 'vitest';
import { checkTranslation, type Verdict } from '../src/index.ts';
import { toAscii } from '../src/split.ts';

const files = '{n, plural, one {# file} other {# files}}';

describe('checkTranslation', () => {
  test.each<[string, string, string, string, Verdict]>([
    [
      'literal <, quoted',
      "Use fewer than '<' 5 items",
      "Użyj mniej niż '<' 5 elementów",
      'pl',
      'accept',
    ],
    ['literal <, bare', 'Use fewer than < 5 items', 'Użyj mniej niż < 5 elementów', 'pl', 'accept'],
    ['literal braces', "Type '{{'name'}}' here", "Wpisz '{{'name'}}' tutaj", 'pl', 'accept'],
    ['self-closing kept', 'Line<x0/>break', 'Podział<x0/>wiersza', 'pl', 'accept'],
    ['self-closing lost', 'Line<x0/>break', 'Podział wiersza', 'pl', 'reject'],
    ['empty pair is self-closing', 'Line<x0></x0>break', 'Podział<x0/>wiersza', 'pl', 'accept'],
    [
      'two similar tags',
      '<x0>Save</x0> or <x1>quit</x1>',
      '<x0>Zapisz</x0> lub <x1>wyjdź</x1>',
      'pl',
      'accept',
    ],
    [
      'tags reordered',
      'Read <x0>the guide</x0> before you <x1>publish</x1>',
      '<x1>公開する</x1>前に<x0>ガイド</x0>をお読みください',
      'ja',
      'accept',
    ],
    [
      'German split verb',
      '<x0>Turn off</x0> {name}',
      '<x0>Schalten</x0> Sie {name} <x0>aus</x0>',
      'de',
      'review',
    ],
    ['Arabic direction marks', '{n} min', '\u202B{n} دقيقة\u202C', 'ar', 'accept'],
    ['unclosed direction mark', '{n} min', '\u202B{n} دقيقة', 'ar', 'reject'],
    [
      'Polish needs few and many',
      files,
      '{n, plural, one {# plik} other {# pliku}}',
      'pl',
      'reject',
    ],
    [
      'Polish complete',
      files,
      '{n, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}}',
      'pl',
      'accept',
    ],
    ['Japanese drops the plural', files, '{n}個のファイル', 'ja', 'accept'],
    ['German drops the plural', files, '{n} Dateien', 'de', 'reject'],
    [
      'number lost in one case',
      files,
      '{n, plural, one {# plik} few {pliki} many {# plików} other {# pliku}}',
      'pl',
      'reject',
    ],
    [
      'number left out for one',
      files,
      '{n, plural, one {eine Datei} other {# Dateien}}',
      'de',
      'accept',
    ],
    [
      'Arabic form for exactly two',
      files,
      '{n, plural, zero {لا ملفات} one {ملف واحد} two {ملفان} few {# ملفات} many {# ملفًا} other {# ملف}}',
      'ar',
      'accept',
    ],
    [
      'Russian "one" is also 21',
      files,
      '{n, plural, one {файл} few {# файла} many {# файлов} other {# файла}}',
      'ru',
      'reject',
    ],
    [
      'Russian "one" from a source without #',
      '{n, plural, one {One file} other {# files}}',
      '{n, plural, one {Один файл} few {# файла} many {# файлов} other {# файла}}',
      'ru',
      'reject',
    ],
    [
      'German "one" from a source without #',
      '{n, plural, one {One file} other {# files}}',
      '{n, plural, one {Eine Datei} other {# Dateien}}',
      'de',
      'accept',
    ],
    ['empty plural case', files, '{n, plural, one {} other {# Dateien}}', 'de', 'reject'],
    [
      'empty select case',
      '{r, select, admin {Yes} other {No}}',
      '{r, select, admin {} other {Nein}}',
      'de',
      'reject',
    ],
    [
      'French "one" is also 0',
      files,
      '{n, plural, one {un fichier} many {# de fichiers} other {# fichiers}}',
      'fr',
      'reject',
    ],
    [
      'select key translated',
      '{g, select, male {He} other {They}} left',
      '{g, select, männlich {Er} other {Sie}} ging',
      'de',
      'reject',
    ],
    ['name translated', 'Hi {name}', 'Hallo {Name}', 'de', 'reject'],
    ['apostrophes', "Don't stop", "N'arrêtez pas l'appareil", 'fr', 'accept'],
    [
      'model adds a comment',
      'Save',
      'Speichern (Here is the translation you asked for, using the formal tone common in software)',
      'de',
      'reject',
    ],
    [
      'prototype key',
      '{g, select, constructor {A b} other {C d}}',
      '{g, select, constructor {E f} other {G h}}',
      'de',
      'accept',
    ],
    ['link emptied', '<x0>Upgrade</x0> now', '<x0></x0>Jetzt upgraden', 'de', 'reject'],
    [
      'plural with only "other"',
      '{n, plural, other {Close # tabs}}',
      '{n} Tabs schließen',
      'de',
      'accept',
    ],
    [
      'a model that did not stop',
      'Team inbox',
      'Team-Inbox Team Team Inbox Team Team Inbox Team Inbox Ekipi Ekipi',
      'de',
      'reject',
    ],
    ['only variables left', '{home} vs {away}', '{home} : {away}', 'de', 'review'],
    ['empty answer', 'Save', '', 'de', 'reject'],
  ])('%s', (_, source, target, locale, expected) => {
    expect(checkTranslation({ source, target, locale }).verdict).toBe(expected);
  });

  test('says what is wrong and where', () => {
    const target = '{n, plural, one {# plik} few {pliki} many {# plików} other {# pliku}}';
    expect(checkTranslation({ source: files, target, locale: 'pl' })).toEqual({
      verdict: 'reject',
      issues: [{ severity: 'reject', code: 'variable-lost', detail: 'n when n=few' }],
    });
  });

  test.each([
    ['hi', 'one', 'n when n=one. "one" is also for 0, so show the number'],
    ['ru', 'one', 'n when n=one. "one" is also for 21, so show the number'],
    ['sl', 'two', 'n when n=two. "two" is also for 102, so show the number'],
  ])('explains why %s "%s" needs its number', (locale, form, detail) => {
    const forms = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
    const cases = forms.map((name) => `${name} {${name === form ? '' : '# '}x}`);
    const target = `{n, plural, ${cases.join(' ')}}`;
    // The made-up target is in Latin letters, so only the lost number is checked here.
    const issues = checkTranslation({ source: files, target, locale }).issues.filter(
      (issue) => issue.code === 'variable-lost',
    );
    expect(issues).toEqual([{ severity: 'reject', code: 'variable-lost', detail }]);
  });

  test.each([
    ['tags', '<x0>'.repeat(50_000)],
    ['selects', '{a, select, other {'.repeat(50_000)],
    [
      'combinations',
      Array.from({ length: 12 }, (_, i) => `{v${i}, plural, one {a} other {b}}`).join(''),
    ],
  ])('rejects a hostile answer: %s', (_, target) => {
    const result = checkTranslation({ source: 'Hello', target, locale: 'de' });
    expect(result.issues[0]?.code).toBe('malformed');
  });

  test.each(['xx', 'pt_BR', ''])('refuses locale "%s" when a plural needs it', (locale) => {
    const run = () => checkTranslation({ source: files, target: files, locale });
    expect(run).toThrow(expect.objectContaining({ code: 'unsupported-locale' }));
  });

  test('blames the developer, not the model, for a bad source', () => {
    const run = () => checkTranslation({ source: 'Hi {', target: 'Hallo', locale: 'de' });
    expect(run).toThrow(expect.objectContaining({ code: 'invalid-message' }));
  });

  test('has typed verdicts and codes', () => {
    const result = checkTranslation({ source: 'Hi', target: 'Hallo', locale: 'de' });
    expectTypeOf(result.verdict).toEqualTypeOf<Verdict>();
    // @ts-expect-error A misspelled code must not compile.
    expect(result.issues.some((issue) => issue.code === 'tag-los')).toBe(false);
  });
});

describe('checkTranslation finds answers that are not a translation', () => {
  type Case = {
    source: string;
    target: string;
    locale: string;
    sourceLocale?: string;
    context?: string;
    verdict: Verdict;
    code?: string;
  };
  test.each<[string, Case]>([
    [
      'source copied back',
      {
        source: 'Turn off email notifications',
        target: 'Turn off email notifications',
        locale: 'de',
        sourceLocale: 'en',
        verdict: 'reject',
        code: 'untranslated',
      },
    ],
    [
      'source with the context added',
      {
        source: 'Search messages',
        target: 'Search messages (placeholder of the search field in the inbox)',
        locale: 'pl',
        context: 'Placeholder of the search field in the inbox',
        verdict: 'reject',
        code: 'context-leaked',
      },
    ],
    [
      'English in a Japanese answer',
      {
        source: 'Turn off email notifications',
        target: 'Turn off notifications',
        locale: 'ja',
        verdict: 'reject',
        code: 'wrong-script',
      },
    ],
    [
      'a name in Latin letters in Japanese',
      { source: 'Apple Pay', target: 'Apple Pay', locale: 'ja', verdict: 'review' },
    ],
    [
      'a name inside a Japanese answer',
      {
        source: 'Sign in with GitHub',
        target: 'GitHubでサインイン',
        locale: 'ja',
        verdict: 'accept',
      },
    ],
    [
      'Japanese with kanji only',
      { source: 'Settings', target: '設定', locale: 'ja', verdict: 'accept' },
    ],
    [
      'Japanese long vowel mark',
      { source: 'Search messages', target: 'メッセージを検索', locale: 'ja', verdict: 'accept' },
    ],
    ['Korean', { source: 'Settings', target: '설정', locale: 'ko', verdict: 'accept' }],
    [
      'Chinese inside a German answer',
      {
        source: 'Save changes',
        target: 'Änderungen 保存',
        locale: 'de',
        verdict: 'reject',
        code: 'wrong-script',
      },
    ],
    [
      'Russian in Latin letters',
      {
        source: 'Turn off notifications',
        target: 'Otklyuchit uvedomleniya',
        locale: 'ru',
        verdict: 'reject',
        code: 'wrong-script',
      },
    ],
    [
      'a note before the answer',
      {
        source: 'Save',
        target: 'Here is the translation: Speichern',
        locale: 'de',
        verdict: 'reject',
        code: 'commentary',
      },
    ],
    [
      'a French note the source does not have',
      {
        source: 'Changes are saved',
        target: 'Note : les modifications sont enregistrées',
        locale: 'fr',
        verdict: 'reject',
        code: 'commentary',
      },
    ],
    [
      'a French note the source has',
      {
        source: 'Note: changes are saved',
        target: 'Note : les modifications sont enregistrées',
        locale: 'fr',
        verdict: 'accept',
      },
    ],
    [
      'an English target from German',
      {
        source: 'Hier ist Ihre Bestellung',
        target: 'Here is your order',
        locale: 'en',
        sourceLocale: 'de',
        verdict: 'accept',
      },
    ],
    [
      'answer in quotes',
      {
        source: 'Save',
        target: '"Speichern"',
        locale: 'de',
        verdict: 'reject',
        code: 'commentary',
      },
    ],
    [
      'new line break',
      {
        source: 'Save changes',
        target: 'Änderungen\nspeichern',
        locale: 'de',
        verdict: 'review',
        code: 'commentary',
      },
    ],
    [
      'word loop',
      {
        source: 'Turn on',
        target: 'Włącz Włącz Włącz',
        locale: 'pl',
        verdict: 'reject',
        code: 'repetition',
      },
    ],
    [
      'loop without spaces',
      {
        source: 'Settings',
        target: '設定設定設定設定',
        locale: 'ja',
        verdict: 'reject',
        code: 'repetition',
      },
    ],
    [
      'Arabic plural forms that are the same word',
      {
        source: '{n, plural, one {file} other {files}}',
        target: '{n, plural, zero {ملف} one {ملف} two {ملف} few {ملفات} many {ملفًا} other {ملف}}',
        locale: 'ar',
        verdict: 'accept',
      },
    ],
    [
      'Dutch that shares words',
      {
        source: 'Is the server online?',
        target: 'Is de server online?',
        locale: 'nl',
        verdict: 'accept',
      },
    ],
    [
      'a long name kept',
      {
        source: 'Google Cloud Storage',
        target: 'Google Cloud Storage',
        locale: 'de',
        verdict: 'review',
      },
    ],
    [
      'the same language',
      {
        source: 'Turn off email notifications',
        target: 'Turn off email notifications',
        locale: 'en-GB',
        sourceLocale: 'en',
        verdict: 'accept',
      },
    ],
  ])('%s', (_, { verdict, code, ...input }) => {
    const result = checkTranslation(input);
    expect(result.verdict).toBe(verdict);
    if (code) expect(result.issues.map((issue) => issue.code)).toContain(code);
  });

  test('stays fast on a long answer', () => {
    const target = 'Änderungen speichern '.repeat(5_000);
    const started = performance.now();
    checkTranslation({ source: 'Save changes', target, locale: 'de' });
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('checkTranslation keeps addresses, links and long numbers', () => {
  const verdict = (source: string, target: string, locale: string) =>
    checkTranslation({ source, target, locale });

  test.each<[string, string, string, string, Verdict]>([
    [
      'email kept',
      'Write to billing@acme.example.',
      'Écrivez à billing@acme.example.',
      'fr',
      'accept',
    ],
    [
      'email changed',
      'Write to billing@acme.example.',
      'Escriba a billing@acme.ejemplo.',
      'es',
      'reject',
    ],
    [
      'email user changed',
      'Write to billing@acme.example.',
      'Écrivez à facturation@acme.example.',
      'fr',
      'reject',
    ],
    [
      'IBAN kept',
      'Bank account IBAN: DE89 3704 0044 0532 0130 00',
      '银行账户 IBAN：DE89 3704 0044 0532 0130 00',
      'zh',
      'accept',
    ],
    [
      'IBAN with a group repeated',
      'Bank account IBAN: DE89 3704 0044 0532 0130 00',
      '银行账户 IBAN：DE89 3704 0044 0044 0532 0130 00',
      'zh',
      'reject',
    ],
    ['code shortened', 'Your code is 481302.', 'आपका कोड 4813 है।', 'hi', 'reject'],
    ['code in Arabic digits', 'Your code is 481302.', 'رمزك هو ٤٨١٣٠٢.', 'ar', 'accept'],
    ['thousands regrouped', 'Up to 10,000 requests', 'Bis zu 10.000 Anfragen', 'de', 'accept'],
    [
      'thousands with spaces',
      'Up to 10,000 requests',
      "Jusqu'à 10\u202f000 requêtes",
      'fr',
      'accept',
    ],
    ['date reordered', 'Due 12/31/2025', 'Fällig am 31.12.2025', 'de', 'accept'],
    [
      'short numbers may be words',
      'Pay within 30 days',
      'Zahlen Sie innerhalb von dreißig Tagen',
      'de',
      'accept',
    ],
    [
      'link changed',
      'See https://acme.example/help',
      'Siehe https://acme.example/hilfe',
      'de',
      'review',
    ],
  ])('%s', (_, source, target, locale, expected) => {
    expect(verdict(source, target, locale).verdict).toBe(expected);
  });

  test('names what changed', () => {
    expect(verdict('Your code is 481302.', 'Ihr Code ist 4813.', 'de').issues).toEqual([
      { severity: 'reject', code: 'value-lost', detail: '481302' },
    ]);
  });
});

describe('checkTranslation keeps numbers with a decimal part', () => {
  test.each<[string, string, string, string, Verdict]>([
    [
      'written with a comma',
      'A fee of 1.5% per month',
      'Eine Gebühr von 1,5 % pro Monat',
      'de',
      'accept',
    ],
    ['changed', 'A fee of 1.5% per month', 'प्रति माह 1.1% का शुल्क', 'hi', 'reject'],
    [
      'a version is not a decimal',
      'Update to v1.2.3 now',
      'Jetzt auf v1.2.3 aktualisieren',
      'de',
      'accept',
    ],
  ])('%s', (_, source, target, locale, expected) => {
    expect(checkTranslation({ source, target, locale }).verdict).toBe(expected);
  });
});

test('a code may not move to another case of a select', () => {
  const source = '{plan, select, pro {Use code 481302} other {Use code 990011}}';
  const swapped = '{plan, select, pro {Code 990011 verwenden} other {Code 481302 verwenden}}';
  const kept = '{plan, select, pro {Code 481302 verwenden} other {Code 990011 verwenden}}';
  expect(checkTranslation({ source, target: kept, locale: 'de' }).verdict).toBe('accept');
  expect(checkTranslation({ source, target: swapped, locale: 'de' }).issues).toEqual([
    { severity: 'reject', code: 'value-lost', detail: '481302 when plan=pro' },
    { severity: 'reject', code: 'value-lost', detail: '990011 when plan=other' },
  ]);
});

test('an address before a Japanese particle, and two numbers side by side, are kept', () => {
  const check = (source: string, target: string, locale: string) =>
    checkTranslation({ source, target, locale }).issues.filter((i) => i.code === 'value-lost');
  expect(
    check('Email billing@acme.example.', 'billing@acme.exampleにメールしてください。', 'ja'),
  ).toEqual([]);
  expect(
    check('Email billing@acme.example.', '빌링@acme.example에 이메일을 보내세요.', 'ko'),
  ).toHaveLength(1);
  expect(
    check('Order A-48213 shipped on 03/04/2026.', 'आदेश A-48213 03/04/2026 को भेजा गया।', 'hi'),
  ).toEqual([]);
});

describe('checkTranslation reads numbers the way people write them', () => {
  const lost = (source: string, target: string, locale: string) =>
    checkTranslation({ source, target, locale })
      .issues.filter((i) => i.code === 'value-lost')
      .map((i) => i.detail);

  test('a code next to a date is two numbers', () => {
    expect(
      lost('Order A-48213 03/04/2026 shipped.', 'आदेश A-48213 को 03/04/2026 को भेजा गया।', 'hi'),
    ).toEqual([]);
  });

  test('Indian grouping is the same number', () => {
    expect(lost('Up to 100,000 requests', 'अधिकतम 1,00,000 अनुरोध', 'hi')).toEqual([]);
    expect(lost('Up to 100,000 requests', 'अधिकतम 1,00,001 अनुरोध', 'hi')).toEqual(['100000']);
  });

  test('a minus sign is part of the number', () => {
    expect(
      lost('A change of -1.5% per month', 'Eine Veränderung von 1,5 % pro Monat', 'de'),
    ).toEqual(['-1.5']);
    expect(
      lost('A change of 1.5% per month', 'Eine Veränderung von -1,5 % pro Monat', 'de'),
    ).toEqual(['1.5']);
    expect(
      lost('A change of -1.5% per month', 'Eine Veränderung von −1,5 % pro Monat', 'de'),
    ).toEqual([]);
    expect(lost('Valid 2025-2026', 'Gültig 2025-2026', 'de')).toEqual([]);
  });

  test('a code and a count of three digits each may be written apart', () => {
    expect(
      lost(
        'Order A-123 456 items shipped in 2026.',
        'El pedido A-123 envió 456 artículos en 2026.',
        'es',
      ),
    ).toEqual([]);
    expect(lost('Up to 1 000 000 requests', 'Bis zu 1 000 Anfragen', 'de')).toHaveLength(1);
    expect(
      lost('IBAN: DE89 3704 0044 0532 0130 00', 'IBAN: DE89-3704-0044-0044-0532-0130-00', 'de'),
    ).toHaveLength(1);
  });

  test('a code and a year of four digits each are two numbers', () => {
    expect(lost('Order A-1234 2026 shipped.', 'El pedido A-1234 se envió en 2026.', 'es')).toEqual(
      [],
    );
    expect(lost('Card 4111 1111 1111 1111', 'Karte 4111 1111 1111 1112', 'de')).toHaveLength(1);
  });

  test('an IBAN that loses its last group is caught', () => {
    expect(
      lost('IBAN: DE89 3704 0044 0532 0130 00', 'IBAN : DE89 3704 0044 0532 0130', 'fr'),
    ).toHaveLength(1);
  });
});

test('a translation without the plural keeps the values of every source case', () => {
  const source =
    '{n, plural, one {Use code 481302 for {n} file} other {Use code 990011 for {n} files}}';
  expect(
    checkTranslation({ source, target: '{n}個のファイルにコード481302を使用', locale: 'ja' })
      .issues,
  ).toContainEqual({ severity: 'reject', code: 'value-lost', detail: '990011' });
});

test('a link may not move to another case of a select', () => {
  const source = '{p, select, pro {See https://x.example/pro} other {See https://x.example/free}}';
  const swapped =
    '{p, select, pro {Siehe https://x.example/free} other {Siehe https://x.example/pro}}';
  expect(checkTranslation({ source, target: swapped, locale: 'de' })).toEqual({
    verdict: 'review',
    issues: [
      { severity: 'review', code: 'value-lost', detail: 'https://x.example/pro when p=pro' },
      { severity: 'review', code: 'value-lost', detail: 'https://x.example/free when p=other' },
    ],
  });
});

describe('checkTranslation reads links and digits as they are', () => {
  test('the period after a link is not part of it', () => {
    expect(
      checkTranslation({
        source: 'See https://acme.example.',
        target: 'Siehe https://acme.example',
        locale: 'de',
      }).verdict,
    ).toBe('accept');
  });

  test('a number in a localized link waits for review, it is not rejected', () => {
    expect(
      checkTranslation({
        source: 'See https://acme.example/articles/481302',
        target: 'Siehe https://acme.example/artikel/582413',
        locale: 'de',
      }),
    ).toEqual({
      verdict: 'review',
      issues: [
        { severity: 'review', code: 'new-url', detail: 'https://acme.example/artikel/582413' },
        { severity: 'review', code: 'value-lost', detail: 'https://acme.example/articles/481302' },
      ],
    });
  });

  test('an exact case the source lacks is compared with the case the source shows', () => {
    const source = '{n, plural, one {Use code 481302} other {Use code 990011}}';
    const target =
      '{n, plural, =1 {Code 481302 verwenden} one {Code 481302 verwenden} other {Code 990011 verwenden}}';
    expect(checkTranslation({ source, target, locale: 'de', sourceLocale: 'en' }).verdict).toBe(
      'accept',
    );
  });

  test('mathematical digits are read by their own value', () => {
    expect(toAscii('𝟘𝟙𝟚𝟛𝟜𝟝𝟞𝟟𝟠𝟡 𝟬𝟭 ０９ ٣٠٧')).toBe('0123456789 01 09 307');
    expect(
      checkTranslation({
        source: 'Your code is 481302.',
        target: 'Ihr Code ist 𝟜𝟠𝟙𝟛𝟘𝟚.',
        locale: 'de',
      }).verdict,
    ).toBe('accept');
  });
});

test('a point before three digits may be a decimal point or a thousands separator', () => {
  const verdict = (source: string, target: string, locale: string) =>
    checkTranslation({ source, target, locale }).verdict;
  expect(verdict('A weight of 1.234 kg', 'وزن ١٫٢٣٤ كغ', 'ar')).toBe('accept');
  expect(verdict('A weight of 1.234 kg', 'وزن ١٫٢٣٥ كغ', 'ar')).toBe('reject');
  expect(verdict('Up to 1.500 requests', 'حتى ١٫٥٠٠ طلب', 'ar')).toBe('accept');
  expect(verdict('وزن ١٫٢٣٤ كغ', 'A weight of 1.234 kg', 'en')).toBe('accept');
  expect(verdict('وزن ١٫٥ كغ', 'A weight of 1.500 kg', 'en')).toBe('accept');
  expect(verdict('وزن ١٫٢٣٤ كغ', 'A weight of 1.235 kg', 'en')).toBe('reject');
  expect(verdict('Up to 1,234 requests', 'Bis zu 1.234 Anfragen', 'de')).toBe('accept');
});

test('trailing zeros after the decimal point do not change a number', () => {
  const verdict = (source: string, target: string) =>
    checkTranslation({ source, target, locale: 'de' }).verdict;
  expect(verdict('A fee of 1.5% per month', 'Eine Gebühr von 1,50 % pro Monat')).toBe('accept');
  expect(verdict('A fee of 1.50% per month', 'Eine Gebühr von 1,5 % pro Monat')).toBe('accept');
  expect(verdict('A fee of 1.5% per month', 'Eine Gebühr von 1,05 % pro Monat')).toBe('reject');
  expect(verdict('Costs 2.00 a month', 'Kostet 2,10 im Monat')).toBe('reject');
});

describe('checkTranslation finds a date in the order of the source', () => {
  const check = (target: string, locale: string, source = 'Shipped on 03/04/2026.') =>
    checkTranslation({ source, target, locale, sourceLocale: 'en' });

  test.each<[string, string, string, Verdict]>([
    ['kept in US order', 'Versandt am 03/04/2026.', 'de', 'review'],
    ['kept with dots', 'Versandt am 03.04.2026.', 'de', 'review'],
    ['reordered', 'Versandt am 04.03.2026.', 'de', 'accept'],
    ['written in words', 'Versandt am 4. März 2026.', 'de', 'accept'],
    ['year first', '2026/3/4に発送されました。', 'ja', 'accept'],
    ['year first, wrong', '2026/4/3に発送されました。', 'ja', 'review'],
    ['Arabic digits kept in US order', 'تم الشحن في ٠٣/٠٤/٢٠٢٦.', 'ar', 'review'],
  ])('%s', (_, target, locale, expected) => {
    expect(check(target, locale).verdict).toBe(expected);
  });

  test('a date whose day and month are the same reads the same', () => {
    expect(check('Versandt am 04/04/2026.', 'de', 'Shipped on 04/04/2026.').verdict).toBe('accept');
  });

  test('names the orders', () => {
    expect(check('Versandt am 03/04/2026.', 'de').issues).toEqual([
      {
        severity: 'review',
        code: 'date-order',
        detail: '03/04/2026 is month/day/year, but de reads day/month/year',
      },
    ]);
  });
});

test('two dates of the same year are matched one to one', () => {
  const check = (target: string) =>
    checkTranslation({
      source: 'From 03/04/2026 to 05/06/2026',
      target,
      locale: 'de',
      sourceLocale: 'en',
    }).issues.map((i) => i.detail);
  expect(check('Vom 04.03.2026 bis 06.05.2026')).toEqual([]);
  expect(check('Vom 04.03.2026 bis 05.06.2026')).toEqual([
    '05/06/2026 is month/day/year, but de reads day/month/year',
  ]);
});

describe('checkTranslation finds a word the reader must see as written', () => {
  const lost = (source: string, target: string, locale: string) =>
    checkTranslation({ source, target, locale })
      .issues.filter((issue) => issue.code === 'name-lost')
      .map((issue) => issue.detail);

  test.each<[string, string, string, string, string[]]>([
    [
      'quoted search',
      'No results for "red shoes".',
      'Keine Ergebnisse für „rote Schuhe“.',
      'de',
      ['red shoes'],
    ],
    [
      'quoted name the user gave',
      'You created a project called "Spring launch".',
      'Vous avez créé un projet appelé « Lancement de printemps ».',
      'fr',
      ['Spring launch'],
    ],
    [
      'quoted item of the user',
      'Your note "pick up paint" is due today.',
      'Ihre Notiz „Farbe abholen“ ist heute fällig.',
      'de',
      ['pick up paint'],
    ],
    [
      'file name',
      'Upload config_v2.yaml to continue.',
      'Laden Sie Konfiguration_v2.yaml hoch, um fortzufahren.',
      'de',
      ['config_v2.yaml'],
    ],
    [
      'capital inside a word',
      'Sync your work with GitLab.',
      'Синхронизируйте работу с ГитЛаб.',
      'ru',
      ['GitLab'],
    ],
    ['version', 'Update to 3.10.2 now.', 'Обновитесь до версии 3.10 сейчас.', 'ru', ['3.10.2']],
    ['commit hash', 'Reverted 7f3c9e1.', 'Revertido 7f3c9e1.', 'es', []],
    [
      'domain',
      'Visit status.example.io.',
      'Besuchen Sie status.beispiel.io.',
      'de',
      ['status.example.io'],
    ],
    [
      'token with a word glued on',
      'Use the GitLab app.',
      'Utilisez l’application GitLabs.',
      'fr',
      ['GitLab'],
    ],
    [
      'token with a letter glued before it',
      'Live keys begin with pk_live_ and move real money.',
      'Las claves reales empiezan por xpk_live_ y mueven dinero real.',
      'es',
      ['pk_live_'],
    ],
    [
      'Korean particle after a kept word',
      'Visit help.example.org today.',
      '오늘 help.example.org에 방문하세요.',
      'ko',
      [],
    ],
    [
      'Japanese long vowel mark before a kept word',
      'Press F2.',
      'ファンクションキーF2を押してください。',
      'ja',
      [],
    ],
    [
      'word of every plural case one case stands for',
      '{n, plural, one {Open {n} file in GitLab} other {Open {n} files in GitHub}}',
      '{n} 個のファイルを GitLab で開く',
      'ja',
      ['GitHub'],
    ],
    [
      'keyboard shortcut in symbols',
      'Press ⌘K to search.',
      'Drücken Sie K, um zu suchen.',
      'de',
      ['⌘K'],
    ],
    [
      'slash command',
      'Type /standup to post your update.',
      'Tapez /réunion pour publier votre mise à jour.',
      'fr',
      ['/standup'],
    ],
    [
      'host with a port',
      'The app runs at localhost:3000.',
      'Die App läuft unter Localhost:3000.',
      'de',
      ['localhost:3000'],
    ],
    [
      'file extension on its own',
      'Only .csv files can be imported.',
      'Solo se pueden importar archivos csv.',
      'es',
      ['.csv'],
    ],
    [
      'Windows path',
      'Backups go to D:\\Archive\\Nightly on the server.',
      'Les sauvegardes vont dans D:\\Archive\\ sur le serveur.',
      'fr',
      ['D:\\Archive\\Nightly'],
    ],
    [
      'handle with its mark',
      'Follow @tidewell_status for outage news.',
      'Suivez #tidewell_status pour les pannes.',
      'fr',
      ['@tidewell_status'],
    ],
    [
      'handle once when it is dropped',
      'Follow @tidewell_status for outage news.',
      'Suivez notre compte pour les pannes.',
      'fr',
      ['@tidewell_status'],
    ],
    [
      'command after run',
      'If the build fails, run yarn cache clean again.',
      'Si la compilation échoue, exécutez yarn cache nettoyer à nouveau.',
      'fr',
      ['yarn cache clean'],
    ],
    [
      'command with a long option',
      'Compile it with go build --race, then deploy.',
      'Compilez-le avec aller construire --race, puis déployez.',
      'fr',
      ['go build --race'],
    ],
    [
      'command that starts the text',
      'kubectl apply sets up every service in the cluster.',
      'Kubectl Apply richtet jeden Dienst im Cluster ein.',
      'de',
      ['kubectl apply'],
    ],
    [
      'command after a colon at the end',
      'Build the docs site locally: mkdocs serve',
      'Créez le site de documentation en local : mkdocs servir',
      'fr',
      ['mkdocs serve'],
    ],
    [
      'word in capitals after type',
      'Type CONFIRM to close your account.',
      'Введите ПОДТВЕРДИТЬ, чтобы закрыть аккаунт.',
      'ru',
      ['CONFIRM'],
    ],
    [
      'prefix after starts with',
      'Every invoice number starts with INV.',
      'Jede Rechnungsnummer beginnt mit RE.',
      'de',
      ['INV'],
    ],
    ['order number', 'Ticket RT-90412 is closed.', 'Тикет РТ-90412 закрыт.', 'ru', ['RT-90412']],
    [
      'header name',
      'Send the X-Api-Version header with every call.',
      'Senden Sie bei jedem Aufruf den X-API-Version-Header.',
      'de',
      ['X-Api-Version'],
    ],
    [
      'product name around a capital inside a word',
      'Payments go to Northwind Traders GmbH through iCloud Pay.',
      'Les paiements vont à Northwind Commerçants GmbH via iCloud Payer.',
      'fr',
      ['Northwind Traders GmbH', 'iCloud Pay'],
    ],
    [
      'document number, by its numbers',
      'See Directive 2010/75/EU.',
      'Voir la directive 2010/57/UE.',
      'fr',
      ['2010/75/'],
    ],
  ])('keeps a %s', (_, source, target, locale, expected) => {
    expect(lost(source, target, locale)).toEqual(expected);
  });

  test.each<[string, string, string, string]>([
    [
      'title after a determiner',
      'Read our Cookie Policy before you continue.',
      'Lesen Sie unsere Cookie-Richtlinie, bevor Sie fortfahren.',
      'de',
    ],
    ['acronym', 'Prices exclude GST.', 'Les prix excluent la TPS.', 'fr'],
    [
      'country and city',
      'We ship from Vienna, Austria.',
      'Wir versenden aus Wien, Österreich.',
      'de',
    ],
    [
      'first word of a sentence',
      'Settings are saved automatically.',
      'Einstellungen werden automatisch gespeichert.',
      'de',
    ],
    [
      'brand written as a plain word',
      'Share the board with Figma.',
      'Partagez le tableau avec Figmo.',
      'fr',
    ],
    [
      'quote that is speech',
      'She said "we will be back next spring, stronger than ever," and left.',
      'Elle a dit « nous reviendrons au printemps, plus forts que jamais » et est partie.',
      'fr',
    ],
    [
      'abbreviation',
      'We only ship within the U.S. for now.',
      'Wir liefern vorerst nur in die USA.',
      'de',
    ],
    ['decade', 'Popular since the 1850s.', 'Beliebt seit den 1850er-Jahren.', 'de'],
    [
      'number joined by hyphens',
      'Feed the 4-month-old kitten twice.',
      'Füttern Sie das vier Monate alte Kätzchen zweimal.',
      'de',
    ],
    [
      'scare quote after an article',
      'The "quiet hours" start at ten.',
      'Die „Ruhezeiten“ beginnen um zehn.',
      'de',
    ],
    ['quote after as', 'Mark the task as "done".', 'Marquez la tâche comme « terminée ».', 'fr'],
    [
      'quote that names a label',
      'Click the button labelled "Save draft".',
      'Haga clic en el botón con la etiqueta "Guardar borrador".',
      'es',
    ],
    [
      'title of a written work',
      'Our editor wrote "Notes From a Small Kitchen" last winter.',
      'Unsere Redakteurin schrieb letzten Winter „Notizen aus einer kleinen Küche“.',
      'de',
    ],
    [
      'quoted button label',
      'Press "Send invoice" when you are ready.',
      'Drücken Sie auf „Rechnung senden“, wenn Sie bereit sind.',
      'de',
    ],
    [
      'quoted title with no verb of writing',
      'Watch part 3, "Cooking With Leftovers", tonight.',
      'Regardez la partie 3, « Cuisiner avec les restes », ce soir.',
      'fr',
    ],
    [
      'abbreviation in a document number',
      'See Directive 2010/75/EU.',
      'Voir la directive 2010/75/UE.',
      'fr',
    ],
    ['date written with dots', 'Valid until 31.12.2027.', 'Gültig bis 31. Dezember 2027.', 'de'],
    [
      'pair of words joined by a slash',
      'Add and/or remove members.',
      'Mitglieder hinzufügen und/oder entfernen.',
      'de',
    ],
    ['unit with a slash', 'Use paper of 80 g/m2.', 'Utilisez du papier de 80 g/m².', 'fr'],
    ['two-letter unit', 'Check the pH first.', 'Prüfen Sie zuerst den PH-Wert.', 'de'],
    [
      'lowercase words after run inside a sentence',
      'You can run multiple projects at once.',
      'Sie können mehrere Projekte gleichzeitig ausführen.',
      'de',
    ],
    [
      'legal fragment that starts in lowercase',
      'member states shall notify the Commission of these measures;',
      'die Mitgliedstaaten teilen der Kommission diese Maßnahmen mit;',
      'de',
    ],
    ['label and its value', 'Sort by: newest first', 'Sortieren nach: neueste zuerst', 'de'],
    [
      'word after starts with a',
      'Passwords must start with a letter.',
      'Les mots de passe doivent commencer par une lettre.',
      'fr',
    ],
  ])('lets the translator change a %s', (_, source, target, locale) => {
    expect(lost(source, target, locale)).toEqual([]);
  });

  test('sends the translation to a person, not back to the model', () => {
    const result = checkTranslation({
      source: 'Upload config_v2.yaml to continue.',
      target: 'Laden Sie Konfiguration_v2.yaml hoch, um fortzufahren.',
      locale: 'de',
    });
    expect(result.verdict).toBe('review');
    expect(result.issues).toContainEqual({
      severity: 'review',
      code: 'name-lost',
      detail: 'config_v2.yaml',
    });
  });
});

test('a translation that is not text is rejected, and a missing source or locale throws', () => {
  const check = (input: object) => checkTranslation(input as never);
  expect(check({ source: 'Hi', locale: 'de' })).toMatchObject({
    verdict: 'reject',
    issues: [{ code: 'malformed' }],
  });
  expect(() => check({ source: 'Hi', target: 'Hallo' })).toThrow('needs a source and a locale');
});

test('a letter added to the longest possible email address is noticed', () => {
  const address = `${'a'.repeat(64)}@example.com`;
  const check = (target: string) =>
    checkTranslation({ source: `Contact ${address}`, target, locale: 'de' }).verdict;
  expect(check(`Kontakt ${address}`)).toBe('accept');
  expect(check(`Kontakt b${address}`)).toBe('reject');
});
