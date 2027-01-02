import { existsSync, readFileSync } from 'node:fs';
import { createRequire, type ResolveFnOutput, registerHooks } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Result, Schema } from 'effect';
import type { BlankTranslation } from '../config.ts';
import { findSetupFile } from '../setup-file.ts';
import { fromJson, TsConfig } from './schemas.ts';

/**
 * What `blankTranslation()` returns. It already checked its options, so this only tells it from another export, and
 * from one of a version with other fields.
 */
const isSetup = Schema.is(
  Schema.declare(
    (value): value is BlankTranslation<string> =>
      typeof value === 'object' &&
      value !== null &&
      'translateMessages' in value &&
      typeof value.translateMessages === 'function' &&
      ['locales', 'include', 'directory', 'sourceLocale', 'model'].every((key) => key in value),
  ),
);

/**
 * Imports the setup file, `translation.ts` by default, and returns the `blankTranslation(...)` it exports.
 * Node runs the file itself, so imports are resolved the way a bundler would first: see `resolveLikeTypeScript`.
 */
export async function loadConfig(
  root: string,
  file: string | undefined,
): Promise<BlankTranslation<string>> {
  const name = file ?? findSetupFile(root);
  const path = name && resolve(root, name);
  if (!path || !existsSync(path))
    throw new Error(
      file
        ? `Could not find ${file}.`
        : 'Could not find translation.ts or src/translation.ts. Run this in the folder of your app. To set up an app: npx blank-translation init --locale de',
    );
  resolveLikeTypeScript(root);
  let exported: Record<string, unknown>;
  try {
    exported = await import(pathToFileURL(path).href);
  } catch (error) {
    throw new Error(`Could not load ${path}: ${explain(error)}`);
  }
  for (const value of Object.values(exported)) {
    if (isSetup(value)) return value;
  }
  throw new Error(`${path} does not export blankTranslation({ ... }).`);
}

function explain(error: unknown): string {
  const { code, message } = error as { code?: string; message?: string };
  if (code === 'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX') {
    return `${message}\nNode runs this file without a compiler, so it cannot contain syntax such as enum or namespace.`;
  }
  return message ?? String(error);
}

const EXTENSIONS = ['.ts', '.mts', '.js', '.mjs', '/index.ts', '/index.mts', '/index.js'];
let registered = false;

/**
 * Lets the setup file import `./model` without an extension, `./model.js` for `model.ts`, and aliases from
 * the `paths` of `tsconfig.json`, such as `@/lib/model`. Only files outside of node_modules get this help.
 * An alias is tried before Node's own lookup, as TypeScript does, so that an installed package with the same
 * name, or a `#name` that package.json does not define, cannot hide it.
 */
export function resolveLikeTypeScript(root: string): void {
  if (registered) return;
  registered = true;
  const aliases = readPaths(root);
  registerHooks({
    resolve(specifier, context, next) {
      const nextResolve: typeof next = (...asked) => asModule(next(...asked));
      const parent = context.parentURL;
      const local = parent?.startsWith('file:') === true && !parent.includes('/node_modules/');
      const alias = local ? bestAlias(specifier, aliases) : undefined;
      if (alias) {
        for (const candidate of withExtensions(
          alias.targets.map((t) => t.replace('*', alias.star)),
        )) {
          try {
            return nextResolve(candidate, context);
          } catch {}
        }
      }
      try {
        return nextResolve(specifier, context);
      } catch (error) {
        const { code } = error as { code?: string };
        const missing = code === 'ERR_MODULE_NOT_FOUND' || code === 'ERR_UNSUPPORTED_DIR_IMPORT';
        if (!missing || !local || !parent) throw error;
        const base = /^\.\.?\//.test(specifier)
          ? resolve(dirname(fileURLToPath(parent)), specifier)
          : specifier.startsWith('/')
            ? specifier
            : null;
        for (const candidate of base ? withExtensions([base]) : []) {
          try {
            return nextResolve(candidate, context);
          } catch {}
        }
        throw error;
      }
    },
  });
}

/**
 * Node warns on every run about a file with `import` when package.json has no "type", as in a new Next.js app.
 * Saying that the file is a module gives the same result without the warning.
 */
function asModule(found: ResolveFnOutput): ResolveFnOutput {
  const typescript = /\.ts$/.test(found.url);
  if (found.format || !/^file:.*\.[jt]s$/.test(found.url) || found.url.includes('/node_modules/'))
    return found;
  const code = readFileSync(fileURLToPath(found.url), 'utf8');
  if (!/^\s*(import|export)\b/m.test(code)) return found;
  return { ...found, format: typescript ? 'module-typescript' : 'module' };
}

