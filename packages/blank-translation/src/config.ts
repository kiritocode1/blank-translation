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

/** Your setup, in one typed place. Export it from `translation.ts`. */
export function blankTranslation<const Locale extends string>(
  config: Config<Locale>,
): BlankTranslation<Locale> {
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
  const fail = (why: string): never => {
    throw new BlankTranslationError('invalid-config', why);
  };
  if (!locales.includes(sourceLocale))
    fail(`locales must include the source locale "${sourceLocale}"`);
  if (new Set(locales).size !== locales.length) fail('locales has the same locale twice');
  const models: readonly unknown[] = Array.isArray(model) ? model : [model];
  if (!models.length) fail('model is an empty list');
  for (const problem of models.map(modelProblem)) if (problem) fail(problem);
  if (concurrency !== undefined && !(Number.isInteger(concurrency) && concurrency > 0))
    fail('concurrency must be a whole number above 0');
  if (meaning !== undefined && typeof meaning !== 'function')
    fail('meaning must be a function, such as labseMeaning()');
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
