import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { BlankTranslationError } from '../errors.ts';
import { normalizePath } from '../locale-files.ts';
import { type FoundMessage, transform } from '../transform/transform.ts';
import { findUnwrapped, type Unwrapped } from '../transform/unwrapped.ts';

/** Build output. Only skipped at the top, because `app/public/page.tsx` is a normal route. */
const OUTPUT = new Set(['dist', 'build', 'out', 'coverage', 'public']);

export type Scan = {
  /** One entry per key, with every place that uses it. */
  readonly messages: ReadonlyMap<string, FoundMessage & { readonly places: readonly string[] }>;
  readonly warnings: readonly string[];
};

type SourceFile = { readonly path: string; readonly version: string };
/** What each file held when it was last read. A file with another `version` is read again. */
export type KnownFiles = Map<
  string,
  { readonly version: string; readonly found: ReturnType<typeof transform> }
>;

/**
 * Finds every message in the source files below `root` and in the extra folders. With `known`, it reads only
 * the files that changed since the last call with the same map and root.
 *
 * @throws {BlankTranslationError} `untranslatable`, with every mistake in every file.
 */
export async function scan(
  root: string,
  include: readonly string[] = [],
  known: KnownFiles = new Map(),
): Promise<Scan> {
  const messages = new Map<string, FoundMessage & { places: string[] }>();
  const warnings: string[] = [];
  const files = await allFiles(root, include);
  const present = new Set(files.map(({ path }) => path));
  const mistakes: string[] = [];
  for (const path of known.keys()) if (!present.has(path)) known.delete(path);
  for (const { path, version } of files) {
    let file = known.get(path);
    if (file?.version !== version) {
      const code = await readFile(path, 'utf8');
      let found: ReturnType<typeof transform>;
      try {
        found = transform(code, normalizePath(relative(root, path)));
      } catch (error) {
        if (!(error instanceof BlankTranslationError)) throw error;
        // The other files can have mistakes too. Not remembered, so the next scan reads this file again.
        mistakes.push(error.message);
        known.delete(path);
        continue;
      }
      file = { version, found };
      known.set(path, file);
    }
    const result = file.found;
    if (!result) continue;
    warnings.push(...result.warnings);
    for (const message of result.messages) {
      const place = `${message.file}:${message.line}`;
      const same = messages.get(message.id);
      if (same) same.places.push(place);
      else messages.set(message.id, { ...message, places: [place] });
    }
  }
  if (mistakes.length) throw new BlankTranslationError('untranslatable', mistakes.join('\n'));
  return { messages, warnings };
}

/** The text in the same files that is not in `<T>` or `t()` yet, by file. A file with a syntax error throws. */
export async function scanUnwrapped(
  root: string,
  include: readonly string[] = [],
): Promise<ReadonlyMap<string, readonly Unwrapped[]>> {
  const unwrapped = new Map<string, readonly Unwrapped[]>();
  for (const { path } of await allFiles(root, include)) {
    const file = normalizePath(relative(root, path));
    const found = findUnwrapped(await readFile(path, 'utf8'), file);
    if (found.length) unwrapped.set(file, found);
  }
  return unwrapped;
}

/** The source files, as full paths, and only the ones in `path` when it is given. */
export async function sourcePaths(
  root: string,
  include: readonly string[],
  path?: string,
): Promise<string[]> {
  const only =
    path === undefined ? undefined : await realpath(resolve(root, path)).catch(() => null);
  // A folder that is not there has no files. It must not mean all of them.
  if (only === null) return [];
  const found: string[] = [];
  for (const file of await allFiles(root, include)) {
    const real = await realpath(file.path);
    if (only === undefined || real === only || real.startsWith(only + sep)) found.push(file.path);
  }
  return found;
}

async function allFiles(root: string, include: readonly string[]): Promise<SourceFile[]> {
  const seen = new Set<string>();
  const files: SourceFile[] = [];
  for (const folder of [root, ...include.map((path) => resolve(root, path))]) {
    files.push(...(await sourceFiles(folder, OUTPUT, seen)));
  }
  return files;
}

/** `seen` holds real paths, so that a link to a parent folder does not run in circles. */
async function sourceFiles(
  directory: string,
  skipped: ReadonlySet<string>,
  seen: Set<string>,
): Promise<SourceFile[]> {
  const real = await realpath(directory);
  if (seen.has(real)) return [];
  seen.add(real);
  const files: SourceFile[] = [];
  const names = await readdir(directory);
  for (const name of names.sort()) {
    if (name.startsWith('.') || name === 'node_modules' || skipped.has(name)) continue;
    const path = join(directory, name);
    // Follows links. A broken link has no source code.
    const info = await stat(path).catch(() => null);
    if (info?.isDirectory()) files.push(...(await sourceFiles(path, new Set(), seen)));
    else if (info?.isFile() && isSource(name)) {
      // The change time moves with every write, also when a tool puts the old modification time back.
      files.push({ path, version: `${info.size} ${info.mtimeMs} ${info.ctimeMs}` });
    }
  }
  return files;
}

const isSource = (name: string): boolean =>
  /\.[cm]?[jt]sx?$/.test(name) && !/\.(d|test|spec)\.[cm]?[jt]sx?$/.test(name);
