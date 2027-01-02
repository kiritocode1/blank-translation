import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { checkTranslation, type MessageNode } from '../src/index.ts';
import { printMessage } from '../src/message.ts';

// The promise of the checker: a translation that lost a variable, an element, a plural form or a number is never
// accepted. So a good translation is damaged in one place, in every way a model does it, and must be rejected.

type Choice = MessageNode & { type: 'choice' };
const words = (list: readonly string[]) =>
  fc.array(fc.constantFrom(...list), { minLength: 1, maxLength: 4 }).map((w) => w.join(' '));
const ENGLISH = ['open', 'the', 'file', 'before', 'you', 'share', 'it', 'again'];
const GERMAN = ['öffne', 'die', 'Datei', 'bevor', 'du', 'sie', 'noch', 'teilst'];

/** The same message twice: the source, and a correct German translation of it. */
type Both = { readonly from: MessageNode[]; readonly to: MessageNode[] };
const line = fc.tuple(words(ENGLISH), words(GERMAN)).map(
  ([a, b]): Both => ({
    from: [{ type: 'text', value: ` ${a} ` }],
    to: [{ type: 'text', value: ` ${b} ` }],
  }),
);
const variable =
  (name: string) =>
  (both: Both): Both => ({
    from: [...both.from, { type: 'variable', name }],
    to: [{ type: 'variable', name }, ...both.to],
  });
const plain = fc
  .tuple(line, fc.subarray(['name', 'team', 'date']))
  .map(([both, names]) => names.reduce((all, name) => variable(name)(all), both));
const inTag =
  (id: number) =>
  (both: Both): Both => ({
    from: [{ type: 'tag', id, children: both.from }],
    to: [{ type: 'tag', id, children: both.to }],
  });
const join = (parts: readonly Both[], order: readonly number[]): Both => ({
  from: parts.flatMap(({ from }) => from),
  to: order.flatMap((index) => parts[index]?.to ?? []),
});
const counted = fc.tuple(line, line).map(([one, other]): Both => {
  const choice = (a: MessageNode[], b: MessageNode[]): Choice => ({
    type: 'choice',
    kind: 'plural',
    name: 'count',
    cases: {
      one: [{ type: 'count', name: 'count' }, ...a],
      other: [{ type: 'count', name: 'count' }, ...b],
    },
  });
  return { from: [choice(one.from, other.from)], to: [choice(one.to, other.to)] };
});
/** A tag, a plural and a line, which the translation puts in another order. */
const message = fc
  .tuple(plain.map(inTag(0)), counted, plain, line.map(inTag(1)))
  .chain((parts) =>
    fc
      .shuffledSubarray([0, 1, 2, 3], { minLength: 4 })
      .map((order) => ({ ...join(parts, order), order })),
  );

const check = ({ from, to }: Both) =>
  checkTranslation({
    source: printMessage(from),
    target: printMessage(to),
    locale: 'de',
    sourceLocale: 'en',
  });
/** What only looks odd because the words are random. */
const aboutWords = /repetition|untranslated|too-long|variable-repeated/;
const rejects = (both: Both) =>
  check(both).issues.filter((i) => i.severity === 'reject' && !aboutWords.test(i.code));

/** Changes every node once, from the inside out. Null removes the node. */
const change = (
  nodes: readonly MessageNode[],
  edit: (node: MessageNode) => MessageNode | readonly MessageNode[] | null,
): MessageNode[] =>
  nodes.flatMap((node) => {
    let inner = node;
    if (node.type === 'tag') inner = { ...node, children: change(node.children, edit) };
    if (node.type === 'choice') {
      const cases = Object.entries(node.cases).map(([key, list]) => [key, change(list, edit)]);
      inner = { ...node, cases: Object.fromEntries(cases) };
    }
    const edited = edit(inner);
    return edited === null ? [] : [edited].flat();
  });

test('a correct translation in another order is not rejected', async () => {
  await fc.assert(
    fc.property(message, (both) => {
      expect(rejects(both)).toEqual([]);
    }),
    { numRuns: 500 },
  );
});

const withoutCase = (key: string) => (node: MessageNode) => {
  if (node.type !== 'choice') return node;
  const { [key]: _, ...cases } = node.cases;
  return { ...node, cases };
};
test.each<[string, (node: MessageNode) => MessageNode | readonly MessageNode[] | null]>([
  ['loses an element', (n) => (n.type === 'tag' && n.id === 0 ? n.children : n)],
  ['loses an element with its words', (n) => (n.type === 'tag' && n.id === 1 ? null : n)],
  ['empties an element', (n) => (n.type === 'tag' && n.id === 1 ? { ...n, children: [] } : n)],
  ['numbers an element wrong', (n) => (n.type === 'tag' && n.id === 1 ? { ...n, id: 7 } : n)],
  ['loses the number of a plural', (n) => (n.type === 'count' ? null : n)],
  [
    'writes the number of a plural as 2',
    (n) => (n.type === 'count' ? { type: 'text', value: '2' } : n),
  ],
  ['loses a plural form', withoutCase('one')],
  ['loses the plural', (n) => (n.type === 'choice' ? (n.cases.other ?? null) : n)],
  ['counts by another variable', (n) => (n.type === 'choice' ? { ...n, name: 'total' } : n)],
  ['makes a plural a choice', (n) => (n.type === 'choice' ? { ...n, kind: 'select' } : n)],
  [
    'adds a variable',
    (n) => (n.type === 'tag' && n.id === 1 ? [n, { type: 'variable', name: 'x' }] : n),
  ],
])('a translation that %s is rejected', async (_, edit) => {
  await fc.assert(
    fc.property(message, (both) => {
      expect(rejects({ ...both, to: change(both.to, edit) })).not.toEqual([]);
    }),
    { numRuns: 300 },
  );
});

test('a translation that loses or renames any variable is rejected', async () => {
  const withName = message.map((both) => {
    const named: Both = variable('owner')(both);
    return named;
  });
  await fc.assert(
    fc.property(withName, fc.boolean(), (both, rename) => {
      const to = change(both.to, (node) =>
        node.type === 'variable' && node.name === 'owner'
          ? rename
            ? { ...node, name: 'Besitzer' }
            : null
          : node,
      );
      expect(rejects({ ...both, to })).not.toEqual([]);
    }),
    { numRuns: 300 },
  );
});

test('a translation with another number, code or address is rejected', async () => {
  const digits = fc.integer({ min: 1000, max: 99_999_999 }).filter((n) => n % 10 !== 0);
  const value = fc.oneof(
    digits.map(String),
    fc
      .tuple(fc.integer({ min: 1, max: 99 }), fc.integer({ min: 1, max: 9 }))
      .map((n) => n.join('.')),
    fc.stringMatching(/^[a-z]{3,8}$/).map((name) => `${name}@acme.example`),
  );
  await fc.assert(
    fc.property(line, value, value, (both, right, wrong) => {
      fc.pre(right !== wrong && !wrong.includes(right) && !right.includes(wrong));
      const add = (text: string): MessageNode => ({ type: 'text', value: `${text}: ` });
      const from = [add(right), ...both.from];
      expect(rejects({ from, to: [add(right), ...both.to] })).toEqual([]);
      expect(rejects({ from, to: [add(wrong), ...both.to] })).not.toEqual([]);
    }),
    { numRuns: 500 },
  );
});
