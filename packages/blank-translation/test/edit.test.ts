import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { type Editor, fieldsFor, startEditor, targetOf } from '../src/cli/edit.ts';
import { diskLayer } from '../src/cli/services.ts';
import { blankTranslation, type Model } from '../src/index.ts';

describe('fieldsFor', () => {
  const files = '{n, plural, one {# file} other {# files}}';

  test('a plural gets a field for each form of the target language', () => {
    const fields = fieldsFor(files, undefined, 'pl');
    expect(fields).toEqual({
      kind: 'choice',
      name: 'n',
      choice: 'plural',
      cases: [
        { key: 'one', label: 'one: 1', source: '# file', value: '' },
        { key: 'few', label: 'few: 2, 3, 4', source: '# files', value: '' },
        { key: 'many', label: 'many: 0, 5, 6', source: '# files', value: '' },
        { key: 'other', label: 'other: 1.5', source: '# files', value: '' },
      ],
    });
  });

  test('a translation fills the fields, and the fields make the message again', () => {
    const target = '{n, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}}';
    const fields = fieldsFor(files, target, 'pl');
    expect(fields.kind === 'choice' && fields.cases.map((c) => c.value)).toEqual([
      '# plik',
      '# pliki',
      '# plików',
      '# pliku',
    ]);
    const cases = { one: '# plik', few: '# pliki', many: '# plików', other: '# pliku' };
    expect(targetOf(fields, { cases })).toBe(target);
  });

  test('a translation without the plural stays one field', () => {
    expect(fieldsFor(files, '{n}個のファイル', 'ja')).toEqual({
      kind: 'text',
      value: '{n}個のファイル',
    });
  });

  test('a select keeps the keys of the source', () => {
    const fields = fieldsFor('{role, select, admin {Yes} other {No}}', undefined, 'de');
    expect(fields.kind === 'choice' && fields.cases.map((c) => c.label)).toEqual([
      'admin',
      'any other value',
    ]);
  });
});

let root = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-edit-'));
  await mkdir(join(root, 'src'));
  await writeFile(
    join(root, 'src/page.tsx'),
    "import { T, Plural } from 'blank-translation/react';\n" +
      'export const P = ({ n }: { n: number }) => <><T>Turn off email notifications</T>' +
      '<T><Plural value={n} one="# file" other="# files" /></T></>;',
  );
});
afterEach(() => rm(root, { recursive: true, force: true }));

const model: Model = async () => ({});
const config = () => blankTranslation({ sourceLocale: 'en', locales: ['en', 'de'], model });

/** Starts the editor for the length of `use`. */
const withEditor = (use: (editor: Editor) => Promise<void>, setup = config()) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const editor = yield* startEditor({ root, config: setup });
        yield* Effect.promise(() => use(editor));
      }),
    ).pipe(Effect.provide(diskLayer(() => {}))),
  );

type Reply = { status: number; headers: Record<string, unknown>; body: string };

/** node:http, because fetch does not let a test choose the Host header. */
function call(
  editor: Editor,
  path: string,
  options: { method?: string; headers?: Record<string, string>; body?: unknown } = {},
): Promise<Reply> {
  const url = new URL(path, editor.url);
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      url,
      {
        method: options.method ?? 'GET',
        headers: {
          'x-editor-token': editor.token,
          ...(options.body ? { 'content-type': 'application/json' } : {}),
          ...options.headers,
        },
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on('error', reject);
    if (options.body) req.write(JSON.stringify(options.body));
    req.end();
  });
}

const idOf = async (editor: Editor, source: string) => {
  const state = JSON.parse((await call(editor, '/api/state?locale=de')).body);
  return state.texts.find((t: { source: string }) => t.source === source).id as string;
};

