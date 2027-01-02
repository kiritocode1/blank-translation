import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { Effect, Result } from 'effect';
import { checkTranslation, type Issue } from '../check/check.ts';
import { formsInOrder } from '../check/plural.ts';
import { termsOf } from '../config.ts';
import { isLoopback, TOKEN_ENV } from '../dev.ts';
import { type ChoiceKind, type MessageNode, parseMessage, printMessage } from '../message.ts';
import type { FoundMessage } from '../transform/transform.ts';
import { type CommandInput, localePath, modelContext, targetLocales } from './commands.ts';
import { set } from './entries.ts';
import { FileFailed, isCliError } from './errors.ts';
import { EditRequest, fromJson } from './schemas.ts';
import { LocaleFiles, Lock, Output, SourceScanner } from './services.ts';

/**
 * The fields a person edits for one text. A message that is one plural or select gets a field per
 * case, so nobody has to write `{count, plural, ...}` by hand. Anything else is one field.
 */
export type Fields =
  | { readonly kind: 'text'; readonly value: string }
  | {
      readonly kind: 'choice';
      readonly name: string;
      readonly choice: ChoiceKind;
      /** `source` is what the source says in that case, for the number in the label. */
      readonly cases: readonly { key: string; label: string; source: string; value: string }[];
    };

/** What a person sends back: the whole message, or one text per case. */
export type Edit = Pick<EditRequest, 'target' | 'cases'>;

type Choice = MessageNode & { type: 'choice' };

const only = (nodes: readonly MessageNode[]): Choice | undefined => {
  const [first] = nodes;
  return nodes.length === 1 && first?.type === 'choice' ? first : undefined;
};

/** The fields for a source text and its translation, in the target language. */
export function fieldsFor(
  source: string,
  target: string | undefined,
  locale: string,
  sourceLocale = 'en',
): Fields {
  const choice = only(parseMessage(source));
  if (!choice) return { kind: 'text', value: target ?? '' };
  let translated: Choice | undefined;
  try {
    translated = target === undefined ? undefined : only(parseMessage(target));
  } catch {
    translated = undefined;
  }
  // Japanese "{n}個のファイル" has no plural. It stays one field, as it was written.
  if (target !== undefined && (!translated || translated.name !== choice.name)) {
    return { kind: 'text', value: target };
  }
  const keys =
    choice.kind === 'select'
      ? Object.keys(choice.cases)
      : [
          // Exact cases of the source and of the translation: German can add "=2" that English lacks.
          ...new Set(
            [...Object.keys(choice.cases), ...Object.keys(translated?.cases ?? {})].filter((key) =>
              key.startsWith('='),
            ),
          ),
          ...formsInOrder(rulesOf(locale, choice.kind)),
        ];
  const inPlural = choice.kind !== 'select';
  return {
    kind: 'choice',
    name: choice.name,
    choice: choice.kind,
    cases: keys.map((key) => {
      const content = translated?.cases[key];
      const examples = key.startsWith('=')
        ? [Number(key.slice(1))]
        : examplesOf(key, choice.kind, locale);
      return {
        key,
        label: caseLabel(key, choice.kind, examples),
        source: printMessage(sourceCase(choice, key, examples[0], sourceLocale), inPlural),
        value: content ? printMessage(content, inPlural) : '',
      };
    }),
  };
}

const rulesOf = (locale: string, kind: ChoiceKind) =>
  new Intl.PluralRules(locale, { type: kind === 'plural' ? 'cardinal' : 'ordinal' });

/** Up to three numbers that a plural form is for, such as 2, 3, 4 for Polish "few". */
function examplesOf(key: string, kind: ChoiceKind, locale: string): number[] {
  if (kind === 'select') return [];
  const rules = rulesOf(locale, kind);
  const examples: number[] = [];
  for (let n = 0; n <= 200 && examples.length < 3; n++)
    if (rules.select(n) === key) examples.push(n);
  if (!examples.length && rules.select(1.5) === key) examples.push(1.5);
  return examples;
}

