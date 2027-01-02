import { join, relative, resolve } from 'node:path';
import { Deferred, Effect, type Layer, Option, Ref, Schedule } from 'effect';
import { NO_LOCAL_MODEL } from '../build.ts';
import { checkTranslation } from '../check/check.ts';
import { type BlankTranslation, termsOf } from '../config.ts';
import { normalizePath } from '../locale-files.ts';
import type { LocaleEntry } from '../locales.ts';
import { readModels } from '../model.ts';
import type { FoundMessage } from '../transform/transform.ts';
import { type TranslateResult, translateMessages } from '../translate.ts';
import { add, remove } from './entries.ts';
import { fromThrown, isCliError, SetupProblem } from './errors.ts';
import { type ModelClientOptions, makeModelClient } from './model-client.ts';
import type { Scan } from './scan.ts';
import { diskLayer, LocaleFiles, Lock, Output, SourceScanner } from './services.ts';

const PARALLEL_LOCALES = 4;
/** Between two progress lines of a build. Short enough to show that it works, and few lines in a CI log. */
const PROGRESS_EVERY = '15 seconds';
/** On a terminal, a local model reports every 20th text and the last one. */
const PROGRESS_TEXTS = 20;
const DEFAULT_CLIENT: ModelClientOptions = { permits: 6, timeout: '90 seconds', retries: 2 };

export type Log = (line: string) => void;
type Setup = BlankTranslation<string>;

/** What a command works on. */
export type CommandInput = {
  readonly root: string;
  readonly config: Setup;
  /** Only these languages. */
  readonly locales?: readonly string[];
  /** Also delete translations whose source text is no longer in the code. */
  readonly prune?: boolean;
  /** Report what would change, and change nothing. */
  readonly dryRun?: boolean;
  /** Use only the models that run on this computer. The build sets it, so a build costs nothing. */
  readonly localOnly?: boolean;
  /** Seconds after which `translate` stops, reports what is missing and succeeds with false. */
  readonly timeLimit?: number;
  /** Retries, timeout and parallel calls for the model. Tests make them fast. */
  readonly client?: Partial<ModelClientOptions>;
};

/** For the Promise functions below: the same input, and a function that receives each line. */
export type CommandOptions = CommandInput & { readonly log: Log };

export const REVIEW_HINT = 'Approve or reject the texts to review: npx blank-translation review';

// ---- translate ----

/**
 * Translates what is new and saves each batch as it finishes. Succeeds with false when a text could not be
 * translated. Fails once, with no text listed, when the model cannot work at all, such as with a wrong key.
 */
