import { expect, test } from 'vitest';
import { add, decide, type Entries, printEntries, remove, set } from '../src/cli/entries.ts';

const entry = (target: string, state: 'accepted' | 'review' = 'review') => ({
  source: 'Save',
  target,
  state,
});
const file: Entries = { b: entry('Sichern'), a: { ...entry('Speichern'), note: 'mine' } as never };

test('add never replaces an entry, and set does but keeps added fields', () => {
  expect(add({ a: entry('Neu'), c: entry('Neu') })(file)[1]).toEqual({ ...file, c: entry('Neu') });
  const [, changed] = set({ a: entry('Meins', 'accepted') })(file);
  expect(changed).toEqual({ ...file, a: { ...entry('Meins', 'accepted'), note: 'mine' } });
});

test('remove deletes only what it names', () => {
  expect(remove(['a', 'x'])(file)[1]).toEqual({ b: file.b });
});

test.each([
  ['the same entry', entry('Sichern'), true],
  ['another target', entry('Ablegen'), false],
  ['another state', entry('Sichern', 'accepted'), false],
  ['another source', { ...entry('Sichern'), source: 'Store' }, false],
])('decide changes an entry only when it is still %s', (_, checked, same) => {
  const [leftByAccept, approved] = decide({ b: checked }, {})(file);
  expect(leftByAccept).toEqual(same ? [] : ['b']);
  expect(approved.b).toEqual(same ? entry('Sichern', 'accepted') : file.b);
  const [leftByReject, rejected] = decide({}, { b: checked })(file);
  expect(leftByReject).toEqual(same ? [] : ['b']);
  expect(rejected).toEqual(same ? { a: file.a } : file);
});

test('an entry that is gone is left gone, also under a name that every object has', () => {
  expect(decide({ c: entry('x'), toString: entry('x') }, {})(file)).toEqual([
    ['c', 'toString'],
    file,
  ]);
});

test('no change touches the entries that it got', () => {
  const before = structuredClone(file);
  for (const change of [add({ c: entry('x') }), set({ a: entry('x') }), remove(['a'])])
    change(file);
  decide({ b: entry('Sichern') }, { a: entry('Speichern') })(file);
  expect(file).toEqual(before);
});

test('a file is sorted by key, so that two branches rarely touch the same line', () => {
  const text = printEntries({ b: entry('Zwei'), c: entry('Drei'), a: entry('Eins\nzwei') });
  expect(Object.keys(JSON.parse(text))).toEqual(['a', 'b', 'c']);
  expect(
    text.startsWith('{\n  "a": {\n    "source": "Save",\n    "target": "Eins\\nzwei",\n'),
  ).toBe(true);
  expect(text.endsWith('}\n')).toBe(true);
  expect(printEntries({})).toBe('{}\n');
  // The same bytes as JSON.stringify, which other tools write.
  expect(text).toBe(`${JSON.stringify(JSON.parse(text), null, 2)}\n`);
});