/** "one: 1, 21, 31" says which numbers a plural form is for. */
function caseLabel(key: string, kind: ChoiceKind, examples: readonly number[]): string {
  if (key.startsWith('=')) return `exactly ${key.slice(1)}`;
  if (kind === 'select') return key === 'other' ? 'any other value' : key;
  return examples.length ? `${key}: ${examples.join(', ')}` : key;
}

/** What the source shows for the case: Polish "few" is 2, which English writes as "other". */
function sourceCase(
  choice: Choice,
  key: string,
  example: number | undefined,
  sourceLocale: string,
): readonly MessageNode[] {
  const { cases } = choice;
  if (choice.kind === 'select' || key.startsWith('=') || example === undefined) {
    return cases[key] ?? cases.other ?? [];
  }
  return (
    cases[`=${example}`] ??
    cases[rulesOf(sourceLocale, choice.kind).select(example)] ??
    cases.other ??
    []
  );
}

/** The message that an edit stands for. Malformed input becomes a message the checker rejects. */
export function targetOf(fields: Fields, edit: Edit): string {
  if (fields.kind === 'text' || edit.cases === undefined) return edit.target ?? '';
  const cases = fields.cases.map(({ key }) => `${key} {${edit.cases?.[key] ?? ''}}`).join(' ');
  return `{${fields.name}, ${fields.choice}, ${cases}}`;
}

/** Plain names for the elements a tag stands for, so a person knows what `<x0>` is. */
export function elementLabel(name: string): string {
  const known: Record<string, string> = {
    a: 'link',
    Link: 'link',
    strong: 'bold',
    b: 'bold',
    em: 'italic',
    i: 'italic',
    code: 'code',
    kbd: 'key',
    br: 'line break',
    mark: 'highlight',
  };
  return known[name] ?? name;
}

// Scripts written from right to left. The script decides, not the language: az-Arab is, az is not.
const RTL_SCRIPTS = new Set([
  'Arab',
  'Hebr',
  'Syrc',
  'Thaa',
  'Nkoo',
  'Adlm',
  'Rohg',
  'Mand',
  'Samr',
  'Mend',
  'Yezi',
]);

/** The direction of a locale, from Intl where the runtime has it, else from its likely script. */
export function direction(locale: string): 'rtl' | 'ltr' {
  try {
    const tag = new Intl.Locale(locale) as Intl.Locale & {
      getTextInfo?: () => { direction?: string };
      textInfo?: { direction?: string };
    };
    const told = tag.getTextInfo?.().direction ?? tag.textInfo?.direction;
    if (told === 'rtl' || told === 'ltr') return told;
    const script = tag.maximize().script;
    return script && RTL_SCRIPTS.has(script) ? 'rtl' : 'ltr';
  } catch {
    return 'ltr';
  }
}

type Text = FoundMessage & { readonly places: readonly string[] };

export type EditorOptions = CommandInput & {
  readonly port?: number;
  readonly host?: string;
};

export type Editor = { readonly url: string; readonly token: string };

const MAX_BODY = 256 * 1024;

/**
 * Serves the editor on this computer until the scope closes. Only a browser that has the token from
 * the printed link can read or change files, and only through a host name of this computer, so a
 * web page that resolves its own name to 127.0.0.1 gets nothing.
 */
