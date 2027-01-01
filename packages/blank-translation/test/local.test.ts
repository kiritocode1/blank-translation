import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { translateCommand } from '../src/cli/commands.ts';
import {
  blankTranslation,
  type Model,
  type ModelRequest,
  type SentenceTranslator,
} from '../src/index.ts';
import { bySentence, localModel, nllbCode } from '../src/local.ts';
import { readModels } from '../src/model.ts';
import { translateMessages } from '../src/translate.ts';
import { ask, sentenceModel } from './sentences.ts';

// A stand-in for NLLB: German for a few sentences, and it keeps numbers, as NLLB does.
const GERMAN: Record<string, string> = {
  'Turn off email notifications': 'E-Mail-Benachrichtigungen ausschalten',
  'Good morning, 307': 'Guten Morgen, 307',
  '1 file': '1 Datei',
  '2 files': '2 Dateien',
};
const calls: (readonly string[])[] = [];
const german: SentenceTranslator = async (sentences) => {
  calls.push(sentences);
  return sentences.map((s) => GERMAN[s] ?? `[de] ${s}`);
};
const request = (messages: ModelRequest['messages']): ModelRequest => ({
  from: 'en',
  to: 'de',
  messages,
});

describe('sentenceModel', () => {
  test('translates plain sentences and puts plurals and variables back', async () => {
    const model = sentenceModel(german);
    const answers = await ask(
      model,
      request([
        { id: 'a', source: 'Turn off email notifications' },
        { id: 'b', source: 'Good morning, <x0>{name}</x0>' },
        { id: 'c', source: '{n, plural, one {# file} other {# files}}' },
      ]),
    );
    expect(answers).toEqual({
      a: 'E-Mail-Benachrichtigungen ausschalten',
      b: 'Guten Morgen, <x0>{name}</x0>',
      c: '{n, plural, one {# Datei} other {# Dateien}}',
    });
  });

  test('sends each sentence once, in one call', async () => {
    calls.length = 0;
    await ask(
      sentenceModel(german),
      request([
        { id: 'a', source: 'Turn off email notifications' },
        { id: 'b', source: 'Turn off email notifications', context: 'in settings' },
      ]),
    );
    expect(calls).toEqual([['Turn off email notifications']]);
  });

  test('leaves out what a sentence translator would get wrong', async () => {
    const answers = await ask(
      sentenceModel(german),
      request([
        { id: 'tag', source: 'Read <x0>the guide</x0> first' },
        { id: 'label', source: 'Receive' },
        {
          id: 'again',
          source: 'Turn off email notifications',
          rejected: { target: 'x', issues: [] },
        },
        { id: 'kept', source: 'Turn off email notifications' },
      ]),
      true,
    );
    expect(Object.keys(answers)).toEqual(['kept']);
  });

  test('translates a short label when no model comes after it', async () => {
    const answers = await ask(sentenceModel(german), request([{ id: 'label', source: 'Receive' }]));
    expect(answers).toEqual({ label: '[de] Receive' });
  });

  test('alone, a short label it translates waits for review', async () => {
    const results = await translateMessages({
      models: readModels(sentenceModel(async () => ['Suchmeldungen'])),
      from: 'en',
      to: 'de',
      messages: [{ id: 'label', source: 'Search messages' }],
    });
    expect(results[0]).toMatchObject({
      status: 'review',
      target: 'Suchmeldungen',
      issues: [{ code: 'no-context' }],
    });
  });

  test('a translator that loses a sentence fails the call instead of shifting the texts', async () => {
    const short: SentenceTranslator = async (sentences) => sentences.slice(1);
    const model = sentenceModel(short);
    await expect(
      ask(model, request([{ id: 'c', source: '{n, plural, one {# file} other {# files}}' }])),
    ).rejects.toThrow('the translator gave 1 sentences for 2');
  });
});

