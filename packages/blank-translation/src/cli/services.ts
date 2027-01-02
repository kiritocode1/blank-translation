import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Context, Effect, Layer, Ref, type Scope } from 'effect';
import type { BlankTranslation } from '../config.ts';
import { parseLocaleFile } from '../locale-files.ts';
import type { Unwrapped } from '../transform/unwrapped.ts';
import { type Edit, type Entries, printEntries } from './entries.ts';
import {
  FileFailed,
  fromLocaleFile,
  fromThrown,
  type LocaleFileInvalid,
  LockHeld,
  SetupProblem,
  type Untranslatable,
} from './errors.ts';
import { loadConfig } from './load-config.ts';
import { type KnownFiles, type Scan, scan, scanUnwrapped } from './scan.ts';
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

// ---- The proof that the lock is held ----

/** Not exported, so no other file can make an object with it. */
declare const PROOF: unique symbol;

/**
 * Proof that this command holds the lock of a locale folder. Only `Lock.hold` makes one. Everything that writes takes
 * it, so a command that forgets the lock does not compile. It names the folder, so it cannot be the lock of another
 * one. The idea is from "Ghosts of Departed Proofs", see https://github.com/rauchg/gdp-ts.
 */
export interface Held {
  readonly directory: string;
  /** Runs a write only while the lock is held. A model can answer after Ctrl+C released it. */
  readonly guard: <A, E>(write: Effect.Effect<A, E>) => Effect.Effect<A, E>;
  readonly [PROOF]: true;
}

/** Makes the proof for the time between `acquire` and `release`. */
const holding = <Taken, E>(
  directory: string,
  acquire: Effect.Effect<Taken, E>,
  release: (taken: Taken) => Effect.Effect<void>,
): Effect.Effect<Held, E, Scope.Scope> =>
  Effect.suspend(() => {
    let released = false;
    const guard: Held['guard'] = (write) =>
      Effect.suspend(() =>
        released
          ? Effect.die(new Error(`The lock of ${directory} was released before this write.`))
          : write,
      );
    return Effect.acquireRelease(acquire, (taken) => {
      // First the proof, so that no write starts while the lock goes.
      released = true;
      return release(taken);
    }).pipe(Effect.as({ directory, guard } as Held));
  });

const localeFile = (held: Held, locale: string) => join(held.directory, `${locale}.json`);

// ---- LocaleFiles ----

type LocaleFileError = LocaleFileInvalid | FileFailed;

/** The locale files and the generated index. Saves to one file run one at a time. */
export class LocaleFiles extends Context.Service<
  LocaleFiles,
  {
    /** The entries of a locale file, or none when it does not exist yet. */
    readonly read: (path: string) => Effect.Effect<Entries, LocaleFileError>;
    /** Saves one change from `entries.ts`, such as `add(...)`, and succeeds with its answer. */
    readonly edit: <Answer>(
      held: Held,
      locale: string,
      change: Edit<Answer>,
    ) => Effect.Effect<Answer, LocaleFileError>;
    /** Writes a file in one step, and only when its content changes. */
    readonly write: (held: Held, path: string, content: string) => Effect.Effect<void, FileFailed>;
    readonly makeDirectory: (path: string) => Effect.Effect<void, FileFailed>;
  }
>()('blank-translation/LocaleFiles') {
  static readonly disk = Layer.sync(LocaleFiles, () => {
    // One store per file, so that saves to the same file wait for each other.
    const stores = new Map<string, LocaleStore>();
    const storeOf = (path: string) => {
      let store = stores.get(path);
      if (!store) {
        store = new LocaleStore(path);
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
      edit: (held, locale, change) =>
        held.guard(use(localeFile(held, locale), (store) => store.edit(change))),
      write: (held, path, content) => held.guard(io(() => writeIfChanged(path, content))),
      makeDirectory: (path) => io(() => mkdir(path, { recursive: true })),
    };
  });

  /** Files as text in a map, keyed by path. For tests of what a command saves. */
  static readonly memory = (files: Map<string, string>) =>
    Layer.sync(LocaleFiles, () => {
      const read = (path: string) => {
        const content = files.get(path);
        return content === undefined ? {} : parseLocaleFile(content, path);
      };
      return {
        read: (path) => Effect.try({ try: () => read(path), catch: fromLocaleFile }),
        edit: (held, locale, change) =>
          held.guard(
            Effect.try({
              try: () => {
                const path = localeFile(held, locale);
                const [answer, entries] = change(read(path));
                files.set(path, printEntries(entries));
                return answer;
              },
              catch: fromLocaleFile,
            }),
          ),
        write: (held, path, content) =>
          held.guard(Effect.sync(() => void files.set(path, content))),
        makeDirectory: () => Effect.void,
      };
    });
}

// ---- Lock ----

/** One command at a time per locale folder. The scope releases it on every exit, Ctrl+C included. */
export class Lock extends Context.Service<
  Lock,
  {
    readonly hold: (directory: string) => Effect.Effect<Held, LockHeld | FileFailed, Scope.Scope>;
  }
>()('blank-translation/Lock') {
  static readonly disk = Layer.succeed(Lock, {
    hold: (directory) =>
      holding(
        directory,
        Effect.tryPromise({
          try: () => acquireLock(directory),
          catch: (error) =>
            error instanceof LockIsHeld
              ? new LockHeld({ message: error.message })
              : new FileFailed({ message: (error as Error).message }),
        }),
        (path) => Effect.promise(() => releaseLock(path)),
      ),
  });

  static readonly memory = Layer.effect(
    Lock,
    Effect.gen(function* () {
      const held = yield* Ref.make(new Set<string>());
      return {
        hold: (directory: string) =>
          holding(
            directory,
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

type ScanError = Untranslatable | FileFailed | SetupProblem;

const scanError = (error: unknown): ScanError => {
  const failure = fromThrown(error);
  return failure._tag === 'Untranslatable' ||
    failure._tag === 'FileFailed' ||
    failure._tag === 'SetupProblem'
    ? failure
    : new FileFailed({ message: failure.message });
};

/** Finds the messages in the source code. */
export class SourceScanner extends Context.Service<
  SourceScanner,
  {
    readonly scan: (root: string, include: readonly string[]) => Effect.Effect<Scan, ScanError>;
    /** The text that is not in `<T>` or `t()` yet, by file. */
    readonly unwrapped: (
      root: string,
      include: readonly string[],
    ) => Effect.Effect<ReadonlyMap<string, readonly Unwrapped[]>, ScanError>;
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
          catch: scanError,
        }),
      unwrapped: (root, include) =>
        Effect.tryPromise({ try: () => scanUnwrapped(root, include), catch: scanError }),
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
