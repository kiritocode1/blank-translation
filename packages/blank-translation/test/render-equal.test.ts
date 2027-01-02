import * as fc from 'fast-check';
import {
  createElement,
  Fragment,
  type FunctionComponent,
  isValidElement,
  type ReactNode,
} from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';
import { expect, test } from 'vitest';
import * as runtime from '../src/react/client.ts';
import { transform } from '../src/transform/transform.ts';

// Putting text in <T> must not change the page in the source language. So random JSX is rendered twice: as plain
// React, where <T> only returns its children, and through the real transform, in the way Vite gets it (a key) and
// in the way Next.js gets it (the translations in the code). The HTML must be the same.

const words = fc.constantFrom(
  ...[
    'Hello',
    'you have',
    "it's",
    "quote' mark",
    'a  b',
    'x &lt; y',
    '&amp;',
    '&nbsp;',
    'é',
    '#',
    "don''t",
  ],
  ...[
    '|',
    'plural',
    ',',
    '.',
    '3',
    '"q"',
    '\\',
    '&#123;name&#125;',
    '&lt;x0&gt;',
    '日本',
    'e\u0301',
    '👩‍👧',
  ],
);
const space = fc.constantFrom('', ' ', '  ', '\n', '\n    ', ' \n', '\t', ' \n\n ', '\r\n');
const text = fc
  .tuple(fc.array(fc.tuple(space, words), { minLength: 1, maxLength: 3 }), space)
  .map(([list, end]) => list.flat().join('') + end);
const value = fc.constantFrom(
  ...[
    '{props.name}',
    '{props.n}',
    "{' '}",
    "{'lit {x}'}",
    "{\"it's '{'\"}",
    '{42}',
    '{/* note */}',
  ],
  ...[
    '{props.user.name}',
    '{props.list[0]}',
    '{props.add(1)}',
    '{props.name as string}',
    '{props.nothing}',
  ],
  ...['{props.node}', '{-0.5}', '{`tick`.length}', '{<i>in</i>}'],
);
const element = fc.constantFrom(
  ...[
    '<br />',
    '<br/>\n',
    '<img alt="" src="a" />',
    '<props.Comp x={1} />',
    '<input disabled {...props.rest} />',
  ],
);
const short = fc.constantFrom('# file', 'one thing', "it's #", '', '# and #');
const { child } = fc.letrec<{ child: string }>((tie) => {
  const inside = fc.array(tie('child'), { maxLength: 3 }).map((list) => list.join(''));
  return {
    child: fc.oneof(
      { maxDepth: 3 },
      { arbitrary: text, weight: 4 },
      { arbitrary: value, weight: 3 },
      element,
      inside.map((c) => `<b>${c}</b>`),
      inside.map((c) => `<a href="/x" title={props.name}>${c}</a>`),
      inside.map((c) => `<>${c}</>`),
      fc.tuple(short, short).map(([a, b]) => `<Plural value={props.n} one="${a}" other="${b}" />`),
      fc
        .tuple(inside, inside)
        .map(([a, b]) => `<Plural value={props.many} one={<>${a}</>} other={<>${b}</>} />`),
      inside.map((c) => `<Select value={props.role} admin="boss" other={<>${c}</>} />`),
    ),
  };
});
const body = fc.array(child, { minLength: 1, maxLength: 4 }).map((list) => list.join(''));

const props = {
  name: 'Ada {x} <b>',
  n: 1,
  many: 1234,
  user: { name: "O'Neil" },
  list: ['first'],
  add: (x: number) => x + 1,
  nothing: null,
  node: createElement('u', null, 'node'),
  role: 'user',
  Comp: () => createElement('hr'),
  rest: { type: 'text' },
};

/** `#` in the text of a plural is its number, also in a `<Select>` inside it, but not in a `<Plural>` inside it. */
function count(node: ReactNode, number: string): ReactNode {
  if (typeof node === 'string') return node.split('#').join(number);
  if (Array.isArray(node))
    return node.map((one, key) => createElement(Fragment, { key }, count(one, number)));
  if (!isValidElement<Record<string, ReactNode>>(node) || node.type === plain.Plural) return node;
  const inner = Object.entries(node.props).filter(
    ([name]) => name === 'children' || (node.type === plain.Select && name !== 'value'),
  );
  const changed = inner.map(([name, content]) => [name, count(content, number)]);
  return createElement(node.type, { ...node.props, ...Object.fromEntries(changed) });
}
type Cases = { value: number | string; other: ReactNode } & Record<string, ReactNode>;
const plain = {
  T: ({ children }: { children: ReactNode }) => children,
  Select: (cases: Cases) => cases[String(cases.value)] ?? cases.other,
  Plural: (cases: Cases) => {
    const n = Number(cases.value);
    const form = new Intl.PluralRules('en').select(n);
    return count(cases[form] ?? cases.other, new Intl.NumberFormat('en').format(n));
  },
};

async function components(code: string, scope: object): Promise<FunctionComponent<object>[]> {
  const { code: js } = await transformWithOxc(code, 'app.tsx', { jsx: { runtime: 'automatic' } });
  const names = ['_jsx', '_jsxs', '_Fragment', ...Object.keys(scope)];
  const script = `${js.replace(/^import .*$/gm, '')}; return A;`;
  return new Function(...names, script)(jsx.jsx, jsx.jsxs, jsx.Fragment, ...Object.values(scope));
}

/** A browser shows a run of spaces as one. */
const html = (component: FunctionComponent<object> | undefined) =>
  renderToStaticMarkup(component ? createElement(component, props) : 'nothing').replace(
    /[ \t]+/g,
    ' ',
  );

test('a page looks the same with and without the transform', async () => {
  // Many in one file, because compiling each alone would take most of the time.
  const batch = fc.array(body, { minLength: 150, maxLength: 150 });
  await fc.assert(
    fc.asyncProperty(batch, async (bodies) => {
      const list = bodies.map((one) => `(props: any) => <p><T>${one}</T></p>`);
      const code = `import { T, Plural, Select } from 'blank-translation/react';\nconst A = [${list.join(',\n')}];`;
      const [react, vite, next] = await Promise.all([
        components(code, plain),
        components(transform(code, 'a.tsx')?.code ?? '', runtime),
        components(transform(code, 'a.tsx', () => ({}))?.code ?? '', runtime),
      ]);
      for (const [i, source] of bodies.entries()) {
        const expected = html(react[i]);
        expect(html(vite[i]), source).toBe(expected);
        expect(html(next[i]), source).toBe(expected);
      }
    }),
    // A failure names its JSX already, and making 150 bodies smaller takes minutes.
    { numRuns: 20, endOnFailure: true },
  );
}, 60_000);