describe('the model list', () => {
  const messages = [
    { id: 'plain', source: 'Turn off email notifications' },
    { id: 'tag', source: 'Read <x0>the guide</x0> first' },
    { id: 'bad', source: 'Hi {name}' },
  ];
  // Loses the variable, as NLLB does when it translates "{name}".
  const lossy: SentenceTranslator = async (sentences) =>
    sentences.map((s) => (s.startsWith('Hi ') ? 'Hallo' : (GERMAN[s] ?? s)));

  test('the next model gets what the first one leaves out or gets wrong', async () => {
    const seen: ModelRequest[] = [];
    const hosted: Model = async (req) => {
      seen.push(req);
      return Object.fromEntries(
        req.messages.map((m) => [
          m.id,
          m.id === 'tag' ? 'Lies zuerst <x0>die Anleitung</x0>' : 'Hallo {name}',
        ]),
      );
    };
    const results = await translateMessages({
      models: readModels([sentenceModel(lossy, 'computer'), hosted]),
      from: 'en',
      to: 'de',
      messages,
    });
    expect(results.map((r) => [r.id, r.status, r.status === 'failed' ? '' : r.target])).toEqual([
      ['plain', 'accepted', 'E-Mail-Benachrichtigungen ausschalten'],
      ['tag', 'accepted', 'Lies zuerst <x0>die Anleitung</x0>'],
      ['bad', 'accepted', 'Hallo {name}'],
    ]);
    // The first model's rejected answer goes along, so the hosted model sees what went wrong.
    expect(seen).toHaveLength(1);
    expect(seen[0]?.messages.find((m) => m.id === 'bad')?.rejected?.target).toBe('Hallo');
  });

  test('alone, a rejected local answer fails with its reason after one call', async () => {
    let count = 0;
    const counted: SentenceTranslator = async (sentences) => {
      count++;
      return lossy(sentences, { from: 'en', to: 'de' });
    };
    const results = await translateMessages({
      models: readModels(sentenceModel(counted)),
      from: 'en',
      to: 'de',
      messages: [{ id: 'bad', source: 'Hi {name}' }],
    });
    expect(results[0]).toMatchObject({
      status: 'failed',
      reason: 'every answer was rejected',
      issues: [{ code: 'variable-lost' }],
    });
    expect(count).toBe(1);
  });

  test('a first model that throws hands its texts to the next one', async () => {
    const broken: Model = async () => {
      throw new Error('out of memory');
    };
    const hosted: Model = async (req) =>
      Object.fromEntries(req.messages.map((m) => [m.id, 'E-Mail-Benachrichtigungen ausschalten']));
    const [result] = await translateMessages({
      models: readModels([broken, hosted]),
      from: 'en',
      to: 'de',
      messages: [messages[0] ?? { id: '', source: '' }],
    });
    expect(result).toMatchObject({ status: 'accepted', attempts: 2 });
  });
});

