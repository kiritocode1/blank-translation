import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BlankTranslationError } from './errors.ts';
import { normalizePath, parseLocaleFile } from './locale-files.ts';
import type { LocaleEntry } from './locales.ts';
import { type Targets, transform } from './transform/transform.ts';

export type LoaderOptions = {
  /** Folder of the translation files, as a full path. */
  readonly directory: string;
  readonly missingRequestFile?: string;
};

/** The part of the webpack loader API that Turbopack also has. */
type LoaderContext = {
  readonly resourcePath: string;
  readonly rootContext?: string;
  getOptions(): LoaderOptions;
  addDependency(path: string): void;
  callback(error: Error | null, code?: string, map?: object): void;
  emitWarning?(warning: Error): void;
};

/** Writes the translations of each `<T>` and `t()` into the code, so that Next.js splits them by page. */
export default function loader(this: LoaderContext, code: string): void {
  try {
    const { directory, missingRequestFile } = this.getOptions();
    if (missingRequestFile && code.includes('blank-translation/server')) {
      throw new BlankTranslationError('missing-request-file', missingRequestFile);
    }
    const file = normalizePath(relative(this.rootContext ?? process.cwd(), this.resourcePath));
    // Read at the first message, because most files have none.
    let languages: ReturnType<typeof readLanguages> | undefined;
    const targetsOf = (id: string): Targets => {
      // Next.js keeps compiled files between builds. Without the dependency, an edited translation stays old.
      languages ??= readLanguages(directory, (path) => this.addDependency(path));
      const targets: Record<string, string> = {};
      for (const [locale, entries] of languages) {
        const entry = Object.hasOwn(entries, id) ? entries[id] : undefined;
        if (entry?.state === 'accepted') targets[locale] = entry.target;
      }
      // The in-app editor needs the key, and no locale is called "#". Only in development.
      if (process.env.NODE_ENV === 'development') targets['#'] = id;
      return targets;
    };
    const result = transform(code, file, targetsOf);
    if (!result) {
      this.callback(null, code);
      return;
    }
    for (const warning of result.warnings) this.emitWarning?.(new Error(warning));
    // A plain object, because Next.js with webpack cannot read a string here.
    this.callback(null, result.code, { ...result.map });
  } catch (error) {
    this.callback(error as Error);
  }
}

type Entries = Readonly<Record<string, LocaleEntry>>;

/** The languages in the generated `index.ts`, so that the file of a removed language is not used. */
function readLanguages(
  directory: string,
  addDependency: (path: string) => void,
): (readonly [locale: string, entries: Entries])[] {
  const index = realPath(join(directory, 'index.ts'));
  addDependency(index);
  const names = readCached(index, (content) =>
    [...content.matchAll(/import\(\s*["']\.\/([^"']+)\.json["']/g)].map(([, name = '']) => name),
  );
  if (!names) {
    throw new BlankTranslationError(
      'missing-locales',
      `Could not find ${index}. Run "npx blank-translation translate". The folder comes from "directory" in your setup file.`,
    );
  }
  return names.map((name) => {
    const path = realPath(join(directory, `${name}.json`));
    addDependency(path);
    return [name, readCached(path, (content) => parseLocaleFile(content, path)) ?? {}];
  });
}

/** Turbopack does not notice a change behind a link, such as a `locales` folder that apps share. */
const realPath = (path: string): string => (existsSync(path) ? realpathSync(path) : path);

const cache = new Map<string, { readonly version: string; readonly value: unknown }>();

/** Every file of the app needs the same few locale files, so each one is parsed only after a change. */
function readCached<Value>(path: string, parse: (content: string) => Value): Value | undefined {
  const stats = statSync(path, { throwIfNoEntry: false });
  if (!stats) return undefined;
  const version = `${stats.mtimeMs} ${stats.size}`;
  const known = cache.get(path);
  if (known?.version === version) return known.value as Value;
  const value = parse(readFileSync(path, 'utf8'));
  cache.set(path, { version, value });
  return value;
}
