import * as fc from 'fast-check';
import { createElement, type FunctionComponent, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import * as runtime from '../src/react/client.ts';
import { transform } from '../src/transform/transform.ts';
import { findUnwrapped } from '../src/transform/unwrapped.ts';
import { wrapText } from '../src/transform/wrap.ts';
import { components } from './components.ts';

const wrap = (code: string) => wrapText(code, 'a.tsx');
/** What `wrap` makes of the content of a component that has its imports and its translator. */
const inside = (jsx: string) => {
  const head = `import { T, useT } from 'blank-translation/react';\nfunction A(props) {\n  const t = useT();\n  return <main>`;
  const { code, left } = wrap(`${head}${jsx}</main>;\n}`);
  return { jsx: code.slice(head.length, code.lastIndexOf('</main>')), why: left.map((l) => l.why) };
};

describe('elements', () => {
  test.each([
    ['a text', '<p>Hello</p>', '<p><T>Hello</T></p>'],
    [
      'a sentence with a link',
      '<p>Read <a href="/">this</a> now</p>',
      '<p><T>Read <a href="/">this</a> now</T></p>',
    ],
    [
      'a component that is a link',
      '<p>Read <Link>this</Link></p>',
      '<p><T>Read <Link>this</Link></T></p>',
    ],
    ['a variable', '<p>Hi {props.name}!</p>', '<p><T>Hi {props.name}!</T></p>'],
    ['an icon before a label', '<b><Icon /> Save</b>', '<b><Icon /><T> Save</T></b>'],
    ['an icon in a sentence', '<p>Press <Icon /> to go</p>', '<p><T>Press <Icon /> to go</T></p>'],
    [
      'an input in a label',
      '<label>Name <input /></label>',
      '<label><T>Name </T><input /></label>',
    ],
    ['line breaks', '<p>\n  Hello\n</p>', '<p>\n  <T>Hello</T>\n</p>'],
    [
      'a text around a list',
      '<div>One<ul><li>Two</li></ul>Three</div>',
      '<div><T>One</T><ul><li><T>Two</T></li></ul><T>Three</T></div>',
    ],
    [
      'a part that shows sometimes',
      '<div>One {ok && <p>Two</p>}</div>',
      '<div><T>One </T>{ok && <p><T>Two</T></p>}</div>',
    ],
    [
      'a list',
      '<ul>{all.map((a) => <li>Item {a}</li>)}</ul>',
      '<ul>{all.map((a) => <li><T>Item {a}</T></li>)}</ul>',
    ],
    ['the words of one element', '<p><b>Hello</b></p>', '<p><b><T>Hello</T></b></p>'],
    ['a fragment', '<>Hello</>', '<><T>Hello</T></>'],
    [
      'an option, which holds only text',
      '<option>One more</option>',
      "<option>{t('One more')}</option>",
    ],
  ])('%s', (_, before, after) => {
    expect(inside(before)).toEqual({ jsx: after, why: [] });
  });

  test.each([
    ['what is wrapped', '<p><T>Hello</T></p>'],
    ['a name', '<p translate="no">Blank Inc</p>'],
    ['code', '<pre>npm install</pre>'],
    ['a value alone', '<p>{props.name}</p>'],
    ['numbers and signs', '<p>{props.a} / 100</p>'],
  ])('leaves %s alone', (_, code) => {
    expect(inside(code)).toEqual({ jsx: code, why: [] });
  });

  test.each([
    ['a plural', "<p>{n} file{n === 1 ? '' : 's'}</p>", '<Plural value={n}'],
    ['one of two texts', "<p>{ok ? 'Yes' : 'No'}</p>", 'Put a <T> in each branch'],
    ['a word that shows sometimes', '<p>Hi {ok && <b>you</b>}</p>', 'cannot see'],
    ['a name in a sentence', '<p>By <i translate="no">Blank</i></p>', 'translate="no"'],
    ['an option with a value', '<option>Hi {name}</option>', "needs t('...')"],
  ])('leaves %s to a person, with the reason', (_, code, why) => {
    expect(inside(code)).toEqual({ jsx: code, why: [expect.stringContaining(why)] });
  });
});

describe('attributes', () => {
  test.each([
    ['a text', '<input placeholder="Search" />', "<input placeholder={t('Search')} />"],
    ['in braces', '<input placeholder={"Search"} />', "<input placeholder={t('Search')} />"],
    ['an entity', '<img alt="You &amp; me" />', "<img alt={t('You & me')} />"],
    ['quotes', '<img alt="It\'s me" />', '<img alt={t("It\'s me")} />'],
    [
      'a brace, which a message would read',
      '<img alt="a {b} c" />',
      `<img alt={t("a '{'b'}' c")} />`,
    ],
    [
      'in a sentence',
      '<p>Go <a title="Home page">home</a></p>',
      "<p><T>Go <a title={t('Home page')}>home</a></T></p>",
    ],
  ])('%s', (_, before, after) => {
    expect(inside(before)).toEqual({ jsx: after, why: [] });
  });

  test('leaves one that depends on a value', () => {
    const code = "<img alt={ok ? 'Yes' : 'No'} />";
    expect(inside(code)).toEqual({
      jsx: code,
      why: [expect.stringContaining('depends on a value')],
    });
  });
});

describe('a component that takes only plain text', () => {
  const use = `\nexport function Page() {\n  return <Reveal>Hello there</Reveal>;\n}`;
  test.each([
    [
      'says so in its type',
      'function Reveal({ children }: { children: string }) { return <p>{children}</p>; }',
    ],
    [
      'says so in a type below',
      'const Reveal = (props: Props) => <p>{props.children}</p>;\ntype Props = { children: string };',
    ],
    [
      'splits it',
      "const Reveal = memo(({ children }) => children.split('').map((c) => <i>{c}</i>));",
    ],
  ])('gets t(): %s', (_, component) => {
    expect(wrap(component + use).code).toContain("return <Reveal>{t('Hello there')}</Reveal>;");
  });

  test('is known in every file', () => {
    expect(wrapText(use, 'b.tsx', new Set(['Reveal'])).code).toContain("{t('Hello there')}");
    expect(wrap(use).code).toContain('<Reveal><T>Hello there</T></Reveal>');
  });

  test('that takes anything gets <T>', () => {
    const code = `function Reveal({ children }: { children: ReactNode }) { return <p>{children}</p>; }${use}`;
    expect(wrap(code).code).toContain('<Reveal><T>Hello there</T></Reveal>');
  });
});

describe('the translator and the imports', () => {
  test('are added in the style of the file', () => {
    const before = `"use client"

import { useState } from "react"

export function Search() {
  const [text] = useState("")
  return <input placeholder="Search files" />
}
`;
    expect(wrap(before).code).toBe(`"use client"

import { useState } from "react"
import { useT } from "blank-translation/react"

export function Search() {
  const t = useT()
  const [text] = useState("")
  return <input placeholder={t("Search files")} />
}
`);
  });

  test('stay below "use client" in a file without imports', () => {
    expect(wrap(`'use client';\n\nexport const A = () => <p>Hi</p>;`).code).toBe(
      `'use client';\n\nimport { T } from 'blank-translation/react';\n\nexport const A = () => <p><T>Hi</T></p>;`,
    );
  });

  test('use what is there, also under another name', () => {
    const { code } = wrap(
      `import { T as Text, useT } from 'blank-translation/react';\nfunction A() { const tr = useT(); return <p title="One">Two</p>; }`,
    );
    expect(code).toContain(`const tr = useT(); return <p title={tr('One')}><Text>Two</Text></p>`);
    expect(code.match(/import/g)).toHaveLength(1);
  });

  test('add to an import that is there', () => {
    const { code } = wrap(
      `import { useT } from 'blank-translation/react';\nfunction A() { const t = useT(); return <p title={t('One')}>Two</p>; }`,
    );
    expect(code).toContain(`import { useT, T } from 'blank-translation/react';`);
  });

  test.each([
    [
      'an arrow function',
      'const A = () => <img alt="One" />;',
      "const A = () => {\n  const t = useT();\n  return <img alt={t('One')} />;\n};",
    ],
    [
      'one in parentheses',
      'const A = () => (<img alt="One" />);',
      "return (<img alt={t('One')} />);\n};",
    ],
    [
      'one in memo()',
      'const A = memo(() => <img alt="One" />);',
      'memo(() => {\n  const t = useT();',
    ],
    ['a default export', 'export default () => <img alt="One" />;', 'const t = useT();'],
    [
      'a callback, in its component',
      'function A() {\n  return l.map(() => <img alt="One" />);\n}',
      'function A() {\n  const t = useT();\n',
    ],
  ])('go into the component: %s', (_, before, after) => {
    expect(wrap(before).code).toContain(after);
  });

  test('a server component gets getT()', () => {
    const { code } = wrap('export async function Page() {\n  return <img alt="One" />;\n}');
    expect(code).toContain("import { getT } from 'blank-translation/server';");
    expect(code).toContain('  const t = await getT();\n  return');
  });

  test.each([
    ['outside of a component', 'const a = <img alt="One" />;', 'outside of a component'],
    ['in a helper', 'function row() { return <img alt="One" />; }', 'outside of a component'],
    [
      'where t is something else',
      'function A({ t }) { return <img alt="One" title={t} />; }',
      'already uses the name t',
    ],
  ])('are not added %s', (_, code, why) => {
    const result = wrap(code);
    expect(result.code).toBe(code);
    expect(result.left).toEqual([expect.objectContaining({ why: expect.stringContaining(why) })]);
  });

  test.each([
    ['an import', "import { T } from 'three';\nconst A = () => <p>Hi</p>;"],
    ['a prop', 'const A = ({ T }) => <p>Hi</p>;'],
    ['a variable in a component', 'function A() {\n  const T = pick();\n  return <p>Hi</p>;\n}'],
    ['its own useT', 'function useT() {}\nconst A = () => <p title="One" />;'],
    [
      'a prop that hides our import',
      "import { T } from 'blank-translation/react';\nconst A = ({ T }) => <p>Hi</p>;\nconst B = () => <T>Yo</T>;",
    ],
  ])('a file where T or useT is %s is left alone, with the reason', (_, code) => {
    const { left, ...result } = wrap(code);
    expect(result).toEqual({ code, count: 0 });
    expect(left).toEqual([
      expect.objectContaining({ why: expect.stringContaining('has its own') }),
    ]);
  });

  test('a file with its own T and no text is not mentioned', () => {
    const code = 'const A = ({ T }) => <T />;';
    expect(wrap(code)).toEqual({ code, count: 0, left: [] });
  });

  test('a type called T is no value, and our T under another name is free', () => {
    expect(wrap('const A = <T,>({ of }: { of: T }) => <p>Hi</p>;').code).toContain(
      '<p><T>Hi</T></p>',
    );
    const named =
      "import { T as Text } from 'blank-translation/react';\nconst A = ({ T }) => <p>Hi</p>;";
    expect(wrap(named).code).toContain('<p><Text>Hi</Text></p>');
  });
});

// ---- The page stays the same ----

const words = fc.constantFrom(
  ...[
    'Hello',
    'you have',
    "it's",
    'a  b',
    'x &lt; y',
    '&amp;',
    '&nbsp;',
    'é',
    '#',
    "don''t",
    ',',
    '.',
    '"q"',
  ],
  ...['\\', '&#123;name&#125;', '日本', '/ 100'],
);
const space = fc.constantFrom('', ' ', '  ', '\n', '\n    ', ' \n', '\t', ' \n\n ');
const text = fc
  .tuple(fc.array(fc.tuple(space, words), { minLength: 1, maxLength: 3 }), space)
  .map(([list, end]) => list.flat().join('') + end);
const other = fc.constantFrom(
  ...[
    '{props.name}',
    '{props.n}',
    "{' '}",
    "{'lit {x}'}",
    '{/* note */}',
    '{props.node}',
    '{props.nothing}',
  ],
  ...[
    '<br />',
    '<props.Icon />',
    '<input placeholder="Type {here}" />',
    '<img alt="It\'s &amp; me" />',
  ],
  ...["{props.ok ? 'Yes' : 'No'}", '<option>One two</option>', '<i translate="no">Blank Inc</i>'],
  ...['{props.ok && <b>now</b>}', '<textarea defaultValue="x" />', '<code>npm i</code>'],
);
const { child } = fc.letrec<{ child: string }>((tie) => {
  const content = fc.array(tie('child'), { maxLength: 3 }).map((list) => list.join(''));
  return {
    child: fc.oneof(
      { maxDepth: 4 },
      { arbitrary: text, weight: 5 },
      { arbitrary: other, weight: 3 },
      content.map((c) => `<b>${c}</b>`),
      content.map((c) => `<a href="/x" title="Go there">${c}</a>`),
      content.map((c) => `<div>${c}</div>`),
      content.map((c) => `<section aria-label="Part one">${c}</section>`),
      content.map((c) => `<>${c}</>`),
      content.map((c) => `{props.ok && <div>${c}</div>}`),
      content.map((c) => `{props.list.map((one) => <div key={one}>${c}</div>)}`),
      content.map((c) => `<props.Box>${c}</props.Box>`),
    ),
  };
});
const body = fc.array(child, { minLength: 1, maxLength: 4 }).map((list) => list.join(''));

const props = {
  name: 'Ada {x} <b>',
  n: 1,
  ok: true,
  nothing: null,
  list: ['first', 'second'],
  node: createElement('u', null, 'node'),
  Icon: () => createElement('hr'),
  Box: ({ children }: { children: ReactNode }) => createElement('article', null, children),
};
const html = (component: FunctionComponent<object> | undefined) =>
  renderToStaticMarkup(component ? createElement(component, props) : 'nothing').replace(
    /[ \t]+/g,
    ' ',
  );

test('a page looks the same after wrap, and a second wrap finds nothing to do', async () => {
  const batch = fc.array(body, { minLength: 100, maxLength: 100 });
  let wrapped = 0;
  await fc.assert(
    fc.asyncProperty(batch, async (bodies) => {
      const list = bodies.map(
        (one, i) => `function C${i}(props: any) { return <main>${one}</main>; }`,
      );
      // With an import, so that it is compiled as a module.
      const code = `import {} from 'react';\n${list.join('\n')}\nconst A = [${bodies.map((_, i) => `C${i}`).join(', ')}];`;
      const result = wrap(code);
      wrapped += result.count;
      const again = wrap(result.code);
      expect(again).toMatchObject({ code: result.code, count: 0 });
      // What find still lists is what wrap left to a person.
      const listed = findUnwrapped(result.code, 'a.tsx').filter(({ kind }) => kind !== 'string');
      expect(listed.length).toBeLessThanOrEqual(again.left.length);
      const [before, after] = await Promise.all([
        components(code, {}),
        components(transform(result.code, 'a.tsx')?.code ?? '', runtime),
      ]);
      for (const [i, source] of bodies.entries())
        expect(html(after[i]), source).toBe(html(before[i]));
    }),
    { numRuns: 20, endOnFailure: true },
  );
  expect(wrapped).toBeGreaterThan(2_500);
}, 60_000);