describe('the command with a model list', () => {
  test('saves what each model translated', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bt-local-'));
    try {
      await mkdir(join(root, 'src'));
      await writeFile(
        join(root, 'src/page.tsx'),
        "import { T } from 'blank-translation/react';\n" +
          'export const P = () => <><T>Turn off email notifications</T><T>Read <a>the guide</a> first</T></>;',
      );
      const hosted: Model = async (req) =>
        Object.fromEntries(req.messages.map((m) => [m.id, 'Lies zuerst <x0>die Anleitung</x0>']));
      const log: string[] = [];
      const ok = await translateCommand({
        root,
        log: (line) => log.push(line),
        config: blankTranslation({
          sourceLocale: 'en',
          locales: ['en', 'de'],
          model: [sentenceModel(german, 'computer'), hosted],
        }),
        client: { retries: 0, timeout: '5 seconds' },
      });
      expect(ok).toBe(true);
      const file = JSON.parse(await readFile(join(root, 'locales/de.json'), 'utf8'));
      expect(
        Object.values(file)
          .map((e) => (e as { target: string }).target)
          .sort(),
      ).toEqual(['E-Mail-Benachrichtigungen ausschalten', 'Lies zuerst <x0>die Anleitung</x0>']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

test('the command also keeps a short label for review when only a local model translated it', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bt-label-'));
  try {
    await mkdir(join(root, 'src'));
    await writeFile(
      join(root, 'src/page.tsx'),
      "import { T } from 'blank-translation/react';\nexport const P = () => <T>Search messages</T>;",
    );
    await translateCommand({
      root,
      log: () => {},
      config: blankTranslation({
        sourceLocale: 'en',
        locales: ['en', 'de'],
        model: sentenceModel(async () => ['Suchmeldungen'], 'computer'),
      }),
    });
    const file = JSON.parse(await readFile(join(root, 'locales/de.json'), 'utf8'));
    expect(Object.values(file)).toMatchObject([{ target: 'Suchmeldungen', state: 'review' }]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a hosted model without a key does not stop the local one before it', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bt-keyless-'));
  try {
    await mkdir(join(root, 'src'));
    const texts = Array.from({ length: 45 }, (_, i) => `<T>Save file ${i} before you go</T>`);
    await writeFile(
      join(root, 'src/page.tsx'),
      `import { T } from 'blank-translation/react';\nexport const P = () => <><T>Open</T>${texts.join('')}</>;`,
    );
    const local = sentenceModel(
      async (s) => s.map((x) => `Sichern Sie Datei ${x.match(/\d+/)?.[0]} zuerst`),
      'computer',
    );
    const hosted: Model = async () => {
      throw Object.assign(new Error('Unauthenticated'), { name: 'GatewayAuthenticationError' });
    };
    const log: string[] = [];
    await expect(
      translateCommand({
        root,
        log: (line) => log.push(line),
        config: blankTranslation({
          sourceLocale: 'en',
          locales: ['en', 'de'],
          model: [local, hosted],
        }),
      }),
    ).rejects.toThrow('Unauthenticated');
    const file = JSON.parse(await readFile(join(root, 'locales/de.json'), 'utf8'));
    expect(Object.keys(file)).toHaveLength(45);
    expect(log).toEqual(['A model stopped, and the ones before it go on: Unauthenticated']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

describe('nllbCode', () => {
  test.each([
    ['pl', 'pol_Latn'],
    ['ja', 'jpn_Jpan'],
    ['ko', 'kor_Hang'],
    ['zh', 'zho_Hans'],
    ['zh-TW', 'zho_Hant'],
    ['pt-BR', 'por_Latn'],
    ['ar', 'arb_Arab'],
    ['sr-Latn', undefined],
    ['xx', undefined],
    ['pt_BR', undefined],
  ])('%s is %s', (locale, code) => {
    expect(nllbCode(locale)).toBe(code);
  });

  test('takes a code for a language the list does not have', () => {
    expect(nllbCode('fy', { fy: 'fry_Latn' })).toBe('fry_Latn');
  });
});

describe('bySentence', () => {
  const seen: string[] = [];
  const echo = async (sentence: string) => {
    seen.push(sentence);
    return `«${sentence}» `;
  };

  test('sends each sentence alone and keeps the space between them', async () => {
    seen.length = 0;
    const text = 'You can withdraw at any time. It does not affect 307 payments!\nThanks.';
    expect(await bySentence(text, 'en', echo)).toBe(
      '«You can withdraw at any time.» «It does not affect 307 payments!»\n«Thanks.»',
    );
    expect(seen).toEqual([
      'You can withdraw at any time.',
      'It does not affect 307 payments!',
      'Thanks.',
    ]);
  });

  test('keeps a title, an initial, a number sign and an acronym in their sentence', async () => {
    seen.length = 0;
    await bySentence('Ask Dr. Lee or J. Smith about No. 5. U.K. law applies.', 'en', echo);
    expect(seen).toEqual(['Ask Dr. Lee or J. Smith about No. 5.', 'U.K. law applies.']);
  });

  test('puts a space between sentences from Japanese into English', async () => {
    const english = async (s: string) => (s.startsWith('最初') ? 'First.' : 'Second.');
    expect(await bySentence('最初です。次です。', 'ja', english)).toBe('First. Second.');
  });

  test('puts no space after a Japanese full stop', async () => {
    const japanese = async (s: string) =>
      s.startsWith('Pay') ? '支払ってください。' : '確認しました。';
    expect(await bySentence('Pay now. Done.', 'en', japanese)).toBe(
      '支払ってください。確認しました。',
    );
  });
});

describe('localModel', () => {
  test('prints the NLLB licence, and names a language it cannot do', async () => {
    const notices: string[] = [];
    const model = localModel({ engine: 'nllb', onNotice: (m) => notices.push(m) });
    expect(model).toMatchObject({ reads: 'sentences', runsOn: 'computer' });
    await expect(
      ask(model, { from: 'en', to: 'sr-Latn', messages: [{ id: 'a', source: 'Turn off' }] }),
    ).rejects.toThrow('NLLB has no code for "sr-Latn"');
    expect(notices[0]).toContain('CC-BY-NC 4.0');
  });

  test('refuses Opus-MT for Japanese, before any download', async () => {
    const model = localModel({ engine: 'opus-mt', cacheDir: '/nonexistent' });
    await expect(
      ask(model, { from: 'en', to: 'ja-JP', messages: [{ id: 'a', source: 'Turn off' }] }),
    ).rejects.toThrow('Opus-MT has no usable Japanese model');
  });
});
