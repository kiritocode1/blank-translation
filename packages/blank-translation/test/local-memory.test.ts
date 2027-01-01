import { expect, test, vi } from 'vitest';
import { hasRoomToUnpack, localModel } from '../src/local.ts';
import { ask } from './sentences.ts';

const GB = 1e9;
test.each([
  ['a laptop with 8 GB', 8.6 * GB, 0, false],
  ['a laptop with 16 GB', 17.2 * GB, 0, true],
  ['a Linux machine with 16 GB, which reports less', 16.7 * GB, 0, true],
  ['a container with 4 GB on a large machine', 64 * GB, 4 * GB, false],
  // Without a limit, Linux reports a number larger than any memory.
  ['a large machine without a limit', 64 * GB, 2 ** 63, true],
])('%s', (_, total, limit, expected) => {
  expect(hasRoomToUnpack(total, limit)).toBe(expected);
});

const loaded = vi.hoisted((): Record<string, unknown>[] => []);
const memory = vi.hoisted(() => ({ total: 0 }));
vi.mock('node:os', async (original) => ({
  ...(await original<typeof import('node:os')>()),
  totalmem: () => memory.total,
}));
vi.mock('../src/transformers.ts', () => ({
  defaultCacheDir: () => '/nonexistent',
  importTransformers: async () => ({
    env: {},
    pipeline: async (_task: string, _name: string, options: Record<string, unknown>) => {
      loaded.push(options);
      return async () => [{ translation_text: 'Hallo' }];
    },
  }),
}));

test.each([
  [32 * GB, true],
  [8 * GB, false],
])('with %d bytes of memory, the model gets the setting: %s', async (total, expected) => {
  memory.total = total;
  loaded.length = 0;
  const model = localModel({ engine: 'nllb', onNotice: () => {} });
  await ask(model, { from: 'en', to: 'de', messages: [{ id: 'a', source: 'Hello to you' }] });
  expect(loaded).toHaveLength(1);
  expect('session_options' in (loaded[0] ?? {})).toBe(expected);
});