export const startEditor = Effect.fn('startEditor')(function* (input: EditorOptions) {
  const { root, config } = input;
  const files = yield* LocaleFiles;
  const lock = yield* Lock;
  const scanner = yield* SourceScanner;
  const locales = yield* targetLocales(input);
  const run = Effect.runPromise;
  // The Next.js plugin chooses the token, because it gives the page the address before the editor runs.
  const token = process.env[TOKEN_ENV] || randomBytes(24).toString('base64url');
  const textsOf = async (): Promise<Map<string, Text>> => {
    const { messages } = await run(scanner.scan(root, config.include));
    return new Map(messages);
  };

  const state = async (locale: string) => {
    const texts = await textsOf();
    const entries = await run(files.read(localePath(input, locale)));
    return {
      sourceLocale: config.sourceLocale,
      locales,
      locale,
      direction: direction(locale),
      texts: [...texts.values()].map((text) => {
        const entry = Object.hasOwn(entries, text.id) ? entries[text.id] : undefined;
        let issues: readonly Issue[] = [];
        if (entry) issues = check(text, entry.target, locale).issues;
        return {
          id: text.id,
          source: text.source,
          ...(text.context ? { context: text.context } : {}),
          places: text.places,
          elements: text.elements.map((name, id) => ({ id, name, label: elementLabel(name) })),
          state: entry?.state ?? 'missing',
          issues,
          fields: fieldsFor(text.source, entry?.target, locale, config.sourceLocale),
        };
      }),
    };
  };

  const check = (text: Text, target: string, locale: string) =>
    checkTranslation({
      source: text.source,
      target,
      locale,
      sourceLocale: config.sourceLocale,
      context: modelContext(text),
      ...termsOf(config, locale),
    });

  const save = async (locale: string, id: string, edit: Edit, approve: boolean) => {
    const text = (await textsOf()).get(id);
    if (!text) return { status: 404, body: { message: 'This text is no longer in the code.' } };
    const entries = await run(files.read(localePath(input, locale)));
    const current = Object.hasOwn(entries, id) ? entries[id]?.target : undefined;
    const target = targetOf(fieldsFor(text.source, current, locale, config.sourceLocale), edit);
    const result = check(text, target, locale);
    if (result.verdict === 'reject') return { status: 422, body: { target, ...result } };
    // Approving is the person's decision, so a text with notes to review can be approved. A missing
    // glossary word is not a note but a rule, which check enforces on every approved text.
    const missing = result.issues.filter((issue) => issue.code === 'term-missing');
    if (approve && missing.length)
      return { status: 422, body: { target, verdict: 'reject', issues: missing } };
    const entry = { source: text.source, target, state: approve ? 'accepted' : 'review' } as const;
    const directory = join(root, config.directory);
    await run(
      Effect.scoped(
        Effect.andThen(
          lock.hold(directory),
          files.edit(localePath(input, locale), set({ [id]: entry })),
        ),
      ),
    );
    return { status: 200, body: { target, ...result, state: entry.state } };
  };

  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    const origin = request.headers.origin;
    // In Next.js the page, such as localhost:3000, calls 127.0.0.1 directly: a cross-origin request.
    // Only a local origin may read the answers.
    const cors: Record<string, string> =
      origin !== undefined && isLocalOrigin(origin)
        ? { 'access-control-allow-origin': origin, vary: 'Origin' }
        : {};
    const send = (status: number, body: unknown) => {
      response.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        ...cors,
      });
      response.end(JSON.stringify(body));
    };
    const host = request.headers.host ?? '';
    if (!isLocalHost(host)) return send(403, { message: 'Only this computer can use the editor.' });
    // A dev server that listens on the network passes on requests from other machines too. It names
    // their address in x-forwarded-for, and only this computer may edit.
    const forwarded = String(request.headers['x-forwarded-for'] ?? '');
    const remote = request.socket.remoteAddress ?? '';
    if (
      !isLoopback(remote) ||
      forwarded.split(',').some((a) => a.trim() && !isLoopback(a.trim()))
    ) {
      return send(403, { message: 'Only this computer can use the editor.' });
    }
    if (request.method === 'OPTIONS') {
      if (!cors['access-control-allow-origin'])
        return send(403, { message: 'Requests from another site are refused.' });
      response.writeHead(204, {
        ...cors,
        'access-control-allow-methods': 'GET, POST',
        'access-control-allow-headers': 'content-type, x-editor-token',
        'access-control-max-age': '600',
        ...(request.headers['access-control-request-private-network']
          ? { 'access-control-allow-private-network': 'true' }
          : {}),
      });
      response.end();
      return;
    }
    const url = new URL(request.url ?? '/', `http://${host}`);
    // The app's dev server passes requests on with the token as the first part of the path, because
    // a Next.js rewrite cannot add a header. The browser never sees it.
    let path = url.pathname;
    let allowed = request.headers['x-editor-token'] === token;
    if (path.startsWith(`/${token}/`)) {
      allowed = true;
      path = path.slice(token.length + 1);
    }
    if (!path.startsWith('/api/')) {
      return send(404, {
        message: 'Add <TranslationEditor /> from blank-translation/editor to your app.',
      });
    }
    if (!allowed) return send(401, { message: 'The editor token is missing or wrong.' });
    // A page on another site may send requests to localhost. It cannot read the answers, set a JSON
    // body, or claim a local origin, so these three checks keep it from changing a file.
    if (origin !== undefined && !isLocalOrigin(origin)) {
      return send(403, { message: 'Requests from another site are refused.' });
    }
    // A local page calling 127.0.0.1 is cross-site too, but it says where it comes from.
    if (request.headers['sec-fetch-site'] === 'cross-site' && origin === undefined) {
      return send(403, { message: 'Requests from another site are refused.' });
    }
    if (
      request.method === 'POST' &&
      !String(request.headers['content-type']).startsWith('application/json')
    ) {
      return send(415, { message: 'Send JSON.' });
    }
    // The page asks without a language at first, and gets the first one.
    const locale = url.searchParams.get('locale') || locales[0] || '';
    if (!locales.includes(locale))
      return send(400, { message: `"${locale}" is not a language of this app.` });
    try {
      if (request.method === 'GET' && path === '/api/state') return send(200, await state(locale));
      if (request.method !== 'POST') return send(405, { message: 'Use POST.' });
      const text = await readText(request);
      if (text === null) return send(413, { message: 'The request is too large.' });
      const read = readEdit(text);
      if (Result.isFailure(read))
        return send(400, { message: `The request is not valid: ${read.failure}` });
      const body = read.success;
      if (path === '/api/check') {
        const found = (await textsOf()).get(body.id);
        if (!found) return send(404, { message: 'This text is no longer in the code.' });
        const entries = await run(files.read(localePath(input, locale)));
        const current = Object.hasOwn(entries, body.id) ? entries[body.id]?.target : undefined;
        const target = targetOf(
          fieldsFor(found.source, current, locale, config.sourceLocale),
          body,
        );
        return send(200, { target, ...check(found, target, locale) });
      }
      if (path === '/api/save') {
        const { status, body: answer } = await save(locale, body.id, body, body.approve === true);
        return send(status, answer);
      }
      return send(404, { message: 'Not found.' });
    } catch (error) {
      const message = isCliError(error) ? error.message : (error as Error).message;
      const status = isCliError(error) && error._tag === 'LockHeld' ? 409 : 500;
      return send(status, { message });
    }
  };

  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      if (!response.headersSent) response.writeHead(500);
      response.end(JSON.stringify({ message: String(error) }));
    });
  });
  const address = yield* Effect.acquireRelease(
    Effect.callback<AddressInfo, FileFailed>((resume) => {
      server.once('error', (error) =>
        resume(Effect.fail(new FileFailed({ message: error.message }))),
      );
      server.listen(input.port ?? 0, input.host ?? '127.0.0.1', () =>
        resume(Effect.succeed(server.address() as AddressInfo)),
      );
    }),
    () => Effect.promise(() => closeServer(server)),
  );
  const shown = address.family === 'IPv6' ? `[${address.address}]` : address.address;
  // Behind portless, the named address is the one to open.
  const base = process.env.PORTLESS_URL?.replace(/\/$/, '') ?? `http://${shown}:${address.port}`;
  return { url: `${base}/#token=${token}`, token } satisfies Editor;
});

/** `blank-translation edit`: serves the editor until Ctrl+C. */
export const edit = Effect.fn('edit')(function* (input: EditorOptions) {
  const out = yield* Output;
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const { url } = yield* startEditor(input);
      yield* out.line(`Editor: ${url}\nOpen it in your browser. Ctrl+C stops it.`);
      return yield* Effect.never;
    }),
  );
});

function isLocalOrigin(origin: string): boolean {
  try {
    return isLocalHost(new URL(origin).host);
  } catch {
    return false;
  }
}

/** 127.0.0.1, localhost or a name under .localhost, such as the one portless gives. */
function isLocalHost(host: string): boolean {
  const name = host.replace(/:\d+$/, '').toLowerCase();
  return (
    name === '127.0.0.1' || name === '[::1]' || name === 'localhost' || name.endsWith('.localhost')
  );
}

const readEdit = fromJson(EditRequest);

/** The body of a request, or null when it is larger than any text. */
async function readText(request: IncomingMessage): Promise<string | null> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });
}