export const translate = Effect.fn('translate')(function* (input: CommandInput) {
  const { root, config } = input;
  const out = yield* Output;
  // Checked first, so that a wrong --locale changes nothing.
  const waiting = yield* targetLocales(input);
  const models = readModels(config.model).filter(
    (model) => !input.localOnly || model.runsOn === 'computer',
  );
  // Before the scan: every build of an app with only a hosted model ends here.
  if (!models.length && !input.dryRun) {
    yield* out.line(NO_LOCAL_MODEL);
    return true;
  }
  const { messages, warnings } = yield* (yield* SourceScanner).scan(root, config.include);
  if (warnings.length) yield* out.line(warnings.map((w) => `warning  ${w}`).join('\n'));
  if (!messages.size) yield* out.line(NO_TEXT);
  if (input.dryRun) return yield* planTranslation(waiting, messages, input);

  const files = yield* LocaleFiles;
  const directory = join(root, config.directory);
  yield* files.makeDirectory(directory);
  return yield* Effect.scoped(
    Effect.gen(function* () {
      yield* (yield* Lock).hold(directory);
      yield* prepareLocales(root, config);
      const client = yield* makeModelClient(models, {
        ...DEFAULT_CLIENT,
        ...(config.concurrency ? { permits: config.concurrency } : {}),
        ...input.client,
      });
      // The models before the one that failed go on, which can take minutes. Say at once what is wrong.
      yield* Deferred.await(client.fatal).pipe(
        Effect.catchTag('ModelFatal', ({ message }) =>
          Effect.when(
            out.line(`A model stopped, and the ones before it go on: ${message}`),
            client.goesOn,
          ),
        ),
        Effect.forkScoped,
      );
      const work = yield* Effect.forEach(waiting, (locale) => findWork(locale, messages, input));
      const saved = yield* Ref.make<Saved>(new Map());
      const counts = Ref.get(saved).pipe(Effect.map((now) => countsOf(work, now)));
      const total = work.reduce((sum, { missing }) => sum + missing.length, 0);
      // A build takes minutes with a local model, and its log is not a terminal.
      if (input.localOnly && total) {
        const limit = input.timeLimit ? `, for up to ${input.timeLimit} seconds` : '';
        const each = work
          .filter((w) => w.missing.length)
          .map((w) => `${w.locale} ${w.missing.length}`);
        yield* out.line(
          `Translating ${total} ${total === 1 ? 'text' : 'texts'} on this computer${limit}: ${each.join(', ')}`,
        );
        yield* counts.pipe(
          Effect.flatMap((text) => out.line(`Saved so far: ${text}`)),
          Effect.delay(PROGRESS_EVERY),
          Effect.repeat(Schedule.forever),
          Effect.forkScoped,
        );
      }
      const all = Effect.forEach(
        work,
        (one) => translateLocale(one, messages, input, client, saved),
        { concurrency: PARALLEL_LOCALES },
      );
      const finished = yield* (
        input.timeLimit
          ? Effect.timeoutOption(all, `${input.timeLimit} seconds`)
          : Effect.asSome(all)
      ).pipe(
        Effect.onInterrupt(() =>
          total ? Effect.flatMap(counts, (text) => out.line(`Saved: ${text}`)) : Effect.void,
        ),
      );
      if (Option.isNone(finished)) {
        yield* out.line(
          `Stopped after ${input.timeLimit} seconds. Saved: ${yield* counts}\n` +
            'Texts without a translation show the source text. The next build continues, or run: npx blank-translation translate',
        );
        return false;
      }
      const done = finished.value;
      // One sentence for the whole run, instead of the same error under every text.
      if (yield* Deferred.isDone(client.fatal)) return yield* Deferred.await(client.fatal);
      if (done.some((d) => d.review)) yield* out.line(REVIEW_HINT);
      return done.every((d) => d.complete);
    }),
  );
});

/** `translate --dry-run`: what is new and what is unused, without a model call or a write. */
const planTranslation = Effect.fn('planTranslation')(function* (
  locales: readonly string[],
  messages: Scan['messages'],
  input: CommandInput,
) {
  const out = yield* Output;
  const files = yield* LocaleFiles;
  for (const locale of locales) {
    const entries = yield* files.read(localePath(input, locale));
    const missing = [...messages.values()].filter((message) => !Object.hasOwn(entries, message.id));
    const unused = Object.keys(entries).filter((id) => !messages.has(id));
    const parts = [
      missing.length ? `${missing.length} to translate` : 'nothing new',
      ...(unused.length ? [`${unused.length} unused${input.prune ? ' to delete' : ''}`] : []),
    ];
    yield* out.line(
      [
        `${locale.padEnd(7)}  ${parts.join(', ')}`,
        ...missing.map((message) => `  new      ${message.places[0]}  ${message.source}`),
        ...(input.prune ? unused.map((id) => `  delete   "${id}"  ${entries[id]?.source}`) : []),
      ].join('\n'),
    );
  }
  yield* out.line('Dry run: no model was called and no file was changed.');
  return true;
});

type ModelClient = Effect.Success<ReturnType<typeof makeModelClient>>;

/** What one language needs: the texts without an entry, and the entries without a text. */
type Work = {
  readonly locale: string;
  readonly missing: readonly FoundMessage[];
  readonly unused: readonly string[];
};
/** How many texts of this run are in each language's file. */
type Saved = ReadonlyMap<string, number>;

/** Such as "pl 60/60, ja 25/65". A language with nothing to translate is left out. */
const countsOf = (work: readonly Work[], saved: Saved): string =>
  work
    .filter(({ missing }) => missing.length)
    .map(({ locale, missing }) => `${locale} ${saved.get(locale) ?? 0}/${missing.length}`)
    .join(', ');

