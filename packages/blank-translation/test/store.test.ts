import { writeFileSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { add, decide } from '../src/cli/entries.ts';
import { acquireLock, LocaleStore, lockPath, releaseLock } from '../src/cli/store.ts';

/** Holds the lock of `directory` while `run` runs, as the commands do. */
async function withLock<Result>(directory: string, run: () => Promise<Result>): Promise<Result> {
  const path = await acquireLock(directory);
  try {
    return await run();
  } finally {
    await releaseLock(path);
  }
}

let folder = '';
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bt-store-'));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const entry = (target: string, state: 'accepted' | 'review' = 'review') => ({
  source: 'Save',
  target,
  state,
});

describe('LocaleStore', () => {
  test('the same store keeps saving after one save fails', async () => {
    const path = join(folder, 'de.json');
    const store = new LocaleStore(path);
    await writeFile(path, '{ not json');
    await expect(store.edit(add({ a: entry('Speichern') }))).rejects.toThrow();
    await writeFile(path, '{}');
    await store.edit(add({ a: entry('Speichern') }));
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ a: entry('Speichern') });
  });

  test('a file that a person saves while a change is being written keeps both', async () => {
    const path = join(folder, 'de.json');
    const store = new LocaleStore(path);
    await store.edit(add({ a: entry('Speichern') }));
    const mine = { ...entry('Sichern', 'accepted'), note: 'mine' };
    let runs = 0;
    await store.edit((entries) => {
      // The command has read the file and has not replaced it yet.
      if (++runs === 1) writeFileSync(path, JSON.stringify({ a: mine }));
      return add({ b: entry('Ablegen') })(entries);
    });
    expect(runs).toBe(2);
    expect(await store.read()).toEqual({ a: mine, b: entry('Ablegen') });
    expect(await readdir(folder)).toEqual(['de.json']);
  });

  test('a file that changes without end stops the save with a reason', async () => {
    const path = join(folder, 'de.json');
    const store = new LocaleStore(path);
    let runs = 0;
    const save = store.edit((entries) => {
      writeFileSync(path, JSON.stringify({ a: entry(`${++runs}`) }));
      return add({ b: entry('Ablegen') })(entries);
    });
    await expect(save).rejects.toThrow('changes all the time');
    expect(await readdir(folder)).toEqual(['de.json']);
  });

  test('decide approves and deletes only what still matches the checked entry', async () => {
    const path = join(folder, 'de.json');
    const store = new LocaleStore(path);
    await store.edit(add({ a: entry('Speichern'), b: entry('Sichern'), c: entry('Ablegen') }));
    const checked = await store.read();
    // A person edits b while review runs.
    await writeFile(
      path,
      JSON.stringify({ ...checked, b: { ...entry('Sichern!'), note: 'mine' } }, null, 2),
    );
    const changed = await store.edit(
      decide(
        { a: checked.a ?? entry(''), b: checked.b ?? entry('') },
        { c: checked.c ?? entry('') },
      ),
    );
    expect(changed).toEqual(['b']);
    expect(await store.read()).toEqual({
      a: entry('Speichern', 'accepted'),
      b: { ...entry('Sichern!'), note: 'mine' },
    });
  });
});

describe('the lock', () => {
  test('lives in the home folder, so TMPDIR does not split it', async () => {
    const before = await lockPath(folder);
    const saved = process.env.TMPDIR;
    process.env.TMPDIR = join(folder, 'other-tmp');
    try {
      expect(await lockPath(folder)).toBe(before);
    } finally {
      if (saved === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = saved;
    }
    expect(before).not.toContain(tmpdir());
  });

  test('is refused while a live process holds it, and the message names the file', async () => {
    const path = await lockPath(folder);
    await writeFile(path, String(process.pid));
    try {
      await expect(withLock(folder, async () => 'ran')).rejects.toThrow(
        `(process ${process.pid}). If none is running, delete ${path}`,
      );
    } finally {
      await rm(path, { force: true });
    }
  });

  test('a lock left by a killed process is removed, and the breaker with it', async () => {
    const path = await lockPath(folder);
    await writeFile(path, '999999999');
    expect(await withLock(folder, async () => 'ran')).toBe('ran');
    await expect(readFile(path)).rejects.toThrow();
    await expect(readFile(`${path}.break`)).rejects.toThrow();
  });

  test('an empty lock file counts as abandoned, not as free to share', async () => {
    const path = await lockPath(folder);
    await writeFile(path, '');
    expect(await withLock(folder, async () => 'ran')).toBe('ran');
  });

  test('waits for nobody while another run removes a stale lock: it stops and says why', async () => {
    const path = await lockPath(folder);
    await writeFile(path, '999999999');
    await writeFile(`${path}.break`, String(process.pid));
    try {
      await expect(withLock(folder, async () => 'ran')).rejects.toThrow(
        `is removing a lock left by a stopped run. If none is running, delete ${path}.break`,
      );
    } finally {
      await rm(path, { force: true });
      await rm(`${path}.break`, { force: true });
    }
  });

  test('two runs at once: exactly one gets in', async () => {
    let inside = 0;
    let most = 0;
    const run = () =>
      withLock(folder, async () => {
        inside++;
        most = Math.max(most, inside);
        await new Promise((resolve) => setTimeout(resolve, 50));
        inside--;
      });
    const results = await Promise.allSettled([run(), run(), run()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(most).toBe(1);
  });
});
