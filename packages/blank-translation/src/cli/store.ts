import { createHash, randomUUID } from 'node:crypto';
import { renameSync, statSync } from 'node:fs';
import { link, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { parseLocaleFile } from '../locale-files.ts';
import { type Edit, type Entries, printEntries } from './entries.ts';

/** Replaces the file in one step, so that a crash cannot leave half a file. */
export async function writeIfChanged(path: string, content: string): Promise<void> {
  const current = await readFile(path, 'utf8').catch(() => null);
  if (current !== content) await replaceFile(path, content, () => true);
}

/** Resolves to false, and changes nothing, when `isCurrent` says no at the last moment. */
async function replaceFile(
  path: string,
  content: string,
  isCurrent: () => boolean,
): Promise<boolean> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, content);
    // Both without a pause in between. No file system does them as one step, so a write that starts during the
    // rename itself, a fraction of a millisecond, is still lost.
    if (!isCurrent()) return false;
    renameSync(temporary, path);
    return true;
  } finally {
    await rm(temporary, { force: true });
  }
}

/** Changes with every write, also when a tool puts the old modification time back. Null without a file. */
const versionOf = (path: string): string | null => {
  const info = statSync(path, { bigint: true, throwIfNoEntry: false });
  return info ? `${info.ino} ${info.size} ${info.mtimeNs} ${info.ctimeNs}` : null;
};

/** How often a save starts again because someone else wrote the file meanwhile. An editor does that once. */
const SAVE_TRIES = 20;

/** One locale file. A person can edit it while the command runs, so every save starts from the file on disk. */
export class LocaleStore {
  readonly path: string;
  #saving: Promise<unknown> = Promise.resolve();
  /** What the last save wrote. While the file still has this content, it is not parsed again. */
  #last: { readonly content: string; readonly entries: Entries } | undefined;

  constructor(path: string) {
    this.path = path;
  }

  /** The entries, or none when the file does not exist yet. */
  async read(): Promise<Entries> {
    return this.#parse(await this.#content());
  }

  /** Saves one change, after the ones that were asked for before it. */
  edit<Answer>(change: Edit<Answer>): Promise<Answer> {
    const save = async () => {
      // A person can save the file while this one is being written. Then the change starts again from their file.
      for (let tries = 1; ; tries++) {
        const version = versionOf(this.path);
        const current = await this.#content();
        const [answer, entries] = change(this.#parse(current));
        const content = printEntries(entries);
        const saved =
          content === current ||
          (await replaceFile(this.path, content, () => versionOf(this.path) === version));
        if (saved) {
          this.#last = { content, entries };
          return answer;
        }
        if (tries === SAVE_TRIES) throw new Error(`${this.path} changes all the time. Try again.`);
        // Time for the other program to finish writing.
        await setTimeout(5);
      }
    };
    const saved = this.#saving.then(save);
    // A failed save rejects for its caller only. The next one still runs.
    this.#saving = saved.catch(() => undefined);
    return saved;
  }

  #parse(content: string | null): Entries {
    if (content === null) return {};
    if (content === this.#last?.content) return this.#last.entries;
    return parseLocaleFile(content, this.path);
  }

  async #content(): Promise<string | null> {
    try {
      return await readFile(this.path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }
}

/**
 * Where the lock of a locale folder lives. It is outside the folder, so that a killed run cannot leave a file
 * that gets committed. The real path makes two names for one folder share the lock. It is in the home folder,
 * not in TMPDIR, because two commands of one person can have different TMPDIR values and then never meet.
 */
export async function lockPath(directory: string): Promise<string> {
  const real = await realpath(directory).catch(() => directory);
  const hash = createHash('sha256').update(real).digest('hex').slice(0, 16);
  const folder =
    process.platform === 'win32'
      ? join(homedir(), 'AppData', 'Local', 'blank-translation', 'locks')
      : join(homedir(), '.cache', 'blank-translation', 'locks');
  await mkdir(folder, { recursive: true });
  return join(folder, `${hash}.lock`);
}

export class LockIsHeld extends Error {}

/**
 * Takes the lock of a locale folder, so that one command at a time changes its files: two `translate` runs
 * would pay for the same text. Returns the path to delete when done. The Lock service deletes it on every
 * exit, Ctrl+C included.
 */
export async function acquireLock(directory: string): Promise<string> {
  const path = await lockPath(directory);
  await takeLock(path);
  return path;
}

export const releaseLock = (path: string): Promise<void> => rm(path, { force: true });

/**
 * Takes the lock, or throws when a live process holds it. A lock left by a killed run is removed. The steps
 * are checked with tla-ts in models/lock.tla.ts: no two runs are ever inside at once.
 */
async function takeLock(path: string): Promise<void> {
  // The lock appears with the process number already in it, in one step. A lock created empty and
  // written after could be read in between, look abandoned, and be deleted by a second run.
  const ready = `${path}.${randomUUID()}`;
  await writeFile(ready, String(process.pid));
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      if (await linked(ready, path)) return;
      const owner = await ownerOf(path);
      // Released between the two calls. Try again.
      if (owner === null) continue;
      if (isRunning(owner)) {
        throw new LockIsHeld(
          `Another blank-translation command is changing these locale files (process ${owner}). If none is running, delete ${path}.`,
        );
      }
      await removeStale(ready, path, owner);
    }
    throw new Error(`Could not take the lock ${path}. Try again.`);
  } finally {
    await rm(ready, { force: true });
  }
}

/**
 * Removes a lock left by the killed process `owner`. Only one run at a time does this, the one that holds
 * the breaker. It reads the lock again and removes it only when it still names that process: a missing
 * lock may have been taken by another run since, and rm would delete theirs.
 */
async function removeStale(ready: string, path: string, owner: number): Promise<void> {
  const breaker = `${path}.break`;
  if (!(await linked(ready, breaker))) {
    throw new LockIsHeld(
      `Another blank-translation command is removing a lock left by a stopped run. If none is running, delete ${breaker}.`,
    );
  }
  try {
    if ((await ownerOf(path)) === owner) await rm(path, { force: true });
  } finally {
    await rm(breaker, { force: true });
  }
}

/** link() fails when the target exists, so it creates a file only when there is none. */
async function linked(from: string, to: string): Promise<boolean> {
  try {
    await link(from, to);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  }
}

/** The process number in a lock file, or null when there is no file. A file with no number reads as 0. */
async function ownerOf(path: string): Promise<number | null> {
  try {
    return Number(await readFile(path, 'utf8')) || 0;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function isRunning(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
