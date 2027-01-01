import { mkdir } from 'node:fs/promises';
import { Context, Effect, Layer, Ref, Schema, type Scope, Semaphore } from 'effect';
import type { BlankTranslation } from '../config.ts';
import type { LocaleEntry } from '../locales.ts';
import {
  FileFailed,
  fromLocaleFile,
  fromThrown,
  LocaleFileInvalid,
  LockHeld,
  SetupProblem,
  type Untranslatable,
} from './errors.ts';
import { loadConfig } from './load-config.ts';
import { type KnownFiles, type Scan, scan } from './scan.ts';
import { acquireLock, LocaleStore, LockIsHeld, releaseLock, writeIfChanged } from './store.ts';

// The command's view of the outside world. Each service has a layer for the real disk and terminal, and
// the ones that tests need also have a layer in memory.

// ---- Output ----

/** Where the command writes. Tests collect the lines instead. */
export class Output extends Context.Service<
  Output,
  {
    /** A line of the report. Several lines in one call stay together when languages run in parallel. */
    readonly line: (text: string) => Effect.Effect<void>;
    /** A short status, such as "pl  40/120". Shown on a terminal only, never in a log or in CI. */
    readonly progress: (text: string) => Effect.Effect<void>;
  }
>()('blank-translation/Output') {
  static readonly terminal = Layer.succeed(Output, {
    line: (text) => Effect.sync(() => console.log(text)),
    progress: (text) =>
      Effect.sync(() => {
        if (process.stderr.isTTY) process.stderr.write(`  ${text}\n`);
      }),
  });

  /** Every line goes to `log`, one call per line. Progress is left out. */
  static readonly lines = (log: (line: string) => void) =>
    Layer.succeed(Output, {
      line: (text) =>
        Effect.sync(() => {
          for (const line of text.split('\n')) log(line);
        }),
      progress: () => Effect.void,
    });
}

// ---- LocaleFiles ----

const LocaleEntrySchema = Schema.StructWithRest(
  Schema.Struct({
    source: Schema.String,
    target: Schema.String,
    state: Schema.Literals(['accepted', 'review']),
  }),
  // A team can add fields, such as a note. They stay in the file.
  [Schema.Record(Schema.String, Schema.Unknown)],
);
const decodeLocaleFile = Schema.decodeUnknownSync(Schema.Record(Schema.String, LocaleEntrySchema));

/**
 * Reads a locale file for the command. Stricter in what it reports than the bundler's `parseLocaleFile`:
 * the message names the key and the field. A test feeds both the same files, so they agree on what is valid.
 */
export function parseLocaleFileStrict(content: string, path: string): Record<string, LocaleEntry> {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch (error) {
    throw new LocaleFileInvalid({
      message: `${path} is not valid JSON: ${(error as Error).message}`,
    });
  }
  try {
    return decodeLocaleFile(value) as Record<string, LocaleEntry>;
  } catch (issue) {
    throw new LocaleFileInvalid({ message: `${path}: ${String(issue)}` });
  }
}

type LocaleFileError = LocaleFileInvalid | FileFailed;

/** The locale files and the generated index. Saves to one file run one at a time. */
export class LocaleFiles extends Context.Service<
  LocaleFiles,
  {
    /** The entries of a locale file, or none when it does not exist yet. */
    readonly read: (path: string) => Effect.Effect<Record<string, LocaleEntry>, LocaleFileError>;
    /** Adds entries. An entry that is already in the file always wins. */
    readonly add: (
      path: string,
      entries: Readonly<Record<string, LocaleEntry>>,
    ) => Effect.Effect<void, LocaleFileError>;
    /** Replaces entries. A person's edit in the editor wins over the file. Extra fields stay. */
    readonly set: (
      path: string,
      entries: Readonly<Record<string, LocaleEntry>>,
    ) => Effect.Effect<void, LocaleFileError>;
    readonly accept: (path: string, ids: readonly string[]) => Effect.Effect<void, LocaleFileError>;
    /**
     * Approves and deletes entries that still have the source, target and state the caller checked.
     * Succeeds with the keys it left alone, because a person changed them in between.
     */
    readonly decide: (
      path: string,
      accepted: Readonly<Record<string, LocaleEntry>>,
      rejected: Readonly<Record<string, LocaleEntry>>,
    ) => Effect.Effect<string[], LocaleFileError>;
    readonly remove: (path: string, ids: readonly string[]) => Effect.Effect<void, LocaleFileError>;
    /** Writes a file in one step, and only when its content changes. */
    readonly write: (path: string, content: string) => Effect.Effect<void, FileFailed>;
    readonly makeDirectory: (path: string) => Effect.Effect<void, FileFailed>;
  }