const findWork = Effect.fn('findWork')(function* (
  locale: string,
  messages: Scan['messages'],
  input: CommandInput,
) {
  const entries = yield* (yield* LocaleFiles).read(localePath(input, locale));
  const work: Work = {
    locale,
    missing: [...messages.values()].filter((message) => !Object.hasOwn(entries, message.id)),
    unused: Object.keys(entries).filter((id) => !messages.has(id)),
  };
  return work;
});

const translateLocale = Effect.fn('translateLocale')(function* (
  { locale, missing, unused }: Work,
  messages: Scan['messages'],
  input: CommandInput,
  client: ModelClient,
  saved: Ref.Ref<Saved>,
) {
  const { config, prune } = input;
  const files = yield* LocaleFiles;
  const out = yield* Output;
  const path = localePath(input, locale);
  // A build runs only the local models. What they leave out must stay missing, or the next
  // `translate` would not send it to the hosted model.
  const laterModel =
    input.localOnly === true && readModels(config.model).at(-1)?.runsOn === 'service';
  if (prune && unused.length) yield* files.edit(path, remove(unused));

  // The loop in translate.ts is plain code, so it saves each batch through a plain function.
  const run = Effect.runPromiseWith(yield* Effect.context<LocaleFiles | Output>());
  let finished = 0;
  const results: TranslateResult[] = yield* Effect.tryPromise({
    try: (signal) =>
      translateMessages({
        models: client.models(signal),
        laterModel,
        from: config.sourceLocale,
        to: locale,
        ...(config.instructions ? { instructions: config.instructions } : {}),
        ...termsOf(config, locale),
        ...(config.meaning ? { meaning: config.meaning } : {}),
        messages: missing.map((m) => ({ id: m.id, source: m.source, context: modelContext(m) })),
        // Saved after each batch, so an interrupted run does not pay twice.
        onBatch: (batch) => {
          const added: Record<string, LocaleEntry> = {};
          for (const result of batch) {
            const source = messages.get(result.id)?.source;
            if (result.status === 'failed' || source === undefined) continue;
            added[result.id] = { source, target: result.target, state: result.status };
          }
          const before = finished;
          finished += batch.length;
          const count = Object.keys(added).length;
          const show =
            finished === missing.length ||
            Math.floor(before / PROGRESS_TEXTS) < Math.floor(finished / PROGRESS_TEXTS);
          return run(
            Effect.gen(function* () {
              if (count) {
                yield* files.edit(path, add(added));
                yield* Ref.update(saved, (now) =>
                  new Map(now).set(locale, (now.get(locale) ?? 0) + count),
                );
              }
              if (show) yield* out.progress(`${locale}  ${finished}/${missing.length}`);
            }),
          );
        },
      }),
    catch: (error) => (isCliError(error) ? error : fromThrown(error)),
  });

  const failed = results.some((r) => r.status === 'failed');
  const count = (status: TranslateResult['status']) =>
    results.filter((r) => r.status === status).length;
  // A fatal model error is reported once by translate, not under every text.
  if (Deferred.isDoneUnsafe(client.fatal)) return { complete: false, review: false };

  const parts = [
    missing.length === 0 ? 'nothing new' : `${count('accepted')} translated`,
    ...(count('review') ? [`${count('review')} to review`] : []),
    ...(count('failed') ? [`${count('failed')} failed`] : []),
    ...(unused.length
      ? [`${unused.length} unused${prune ? ' and deleted' : ', delete with --prune'}`]
      : []),
  ];
  const lines = [`${locale.padEnd(7)}  ${parts.join(', ')}`];
  // A reason that is the same for many texts, such as a server error, is printed once.
  const failures = new Map<string, string[]>();
  for (const result of results) {
    const message = messages.get(result.id);
    if (result.status === 'accepted' || !message) continue;
    const place = `${message.places[0]}  ${message.source}`;
    if (result.status === 'failed' && result.issues.length === 0) {
      // In a build, the local model leaves out what it would get wrong, such as text with an element.
      const reason =
        input.localOnly && result.reason === 'the model gave no answer'
          ? 'the local model leaves this text out. Run npx blank-translation translate, which can use a hosted model'
          : result.reason;
      failures.set(reason, [...(failures.get(reason) ?? []), place]);
      continue;
    }
    lines.push(`  ${result.status.padEnd(7)}${place}`);
    if (result.status === 'failed') lines.push(`         ${result.reason}`);
    for (const issue of result.issues) lines.push(`         ${issue.code}: ${issue.detail}`);
  }
  for (const [reason, places] of failures) {
    lines.push(
      `  failed   ${places.length === 1 ? '1 text' : `${places.length} texts`}: ${reason}`,
    );
    for (const place of places) lines.push(`           ${place}`);
  }
  yield* out.line(lines.join('\n'));
  return { complete: !failed, review: count('review') > 0 };
});