describe('the editor server', () => {
  test('takes the token in the path from the dev server, and only through a local host name', async () => {
    await withEditor(async (editor) => {
      const proxied = await call(editor, `/${editor.token}/api/state?locale=de`, {
        headers: { 'x-editor-token': '' },
      });
      expect(proxied.status).toBe(200);
      // A page on another site that points its own name at 127.0.0.1 gets nothing.
      const rebound = await call(editor, '/api/state', { headers: { host: 'evil.example' } });
      expect(rebound.status).toBe(403);
      const portless = await call(editor, '/api/state', { headers: { host: 'app.localhost' } });
      expect(portless.status).toBe(200);
    });
  });

  test('refuses a write that a form on another site could send', async () => {
    await withEditor(async (editor) => {
      const id = await idOf(editor, 'Turn off email notifications');
      const form = await call(editor, '/api/save?locale=de', {
        method: 'POST',
        headers: { 'content-type': 'text/plain', 'sec-fetch-site': 'cross-site' },
        body: { id, target: 'E-Mail-Benachrichtigungen ausschalten', approve: true },
      });
      expect(form.status).toBe(403);
      const plain = await call(editor, '/api/save?locale=de', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: { id, target: 'E-Mail-Benachrichtigungen ausschalten', approve: true },
      });
      expect(plain.status).toBe(415);
    });
  });

  test('refuses a request without the token, or from another site', async () => {
    await withEditor(async (editor) => {
      expect(
        (await call(editor, '/api/state', { headers: { 'x-editor-token': 'guess' } })).status,
      ).toBe(401);
      const id = await idOf(editor, 'Turn off email notifications');
      const foreign = await call(editor, '/api/save?locale=de', {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
        body: { id, target: 'E-Mail-Benachrichtigungen ausschalten', approve: true },
      });
      expect(foreign.status).toBe(403);
    });
  });

  test('lists the texts with their fields', async () => {
    await withEditor(async (editor) => {
      const state = JSON.parse((await call(editor, '/api/state?locale=de')).body);
      expect(state.locales).toEqual(['de']);
      expect(state.texts.map((t: { state: string }) => t.state)).toEqual(['missing', 'missing']);
      const plural = state.texts.find((t: { source: string }) => t.source.startsWith('{n'));
      expect(plural.fields.cases.map((c: { key: string }) => c.key)).toEqual(['one', 'other']);
    });
  });

  test('checks as you type, and never saves a broken translation', async () => {
    await withEditor(async (editor) => {
      const id = await idOf(editor, '{n, plural, one {# file} other {# files}}');
      const checked = await call(editor, '/api/check?locale=de', {
        method: 'POST',
        body: { id, cases: { one: '# Datei', other: 'Dateien' } },
      });
      expect(JSON.parse(checked.body).issues[0].code).toBe('variable-lost');
      const saved = await call(editor, '/api/save?locale=de', {
        method: 'POST',
        body: { id, cases: { one: '# Datei', other: 'Dateien' }, approve: true },
      });
      expect(saved.status).toBe(422);
      await expect(readFile(join(root, 'locales/de.json'), 'utf8')).rejects.toThrow();
    });
  });

  test.each([
    ['a case that is a number', { cases: { one: 3 } }],
    ['a target that is a list', { target: ['Hallo'] }],
    ['approve as text', { target: 'Hallo', approve: 'yes' }],
    ['no id', { id: undefined, target: 'Hallo' }],
  ])('refuses %s, and changes no file', async (_, wrong) => {
    await withEditor(async (editor) => {
      const id = await idOf(editor, 'Turn off email notifications');
      const answer = await call(editor, '/api/save?locale=de', {
        method: 'POST',
        body: { id, ...wrong },
      });
      expect(answer.status).toBe(400);
      expect(JSON.parse(answer.body).message).toContain('The request is not valid');
      await expect(readFile(join(root, 'locales/de.json'), 'utf8')).rejects.toThrow();
    });
  });

  test('saves an approved translation over one that waited for review', async () => {
    await mkdir(join(root, 'locales'));
    await withEditor(async (editor) => {
      const id = await idOf(editor, 'Turn off email notifications');
      const path = join(root, 'locales/de.json');
      await writeFile(
        path,
        JSON.stringify({
          [id]: { source: 'Turn off email notifications', target: 'Aus', state: 'review' },
        }),
      );
      const saved = await call(editor, '/api/save?locale=de', {
        method: 'POST',
        body: { id, target: 'E-Mail-Benachrichtigungen ausschalten', approve: true },
      });
      expect(saved.status).toBe(200);
      expect(JSON.parse(await readFile(path, 'utf8'))[id]).toEqual({
        source: 'Turn off email notifications',
        target: 'E-Mail-Benachrichtigungen ausschalten',
        state: 'accepted',
      });
    });
  });
});

test('the editor saves a text without a glossary word for later, but does not approve it', async () => {
  const setup = blankTranslation({
    sourceLocale: 'en',
    locales: ['en', 'de'],
    model,
    terms: { email: { de: 'E-Mail' } },
  });
  await mkdir(join(root, 'locales'));
  await withEditor(async (editor) => {
    const id = await idOf(editor, 'Turn off email notifications');
    const body = { id, target: 'Benachrichtigungen ausschalten' };
    const approved = await call(editor, '/api/save?locale=de', {
      method: 'POST',
      body: { ...body, approve: true },
    });
    expect(approved.status).toBe(422);
    expect(JSON.parse(approved.body).issues[0].code).toBe('term-missing');
    const later = await call(editor, '/api/save?locale=de', {
      method: 'POST',
      body: { ...body, approve: false },
    });
    expect(later.status).toBe(200);
    expect(JSON.parse(await readFile(join(root, 'locales/de.json'), 'utf8'))[id].state).toBe(
      'review',
    );
  }, setup);
});