>()('blank-translation/LocaleFiles') {
  static readonly disk = Layer.sync(LocaleFiles, () => {
    // One store per file, so that saves to the same file wait for each other.
    const stores = new Map<string, LocaleStore>();
    const storeOf = (path: string) => {
      let store = stores.get(path);
      if (!store) {
        store = new LocaleStore(path, parseLocaleFileStrict);
        stores.set(path, store);
      }
      return store;
    };
    const use = <A>(path: string, run: (store: LocaleStore) => Promise<A>) =>
      Effect.tryPromise({ try: () => run(storeOf(path)), catch: fromLocaleFile });
    const io = (run: () => Promise<unknown>) =>
      Effect.tryPromise({
        try: run,
        catch: (error) => new FileFailed({ message: (error as Error).message }),
      }).pipe(Effect.asVoid);
    return {
      read: (path) => use(path, (store) => store.read()),
      add: (path, entries) => use(path, (store) => store.add(entries)),
      set: (path, entries) => use(path, (store) => store.set(entries)),
      accept: (path, ids) => use(path, (store) => store.accept(ids)),
      decide: (path, accepted, rejected) => use(path, (store) => store.decide(accepted, rejected)),
      remove: (path, ids) => use(path, (store) => store.remove(ids)),
      write: (path, content) => io(() => writeIfChanged(path, content)),
      makeDirectory: (path) => io(() => mkdir(path, { recursive: true })),
    };
  });

  /** Files as text in a map, keyed by path. For tests of what a command saves. */
  static readonly memory = (files: Map<string, string>) =>
    Layer.effect(
      LocaleFiles,
      Effect.gen(function* () {
        const saving = yield* Semaphore.make(1);
        const read = (path: string) =>
          Effect.try({
            try: () => {
              const content = files.get(path);
              return content === undefined ? {} : parseLocaleFileStrict(content, path);
            },
            catch: fromLocaleFile,
          });
        const change = (
          path: string,
          next: (entries: Record<string, LocaleEntry>) => Record<string, LocaleEntry>,
        ) =>
          Effect.gen(function* () {
            const entries = next(yield* read(path));
            const sorted = Object.fromEntries(
              Object.entries(entries).sort(([a], [b]) => (a < b ? -1 : 1)),
            );
            files.set(path, `${JSON.stringify(sorted, null, 2)}\n`);
          }).pipe(Semaphore.withPermit(saving));
        return {
          read,
          add: (path, added) => change(path, (entries) => ({ ...added, ...entries })),
          set: (path, changed) =>
            change(path, (entries) => {
              const next = { ...entries };
              for (const [id, entry] of Object.entries(changed))
                next[id] = { ...entries[id], ...entry };
              return next;
            }),
          accept: (path, ids) =>
            change(path, (entries) =>
              Object.fromEntries(
                Object.entries(entries).map(([id, e]) => [
                  id,
                  ids.includes(id) ? { ...e, state: 'accepted' as const } : e,
                ]),
              ),
            ),
          decide: (path, accepted, rejected) =>
            Effect.gen(function* () {
              const changed: string[] = [];
              yield* change(path, (entries) => {
                const same = (id: string, checked: LocaleEntry) => {
                  const now = Object.hasOwn(entries, id) ? entries[id] : undefined;
                  return (
                    now?.source === checked.source &&
                    now.target === checked.target &&
                    now.state === checked.state
                  );
                };
                const next = { ...entries };
                for (const [id, checked] of Object.entries(accepted)) {
                  if (same(id, checked))
                    next[id] = { ...entries[id], ...checked, state: 'accepted' };
                  else changed.push(id);
                }
                for (const [id, checked] of Object.entries(rejected)) {
                  if (same(id, checked)) delete next[id];
                  else changed.push(id);
                }
                return next;
              });
              return changed;
            }),
          remove: (path, ids) =>
            change(path, (entries) =>
              Object.fromEntries(Object.entries(entries).filter(([id]) => !ids.includes(id))),
            ),
          write: (path, content) => Effect.sync(() => void files.set(path, content)),
          makeDirectory: () => Effect.void,
        };
      }),
    );
}

