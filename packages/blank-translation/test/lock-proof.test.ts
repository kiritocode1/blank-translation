import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Cause, Effect, Exit, Fiber, Layer } from 'effect';
import { afterEach, beforeEach, describe, expect, expectTypeOf, test } from 'vitest';
import { add } from '../src/cli/entries.ts';
import { type Held, LocaleFiles, Lock } from '../src/cli/services.ts';

const entry = { source: 'Save', target: 'Speichern', state: 'accepted' } as const;
let folder = '';
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bt-proof-'));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

/** The mistakes that must not compile. Nobody calls it. */
export const mistakes = (files: typeof LocaleFiles.Service, held: Held) => [
  // @ts-expect-error A path is no proof.
  files.edit('/app/locales', 'de', add({})),
  files.edit(
    // @ts-expect-error An object that looks like the proof is none: only Lock.hold makes one.
    { directory: '/app/locales', guard: held.guard },
    'de',
    add({}),
  ),
  // @ts-expect-error The index is written under the lock too.
  files.write('/app/locales/index.ts', ''),
];

describe.each([
  ['on disk', Layer.merge(LocaleFiles.disk, Lock.disk)],
  ['in memory', Layer.merge(LocaleFiles.memory(new Map()), Lock.memory)],
])('the proof that the lock is held, %s', (_, layer) => {
  const run = <A, E>(program: Effect.Effect<A, E, LocaleFiles | Lock>) =>
    Effect.runPromiseExit(Effect.provide(program, layer));

  test('writes in the folder of the lock', async () => {
    const exit = await run(
      Effect.gen(function* () {
        const files = yield* LocaleFiles;
        yield* Effect.scoped(
          Effect.flatMap((yield* Lock).hold(folder), (held) =>
            files.edit(held, 'de', add({ a: entry })),
          ),
        );
        return yield* files.read(join(folder, 'de.json'));
      }),
    );
    expect(exit).toEqual(Exit.succeed({ a: entry }));
  });

  test('a write after the lock was released changes nothing', async () => {
    const exit = await run(
      Effect.gen(function* () {
        const files = yield* LocaleFiles;
        const held = yield* Effect.scoped((yield* Lock).hold(folder));
        expectTypeOf(held).toEqualTypeOf<Held>();
        return yield* files.edit(held, 'de', add({ a: entry }));
      }),
    );
    expect(Exit.isFailure(exit) && Cause.pretty(exit.cause)).toContain(
      'released before this write',
    );
    await expect(readFile(join(folder, 'de.json'))).rejects.toThrow();
  });

  test('an interrupted command frees the lock, and its late write is refused', async () => {
    const exit = await run(
      Effect.gen(function* () {
        const files = yield* LocaleFiles;
        const lock = yield* Lock;
        let late: Held | undefined;
        const working = yield* Effect.forkChild(
          Effect.scoped(
            Effect.gen(function* () {
              late = yield* lock.hold(folder);
              return yield* Effect.never;
            }),
          ),
        );
        while (!late) yield* Effect.sleep(1);
        yield* Fiber.interrupt(working);
        const write = yield* Effect.exit(files.edit(late, 'de', add({ a: entry })));
        // The next command gets the lock.
        yield* Effect.scoped(lock.hold(folder));
        return Exit.isFailure(write);
      }),
    );
    expect(exit).toEqual(Exit.succeed(true));
  });
});