type Alias = {
  readonly pattern: string;
  readonly prefix: string;
  readonly suffix: string;
  readonly wildcard: boolean;
  readonly targets: string[];
};

/**
 * The one alias that TypeScript would use: a key without `*` that equals the specifier, or else the
 * wildcard key with the longest part before `*`. The first one wins a tie.
 */
export function bestAlias(
  specifier: string,
  aliases: readonly Alias[],
): { targets: readonly string[]; star: string } | undefined {
  const exact = aliases.find((alias) => !alias.wildcard && alias.pattern === specifier);
  if (exact) return { targets: exact.targets, star: '' };
  let best: Alias | undefined;
  for (const alias of aliases) {
    if (!alias.wildcard || !specifier.startsWith(alias.prefix) || !specifier.endsWith(alias.suffix))
      continue;
    if (specifier.length < alias.prefix.length + alias.suffix.length) continue;
    if (!best || alias.prefix.length > best.prefix.length) best = alias;
  }
  if (!best) return undefined;
  return {
    targets: best.targets,
    star: specifier.slice(best.prefix.length, specifier.length - best.suffix.length),
  };
}

function withExtensions(bases: readonly string[]): string[] {
  return bases
    .flatMap((base) => [
      base,
      ...(/\.m?js$/.test(base) ? [base.replace(/js$/, 'ts')] : []),
      ...EXTENSIONS.map((end) => base + end),
    ])
    .map((path) => pathToFileURL(path).href);
}

const readTsConfig = fromJson(TsConfig);

/** The `paths` of `tsconfig.json`, following `extends`, as full paths. */
export function readPaths(root: string): Alias[] {
  let paths: NonNullable<TsConfig['compilerOptions']>['paths'];
  let pathsBase = root;
  let baseUrl: string | undefined;
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    // A file that is broken has no aliases. TypeScript and the editor already say what is wrong with it.
    const config = Result.getOrUndefined(
      readTsConfig(stripJsonComments(readFileSync(file, 'utf8'))),
    );
    if (!config) return;
    // A parent comes first, so that the file's own options win.
    for (const parent of [config.extends ?? []].flat()) {
      const parentFile = parent.startsWith('.')
        ? resolve(dirname(file), parent.endsWith('.json') ? parent : `${parent}.json`)
        : resolvePackage(parent, file);
      if (parentFile) visit(parentFile);
    }
    const options = config.compilerOptions ?? {};
    if (options.baseUrl !== undefined) baseUrl = resolve(dirname(file), options.baseUrl);
    if (options.paths) {
      paths = options.paths;
      pathsBase = dirname(file);
    }
  };
  visit(resolve(root, 'tsconfig.json'));
  return Object.entries(paths ?? {}).map(([pattern, targets]) => {
    const wildcard = pattern.includes('*');
    const [prefix = '', suffix = ''] = pattern.split('*');
    return {
      pattern,
      prefix: wildcard ? prefix : pattern,
      suffix: wildcard ? suffix : '',
      wildcard,
      targets: targets.map((target) => resolve(baseUrl ?? pathsBase, target)),
    };
  });
}

function resolvePackage(name: string, from: string): string | undefined {
  try {
    return createRequire(from).resolve(name);
  } catch {
    return undefined;
  }
}

/** tsconfig.json allows comments and trailing commas, which JSON.parse does not. */
export function stripJsonComments(text: string): string {
  return withoutTrailingCommas(withoutComments(text));
}

/**
 * Copies strings as they are. Outside of them, `drop(i)` says how many characters to leave out at `i`,
 * and 0 keeps the character.
 */
function scanJson(text: string, drop: (i: number) => number): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      out += text.slice(start, ++i);
      continue;
    }
    const dropped = drop(i);
    if (dropped === 0) out += text[i++];
    else i += dropped;
  }
  return out;
}

const withoutComments = (text: string): string =>
  scanJson(text, (i) => {
    if (text[i] !== '/') return 0;
    const close = text[i + 1] === '/' ? '\n' : text[i + 1] === '*' ? '*/' : null;
    if (close === null) return 0;
    const end = text.indexOf(close, i + 2);
    if (end === -1) return text.length - i;
    // A line comment keeps its line break.
    return close === '\n' ? end - i : end + 2 - i;
  });

const withoutTrailingCommas = (text: string): string =>
  scanJson(text, (i) => {
    if (text[i] !== ',') return 0;
    let j = i + 1;
    while (/\s/.test(text[j] ?? '')) j++;
    return text[j] === '}' || text[j] === ']' ? 1 : 0;
  });
