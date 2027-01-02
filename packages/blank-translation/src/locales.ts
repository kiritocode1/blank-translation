import { BlankTranslationError } from './errors.ts';

/**
 * The languages of your app, as keys. The generated `locales/index.ts` adds them, so that `useLocale()` is
 * `'en' | 'pl'` instead of any text. Keys, because two apps in one type check then add up and do not conflict.
 */
// biome-ignore lint/suspicious/noEmptyInterface: the app fills it
export interface AppLocales {}

/** One of your app's languages, or any text until `locales/index.ts` is generated. */
export type AppLocale = [keyof AppLocales] extends [never] ? string : keyof AppLocales;

/** One entry in `locales/<locale>.json`. Only `accepted` entries are shown in the app. */
export type LocaleEntry = {
  readonly source: string;
  readonly target: string;
  readonly state: 'accepted' | 'review';
};
export type LocaleFile = Readonly<Record<string, LocaleEntry>>;

/** What a page needs to show one language. Plain data, so a server can send it to the browser. */
export type Translations = {
  readonly locale: string;
  readonly sourceLocale: string;
  /** Message key to translated message. */
  readonly messages: Readonly<Record<string, string>>;
};

/** A locale file, or the smaller form that the Vite plugin puts in the browser bundle. */
type Loaded = Readonly<
  Record<string, { readonly target: string; readonly state: string } | string>
>;
type Loader = () => Promise<{ readonly default: Loaded }>;

export type Locales<Locale extends string> = {
  readonly sourceLocale: Locale;
  readonly locales: readonly Locale[];
  /** Narrows a value such as a route parameter to one of your locales. */
  has(locale: string | undefined): locale is Locale;
  /**
   * Loads one language. Takes a locale, or a list with the best one first, such as `navigator.languages`.
   * `de-AT` gives `de`, and `pt` gives `pt-BR`, when your app has only those. Anything else gives the source
   * language.
   */
  load(locale: string | readonly string[] | undefined): Promise<Translations>;
};

/** Used by the generated `locales/index.ts`. */
export function defineLocales<Source extends string, Target extends string>(
  sourceLocale: Source,
  loaders: Readonly<Record<Target, Loader>>,
): Locales<Source | Target> {
  type Locale = Source | Target;
  const loaded = new Map<string, Promise<Translations>>();
  const locales: readonly Locale[] = [sourceLocale, ...(Object.keys(loaders) as Target[])];
  const has = (locale: string | undefined): locale is Locale =>
    (locales as readonly (string | undefined)[]).includes(locale);

  const closest = (wanted: readonly string[]): Locale | undefined => {
    for (const one of wanted) {
      for (let tag = one; tag; tag = tag.slice(0, Math.max(0, tag.lastIndexOf('-'))))
        if (has(tag)) return tag;
      const regional = locales.find((locale) => locale.startsWith(`${one}-`));
      if (one && regional) return regional;
    }
    return undefined;
  };

  async function read(locale: Locale): Promise<Translations> {
    const messages: Record<string, string> = {};
    if (locale !== sourceLocale) {
      const file = await loaders[locale as Target]();
      for (const [key, entry] of Object.entries(file.default)) {
        if (typeof entry === 'string') messages[key] = entry;
        else if (entry.state === 'accepted') messages[key] = entry.target;
      }
    }
    return { locale, sourceLocale, messages };
  }

  return {
    sourceLocale,
    locales,
    has,
    load(requested) {
      const locale = closest([requested ?? []].flat()) ?? sourceLocale;
      const known = loaded.get(locale);
      if (known) return known;
      const pending = read(locale);
      loaded.set(locale, pending);
      // A failed download may work next time, so it is not remembered.
      pending.catch(() => loaded.delete(locale));
      return pending;
    },
  };
}

/** Checks the shape of a parsed `locales/<locale>.json`. */
export function readLocaleFile(value: unknown, name: string): Record<string, LocaleEntry> {
  const fail = (why: string): never => {
    throw new BlankTranslationError('invalid-message', `${name}: ${why}`);
  };
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return fail('not an object');
  const entries: Record<string, LocaleEntry> = {};
  for (const [key, entry] of Object.entries(value)) {
    const { source, target, state } = (entry ?? {}) as Partial<LocaleEntry>;
    if (typeof source !== 'string' || typeof target !== 'string') {
      return fail(`"${key}" needs a source and a target`);
    }
    if (state !== 'accepted' && state !== 'review') {
      return fail(`"${key}" needs the state "accepted" or "review"`);
    }
    // Fields that a team adds, such as a note, stay in the file.
    entries[key] = entry as LocaleEntry;
  }
  return entries;
}
