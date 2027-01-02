import type { Terms } from './check/terms.ts';
import { BlankTranslationError } from './errors.ts';
import { type Model, modelProblem, readModels, type SourceMessage } from './model.ts';
import {
  type MeaningCheck,
  type TranslateOptions,
  type TranslateResult,
  translateMessages,
} from './translate.ts';

export type Config<Locale extends string> = {
  /** The language your code is written in. */
  readonly sourceLocale: NoInfer<Locale>;
  /** Every language of your app, including the source language, as BCP 47 tags. */
  readonly locales: readonly Locale[];
  /**
   * `aiSdk(...)` from `blank-translation/ai-sdk`, `localModel()` from `blank-translation/local`, or
   * your own: a function for a hosted model, or an object that says what it reads and where it runs, such as
   * `{ reads: 'sentences', runsOn: 'service', translate }` for a translation API. Give a list to try them in order: `[localModel(), aiSdk('...')]` translates
   * what it can on this computer and sends the rest to the hosted model.
   */
  readonly model: Model | readonly Model[];
  /** Style rules for the model: tone, formality, words to keep in English. */
  readonly instructions?: string;
  /**
   * Words that must be translated one way, by source word and locale:
   * `{ withdraw: { de: 'widerruf', fr: ['rétract', 'renonc'] } }`. A hosted model gets the words in
   * its prompt. A translation of a text with the source word must contain one of the given words,
   * without case, so the stem "widerruf" covers "Widerruf" and "widerrufen". One without it goes to
   * the next model, or waits for review.
   */
  readonly terms?: Readonly<
    Record<string, Readonly<Partial<Record<NoInfer<Locale>, string | readonly string[]>>>>
  >;
  /** Folder for the translation files. Default: `locales`. */
  readonly directory?: string;
  /** More folders with source code, such as a shared package: `['../../packages/ui/src']`. */
  readonly include?: readonly string[];
  /** Model calls at the same time, over all languages together. Lower it for a strict rate limit. Default: 6. */
  readonly concurrency?: number;
  /**
   * `labseMeaning()` from `blank-translation/local`, or your own function: checks each accepted
   * translation's meaning, and one that fails waits for review. Off by default.
   */
  readonly meaning?: MeaningCheck;
};

export type BlankTranslation<Locale extends string> = {
  readonly sourceLocale: Locale;
  readonly locales: readonly Locale[];
  readonly directory: string;
  readonly include: readonly string[];
  readonly model: Model | readonly Model[];
  readonly instructions?: string;
  readonly concurrency?: number;
  readonly terms?: Config<Locale>['terms'];
  readonly meaning?: MeaningCheck;
  /** Translates messages from your source language and checks every answer. */
  translateMessages(input: {
    readonly to: Locale;
    readonly messages: readonly SourceMessage[];
    readonly onBatch?: TranslateOptions['onBatch'];
  }): Promise<TranslateResult[]>;
};

const text = (value: unknown) => (typeof value === 'string' ? undefined : 'must be text');
const texts = (value: unknown) =>
  Array.isArray(value) && value.every((one) => typeof one === 'string')
    ? undefined
    : 'must be a list of texts';

/**
 * What each option must be, for a setup file that no type check ran on. An option without a line here is a type
 * error. What the values must be together is checked in `blankTranslation`.
 */
const OPTIONS: {
  readonly [Name in keyof Config<string>]-?: (value: unknown) => string | undefined;
} = {
  sourceLocale: text,
  locales: texts,
  model: (value) => {
    const models: readonly unknown[] = Array.isArray(value) ? value : [value];
    return models.length
      ? models.map(modelProblem).find((problem) => problem !== undefined)
      : 'model is an empty list';
  },
  instructions: text,
  terms: (value) => {
    const byWord = typeof value === 'object' && value !== null && !Array.isArray(value);
    const lists = byWord ? Object.values(value) : [null];
    return lists.every((list) => typeof list === 'object' && list !== null)
      ? undefined
      : "must be such as { withdraw: { de: 'widerruf' } }";
  },
  directory: text,
  include: texts,
  concurrency: (value) =>
    Number.isInteger(value) && Number(value) > 0 ? undefined : 'must be a whole number above 0',
  meaning: (value) =>
    typeof value === 'function' ? undefined : 'must be a function, such as labseMeaning()',
};
const REQUIRED: ReadonlySet<string> = new Set(['sourceLocale', 'locales', 'model']);

