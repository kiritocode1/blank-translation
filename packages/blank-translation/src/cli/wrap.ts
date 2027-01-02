import { execFile } from 'node:child_process';
import { readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import { Effect } from 'effect';
import { normalizePath } from '../locale-files.ts';
import { type Left, textComponentsIn, wrapText } from '../transform/wrap.ts';
import type { CommandInput } from './commands.ts';
import { fromThrown, SetupProblem } from './errors.ts';
import { sourcePaths } from './scan.ts';
import { Output } from './services.ts';

export type WrapInput = Pick<CommandInput, 'root' | 'config' | 'dryRun'> & {
  /** Only this file or folder. */
  readonly path?: string;
  /** Also change files that git could not bring back. */
  readonly force?: boolean;
};

type Change = {
  readonly path: string;
  readonly file: string;
  readonly before: string;
  readonly code: string;
  readonly count: number;
  readonly left: readonly Left[];
};

/** Puts the text in the code into `<T>` and `t()`, and lists what a person has to wrap. Calls no model. */
export const wrap = Effect.fn('wrap')(function* (input: WrapInput) {
  const { root, dryRun, force } = input;
  const out = yield* Output;
  const files = yield* Effect.tryPromise({ try: () => plan(input), catch: fromThrown });
  const changes = files.filter(({ count }) => count > 0);
  const total = changes.reduce((sum, { count }) => sum + count, 0);

  if (changes.length && !dryRun) {
    if (!force) yield* refuseUnsaved(root, changes);
    yield* Effect.tryPromise({ try: () => write(changes), catch: fromThrown });
  }

  const lines = changes.map(({ file, count }) => `  ${String(count).padStart(4)}  ${file}`);
  const verb = dryRun ? 'Would wrap' : 'Wrapped';
  yield* out.line(
    total
      ? [`${verb} ${total} ${total === 1 ? 'text' : 'texts'}:`, ...lines].join('\n')
      : 'Nothing to wrap by itself.',
  );
  const left = files.flatMap(({ file, left }) => left.map((one) => ({ file, ...one })));
  if (left.length) {
    yield* out.line(
      [
        `\nLeft for you, ${left.length}:`,
        ...left.flatMap(({ file, line, code, why }) => [
          `  ${file}:${line}  ${code}`,
          `      ${why}`,
        ]),
      ].join('\n'),
    );
  }
  yield* out.line(
    [
      '',
      ...(dryRun
        ? ['Dry run: no file was changed.']
        : total
          ? [
              'The page looks the same as before. Look at the changes with git diff, and run your formatter and your type check.',
            ]
          : []),
      'Texts in plain strings, such as a list of labels, are not changed. To see them: npx blank-translation find',
      ...(total && !dryRun ? ['Then translate: npx blank-translation translate'] : []),
    ].join('\n'),
  );
  return true;
});

/** Reads every file, and works out the new code of each without writing anything. */
async function plan({ root, config, path }: WrapInput): Promise<Change[]> {
  // A component of one file can be used in another one, so all files are read, also with a path.
  const sources = new Map<string, string>();
  const textComponents = new Set<string>();
  for (const one of await sourcePaths(root, config.include)) {
    const code = await readFile(one, 'utf8');
    sources.set(one, code);
    for (const name of textComponentsIn(code, one)) textComponents.add(name);
  }
  const chosen =
    path === undefined ? [...sources.keys()] : await sourcePaths(root, config.include, path);
  if (!chosen.length)
    throw new SetupProblem({ message: `There is no source code in ${path ?? root}.` });
  return chosen.map((one) => {
    const file = normalizePath(relative(root, one));
    const before = sources.get(one) ?? '';
    return { path: one, file, before, ...wrapText(before, file, textComponents) };
  });
}

/** Fails when git could not bring a file back as it is now. */
const refuseUnsaved = Effect.fnUntraced(function* (root: string, changes: readonly Change[]) {
  const unsaved = yield* Effect.promise(() => unsavedFiles(changes));
  if (unsaved === null) {
    return yield* new SetupProblem({
      message: `${root} is not in a git repository, so these changes could not be undone. Nothing was changed. To change the files anyway, add --force. To look first, add --dry-run.`,
    });
  }
  if (unsaved.length) {
    return yield* new SetupProblem({
      message: [
        'These files have changes that are not committed, and wrap would mix with them. Nothing was changed.',
        ...unsaved.map((file) => `  ${file}`),
        'Commit them first, or add --force.',
      ].join('\n'),
    });
  }
});

const git = async (folder: string, ...args: string[]): Promise<string[]> => {
  const { stdout } = await promisify(execFile)('git', args, {
    cwd: folder,
    windowsHide: true,
    // The names of every file of a large repository.
    maxBuffer: 256 * 1024 * 1024,
  });
  return stdout.split('\0').filter(Boolean);
};

/** The files that differ from the last commit, or null when one of them is in no repository. */
async function unsavedFiles(changes: readonly Change[]): Promise<string[] | null> {
  // A folder in `include` can be in another repository.
  const safe = new Map<string, Promise<ReadonlySet<string>>>();
  const unsaved: string[] = [];
  try {
    for (const { file, path } of changes) {
      const real = await realpath(path);
      const known = [...safe.keys()].find((top) => real.startsWith(top + sep));
      const top =
        known ??
        (await realpath(
          (await git(dirname(real), 'rev-parse', '--show-toplevel'))[0]?.trim() ?? '',
        ));
      const files = safe.get(top) ?? committed(top);
      safe.set(top, files);
      if (!(await files).has(real)) unsaved.push(file);
    }
  } catch {
    return null;
  }
  return unsaved;
}

/** The files of a repository that are as the last commit has them, as full paths. */
async function committed(top: string): Promise<ReadonlySet<string>> {
  const [tracked, changed] = await Promise.all([
    git(top, 'ls-files', '-z'),
    git(top, 'status', '--porcelain', '--no-renames', '--untracked-files=no', '-z'),
  ]);
  const files = new Set(tracked.map((name) => join(top, name)));
  // Two letters, a space and the name.
  for (const entry of changed) files.delete(join(top, entry.slice(3)));
  return files;
}

/** Writes every file, or puts back the ones it wrote when one fails. */
async function write(changes: readonly Change[]): Promise<void> {
  const done: Change[] = [];
  try {
    for (const change of changes) {
      // An editor can have saved the file since it was read.
      if ((await readFile(change.path, 'utf8')) !== change.before)
        throw new SetupProblem({
          message: `${change.file} changed in the meantime. Run wrap again.`,
        });
      done.push(change);
      await writeFile(change.path, change.code);
    }
  } catch (error) {
    for (const { path, before } of done) await writeFile(path, before);
    throw error;
  }
}
