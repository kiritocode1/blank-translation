import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseLocaleFile } from '../locale-files.ts';
import type { LocaleEntry } from '../locales.ts';

/** Replaces the file in one step, so that a crash cannot leave half a file. */
export async function writeIfChanged(path: string, content: string): Promise<void> {
  const current = await readFile(path, 'utf8').catch(() => null);
  if (current !== content) await replaceFile(path, content);
}

async function replaceFile(path: string, content: string): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, content);
  await rename(temporary, path);
}

type Entries = Record<string, LocaleEntry>;
type Parse = (content: string, path: string) => Entries;

/** Each entry as it is printed in the file. A change keeps the other entries, so only new ones are printed. */
const printed = new WeakMap<LocaleEntry, string>();

function printEntry(entry: LocaleEntry): string {
  let text = printed.get(entry);
  if (text === undefined) {
    // A line break inside a string is written as \\n, so these are only the ones between fields.
    text = JSON.stringify(entry, null, 2).replaceAll('\n', '\n  ');
    printed.set(entry, text);
  }
  return text;
}

/** The same text as `JSON.stringify(entries, null, 2)`. */
function printEntries(entries: Entries): string {
  const lines = Object.entries(entries).map(
    ([id, entry]) => `  ${JSON.stringify(id)}: ${printEntry(entry)}`,
  );
  return lines.length ? `{\n${lines.join(',\n')}\n}` : '{}';
}

/** One locale file. A person can edit it while the command runs, so every save starts from the file on disk. */
export class LocaleStore {
  readonly path: string;
  readonly #parse: Parse;
  #saving: Promise<void> = Promise.resolve();
  /** What the last save wrote. While the file still has this content, it is not parsed again. */
  #last: { readonly content: string; readonly entries: Entries } | undefined;

  /** `parse` checks the file. The command passes its own, stricter one. */
  constructor(path: string, parse: Parse = parseLocaleFile) {
    this.path = path;
    this.#parse = parse;
  }

  /** The entries, or none when the file does not exist yet. */
  async read(): Promise<Entries> {
    const content = await this.#content();
    return content === null ? {} : this.#parse(content, this.path);
  }

  async #content(): Promise<string | null> {
    try {
      return await readFile(this.path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  /** Adds entries. An entry that is already in the file always wins. */
  add(added: Readonly<Record<string, LocaleEntry>>): Promise<void> {
    return this.#change((entries) => ({ ...added, ...entries }));
  }

  /**
   * Approves and deletes entries, but only those that still have the source, target and state that the
   * caller checked. A person can edit the file while a command runs. Returns the keys that were left alone.
   */
  async decide(
    accepted: Readonly<Record<string, LocaleEntry>>,
    rejected: Readonly<Record<string, LocaleEntry>>,
  ): Promise<string[]> {
    const changed: string[] = [];
    await this.#change((entries) => {
      changed.length = 0;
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
        if (same(id, checked)) next[id] = { ...entries[id], ...checked, state: 'accepted' };
        else changed.push(id);
      }
      for (const [id, checked] of Object.entries(rejected)) {
        if (same(id, checked)) delete next[id];
        else changed.push(id);
      }
      return next;
    });
    return changed;
  }

  /**
   * Replaces entries, for a person's edit, which wins over what is in the file. Fields that a team added
   * to an entry, such as a note, stay.
   */
  set(entries: Readonly<Record<string, LocaleEntry>>): Promise<void> {
    return this.#change((current) => {
      const next = { ...current };
      for (const [id, entry] of Object.entries(entries)) next[id] = { ...current[id], ...entry };
      return next;
    });
  }

  /** Marks entries as approved, so that the app shows them. */
  accept(ids: readonly string[]): Promise<void> {
    const accepted = new Set(ids);
    return this.#change((entries) =>
      Object.fromEntries(
        Object.entries(entries).map(([id, entry]) => [
          id,
          accepted.has(id) ? { ...entry, state: 'accepted' as const } : entry,
        ]),
      ),
    );
  }

  remove(ids: readonly string[]): Promise<void> {
    const removed = new Set(ids);
    return this.#change((entries) =>
      Object.fromEntries(Object.entries(entries).filter(([id]) => !removed.has(id))),
    );
  }

  #change(change: (entries: Entries) => Entries): Promise<void> {
    const save = async () => {
      const current = await this.#content();
      const before =
        current === null
          ? {}
          : current === this.#last?.content
            ? this.#last.entries
            : this.#parse(current, this.path);
      const entries = Object.entries(change(before));
      // Sorted by key, so that two branches rarely touch the same line.
      const sorted = Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)));
      const content = `${printEntries(sorted)}\n`;
      if (content !== current) await replaceFile(this.path, content);
      this.#last = { content, entries: sorted };
    };
    const saved = this.#saving.then(save);
    // A failed save rejects for its caller only. The next one still runs.
    this.#saving = saved.catch(() => undefined);
    return saved;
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