// ---- find ----

const HOW_TO_WRAP = {
  element: 'Text in elements. Put it in <T>:',
  attribute: "Text in attributes. Use t('...') from useT():",
  string: "Strings that look like text. Use t('...') if people see them:",
} as const;

/** Lists the text in the code that is not in `<T>` or `t()` yet. Changes nothing and calls no model. */
export const find = Effect.fn('find')(function* ({
  root,
  config,
  path = '',
}: Pick<CommandInput, 'root' | 'config'> & {
  /** Only this file or folder. */
  readonly path?: string;
}) {
  const out = yield* Output;
  const files = yield* (yield* SourceScanner).unwrapped(root, config.include);
  const only = normalizePath(relative(root, resolve(root, path)));
  const all = [...files]
    .filter(([file]) => !only || file === only || file.startsWith(`${only}/`))
    .flatMap(([file, found]) => found.map((one) => ({ file, ...one })));
  for (const kind of ['element', 'attribute', 'string'] as const) {
    const places = all.filter((one) => one.kind === kind);
    if (!places.length) continue;
    const lines = places.map(({ file, line, code }) => `  ${file}:${line}  ${code}`);
    yield* out.line([HOW_TO_WRAP[kind], ...lines, ''].join('\n'));
  }
  yield* out.line(
    all.length
      ? `${all.length} ${all.length === 1 ? 'place is' : 'places are'} not wrapped. <T> and useT come from blank-translation/react. An element with translate="no" is left out.`
      : 'All the text that was found is in <T> or t().',
  );
  return true;
});

/** For an app without a single message, where "nothing new" would hide that nothing is set up. */
const NO_TEXT =
  'No <T> or t() from blank-translation in your code, so there is nothing to translate. List the text to wrap: npx blank-translation find';

// ---- check ----

/**
 * Fails when a language misses a text, a file has a broken translation, or an accepted translation
 * lacks a word of the glossary, which can happen when the glossary changes. Also fails when the code has no
 * text at all, because a check of nothing would look like a pass. Calls no model.
 */
export const check = Effect.fn('check')(function* (input: CommandInput) {
  const { root, config } = input;
  const out = yield* Output;
  const files = yield* LocaleFiles;
  const locales = yield* targetLocales(input);
  const { messages, warnings } = yield* (yield* SourceScanner).scan(root, config.include);
  if (warnings.length) yield* out.line(warnings.map((w) => `warning  ${w}`).join('\n'));
  if (!messages.size) {
    yield* out.line(NO_TEXT);
    return false;
  }
  let passed = true;
  let review = false;
  for (const locale of locales) {
    const entries = yield* files.read(localePath(input, locale));
    const lines: string[] = [];
    let problems = 0;
    let waiting = 0;
    for (const message of messages.values()) {
      const entry = Object.hasOwn(entries, message.id) ? entries[message.id] : undefined;
      if (!entry) {
        problems++;
        lines.push(`  missing  ${message.places[0]}  ${message.source}`);
        continue;
      }
      if (entry.state === 'review') waiting++;
      const { verdict, issues } = checkTranslation({
        source: message.source,
        target: entry.target,
        locale,
        sourceLocale: config.sourceLocale,
        context: modelContext(message),
        ...termsOf(config, locale),
      });
      // A text for review may lack a glossary word: a person fixes it before approving.
      const glossary = entry.state === 'accepted' && issues.some((i) => i.code === 'term-missing');
      if (verdict !== 'reject' && !glossary) continue;
      problems++;
      lines.push(`  broken   ${locale}.json "${message.id}"  ${entry.target}`);
      for (const issue of issues) lines.push(`           ${issue.code}: ${issue.detail}`);
    }
    if (problems) passed = false;
    review ||= waiting > 0;
    const toReview = waiting ? `, ${waiting} to review` : '';
    lines.push(
      `${locale.padEnd(7)}  ${problems ? `${problems} problems` : `${messages.size} texts are fine`}${toReview}`,
    );
    yield* out.line(lines.join('\n'));
  }
  if (review) yield* out.line(REVIEW_HINT);
  return passed;
});