/** Your setup, in one typed place. Export it from `translation.ts`. */
export function blankTranslation<const Locale extends string>(
  config: Config<Locale>,
): BlankTranslation<Locale> {
  const fail = (why: string): never => {
    throw new BlankTranslationError('invalid-config', why);
  };
  const given: Readonly<Record<string, unknown>> = config ?? {};
  for (const [name, problemOf] of Object.entries(OPTIONS)) {
    const value = given[name];
    if (value === undefined && !REQUIRED.has(name)) continue;
    const problem = problemOf(value);
    // A problem with a model is a sentence of its own.
    if (problem) fail(name === 'model' ? problem : `${name} ${problem}`);
  }
  const {
    locales,
    model,
    instructions,
    directory = 'locales',
    include = [],
    concurrency,
    meaning,
  } = config;
  const sourceLocale: Locale = config.sourceLocale;
  if (!locales.includes(sourceLocale))
    fail(`locales must include the source locale "${sourceLocale}"`);
  if (new Set(locales).size !== locales.length) fail('locales has the same locale twice');
  const terms = config.terms ?? {};
  for (const [term, byLocale] of Object.entries(terms)) {
    if (!term.trim()) fail('terms has an empty source word');
    for (const [locale, allowed] of Object.entries(byLocale ?? {})) {
      if (!locales.includes(locale as Locale))
        fail(`terms "${term}" names "${locale}", which is not in locales`);
      const words: readonly unknown[] = Array.isArray(allowed) ? allowed : [allowed];
      if (!words.length || words.some((word) => typeof word !== 'string' || !word.trim()))
        fail(`terms "${term}" for "${locale}" must be a word or a list of words`);
    }
  }
  for (const locale of locales) {
    let known = false;
    try {
      known = Intl.PluralRules.supportedLocalesOf(locale).length > 0;
    } catch {}
    if (!known)
      fail(`"${locale}" is not a locale this runtime knows. Use a BCP 47 tag such as "pt-BR"`);
  }
  return {
    sourceLocale,
    locales,
    directory,
    include,
    model,
    ...(instructions ? { instructions } : {}),
    ...(concurrency ? { concurrency } : {}),
    ...(config.terms ? { terms: config.terms } : {}),
    ...(meaning ? { meaning } : {}),
    translateMessages: ({ to, messages, onBatch }) =>
      translateMessages({
        models: readModels(model),
        from: sourceLocale,
        to,
        messages,
        ...(instructions ? { instructions } : {}),
        ...withTerms(termsFor(terms, to)),
        ...(onBatch ? { onBatch } : {}),
        ...(meaning ? { meaning } : {}),
      }),
  };
}

const withTerms = (terms: Terms | undefined): { terms?: Terms } => (terms ? { terms } : {});

/** The glossary words for one locale. */
function termsFor(terms: Config<string>['terms'], locale: string): Terms | undefined {
  const found = Object.entries(terms ?? {}).flatMap(([term, byLocale]) => {
    const allowed = byLocale?.[locale];
    return allowed === undefined ? [] : [[term, allowed] as const];
  });
  return found.length ? Object.fromEntries(found) : undefined;
}

/** `{ terms }` for a call, or nothing when the setup file has no terms for the locale. */
export function termsOf(config: BlankTranslation<string>, locale: string): { terms?: Terms } {
  return withTerms(termsFor(config.terms, locale));
}