// ---- Lock ----

/** One command at a time per locale folder. The scope releases it on every exit, Ctrl+C included. */
export class Lock extends Context.Service<
  Lock,
  {
    readonly hold: (directory: string) => Effect.Effect<void, LockHeld | FileFailed, Scope.Scope>;
  }
>()('blank-translation/Lock') {
  static readonly disk = Layer.succeed(Lock, {
    hold: (directory) =>
      Effect.acquireRelease(
        Effect.tryPromise({
          try: () => acquireLock(directory),
          catch: (error) =>
            error instanceof LockIsHeld
              ? new LockHeld({ message: error.message })
              : new FileFailed({ message: (error as Error).message }),
        }),
        (path) => Effect.promise(() => releaseLock(path)),
      ).pipe(Effect.asVoid),
  });

  static readonly memory = Layer.effect(
    Lock,
    Effect.gen(function* () {
      const held = yield* Ref.make(new Set<string>());
      return {
        hold: (directory: string) =>
          Effect.acquireRelease(
            Effect.gen(function* () {
              const taken = yield* Ref.modify(held, (set) =>
                set.has(directory)
                  ? ([false, set] as const)
                  : ([true, new Set(set).add(directory)] as const),
              );
              if (!taken) {
                return yield* new LockHeld({
                  message: `Another blank-translation command is changing ${directory}.`,
                });
              }
            }),
            () =>
              Ref.update(held, (set) => {
                const next = new Set(set);
                next.delete(directory);
                return next;
              }),
          ),
      };
    }),
  );
}

// ---- SourceScanner ----

/** Finds the messages in the source code. */
export class SourceScanner extends Context.Service<
  SourceScanner,
  {
    readonly scan: (
      root: string,
      include: readonly string[],
    ) => Effect.Effect<Scan, Untranslatable | FileFailed | SetupProblem>;
  }
>()('blank-translation/SourceScanner') {
  /** Keeps what it found per root. The editor scans for every check while a person types. */
  static readonly disk = Layer.sync(SourceScanner, () => {
    const roots = new Map<string, KnownFiles>();
    return {
      scan: (root, include) =>
        Effect.tryPromise({
          try: () => {
            const known: KnownFiles = roots.get(root) ?? new Map();
            roots.set(root, known);
            return scan(root, include, known);
          },
          catch: (error) => {
            const failure = fromThrown(error);
            return failure._tag === 'Untranslatable' ||
              failure._tag === 'FileFailed' ||
              failure._tag === 'SetupProblem'
              ? failure
              : new FileFailed({ message: failure.message });
          },
        }),
    };
  });
}

// ---- SetupLoader ----

/** Loads `translation.ts`, the setup that every command except init needs. */
export class SetupLoader extends Context.Service<
  SetupLoader,
  {
    readonly load: (
      root: string,
      file: string | undefined,
    ) => Effect.Effect<BlankTranslation<string>, SetupProblem>;
  }
>()('blank-translation/SetupLoader') {
  static readonly disk = Layer.succeed(SetupLoader, {
    load: (root, file) =>
      Effect.tryPromise({
        try: () => loadConfig(root, file),
        catch: (error) => new SetupProblem({ message: (error as Error).message }),
      }),
  });
}

/** Everything a command needs, on the real disk. `log` receives the report; null writes to the terminal. */
export const diskLayer = (log: ((line: string) => void) | null) =>
  Layer.mergeAll(
    log ? Output.lines(log) : Output.terminal,
    LocaleFiles.disk,
    Lock.disk,
    SourceScanner.disk,
    SetupLoader.disk,
  );