// ---- shared ----

/** The locale file of every language, and the generated index that imports them. */
export const prepareLocales = Effect.fn('prepareLocales')(function* (root: string, config: Setup) {
  const files = yield* LocaleFiles;
  const directory = join(root, config.directory);
  yield* files.makeDirectory(directory);
  // The index imports the file of every language, so each one must exist, also with --locale.
  for (const locale of config.locales) {
    if (locale !== config.sourceLocale)
      yield* files.edit(join(directory, `${locale}.json`), add({}));
  }
  yield* files.write(join(directory, 'index.ts'), indexSource(config));
});

export const localePath = (
  { root, config }: Pick<CommandInput, 'root' | 'config'>,
  locale: string,
): string => join(root, config.directory, `${locale}.json`);

/** The languages to work on: every target, or the ones `--locale` names. */
export function targetLocales({
  config,
  locales,
}: Pick<CommandInput, 'config' | 'locales'>): Effect.Effect<string[], SetupProblem> {
  const targets = config.locales.filter((locale) => locale !== config.sourceLocale);
  const unknown = locales?.find((locale) => !targets.includes(locale));
  if (unknown !== undefined) {
    return Effect.fail(
      new SetupProblem({ message: `"${unknown}" is not one of: ${targets.join(', ')}` }),
    );
  }
  return Effect.succeed(locales?.length ? targets.filter((l) => locales.includes(l)) : targets);
}

/** What the model gets to know about a text besides the text. */
export function modelContext({ context, elements, file }: FoundMessage): string {
  return [
    ...(context ? [context] : []),
    ...elements.map((name, index) => `x${index} is <${name}>`),
    `used in ${file}`,
  ].join('; ');
}

function indexSource({ sourceLocale, locales }: Setup): string {
  const keyOf = (locale: string) => (/^\w+$/.test(locale) ? locale : `'${locale}'`);
  const loaders = locales
    .filter((locale) => locale !== sourceLocale)
    .map((locale) => `  ${keyOf(locale)}: () => import('./${locale}.json'),\n`);
  return `// Written by \`blank-translation translate\` from your setup file. Commit it, but do not edit it.
import { defineLocales } from 'blank-translation';

export const locales = defineLocales('${sourceLocale}', {
${loaders.join('')}});

// Gives useLocale() and getLocale() the type of your languages.
declare module 'blank-translation' {
  interface AppLocales {
${locales.map((locale) => `    ${keyOf(locale)}: true;\n`).join('')}  }
}
`;
}

// ---- Promise functions, for tests and for calling a command from code ----

type Services = Layer.Success<ReturnType<typeof diskLayer>>;

/** Runs a command on the real disk. A failure rejects with an Error that has the message a person sees. */
export const runWithLog = <A, E extends { readonly message: string }>(
  program: Effect.Effect<A, E, Services>,
  log: Log,
): Promise<A> =>
  Effect.runPromise(
    program.pipe(
      Effect.mapError((error) => Object.assign(new Error(error.message), { cause: error })),
      Effect.provide(diskLayer(log)),
    ),
  );

/** Translates what is new. Resolves to false when a text could not be translated. */
export const translateCommand = (options: CommandOptions): Promise<boolean> =>
  runWithLog(translate(options), options.log);

/** Resolves to false when a translation is missing or broken. */
export const checkCommand = (options: CommandOptions): Promise<boolean> =>
  runWithLog(check(options), options.log);
