import { describe, expect, test } from 'vitest';
import { transform } from '../src/transform/transform.ts';

const IMPORT = `import { T, Plural, Select, useT } from 'blank-translation/react';\n`;
const run = (code: string, file = 'src/page.tsx') => {
  const result = transform(IMPORT + code, file);
  if (!result) throw new Error('nothing to transform');
  return result;
};
const source = (jsx: string) => run(`const a = <T>${jsx}</T>;`).messages.at(-1)?.source;

describe('messages', () => {
  test.each([
    ['text', 'Save', 'Save'],
    ['variable', 'Hi {user.name}', 'Hi {name}'],
    ['the same variable twice', '{a.name} and {a.name}', '{name} and {name}'],
    ['two variables with one name', '{a.name} and {b.name} met', '{name} and {name2} met'],
    ['function calls', '{formatDate(day)} for {name.trim()}', '{formatDate} for {name}'],
    ['elements', 'Read <a href="/x">the <b>guide</b></a>', 'Read <x0>the <x1>guide</x1></x0>'],
    ['empty element', 'One<br />two', 'One<x0/>two'],
    ['fragment', 'One <>and two</>', 'One and two'],
    ['comment', 'One {/* note */}two', 'One two'],
    ['entity', 'Tom &amp; Ada&nbsp;Co', 'Tom & Ada\u00a0Co'],
    ['quoted space', 'Read{" "}\n  <b>this</b>', 'Read <x0>this</x0>'],
    ['wrapped lines', '\n  One\n  two\n', 'One two'],
    ['non-breaking spaces at the ends', '&nbsp;Hi&nbsp;', '\u00a0Hi\u00a0'],
    ['line break in a string', 'One{"\\n"}two', 'One\ntwo'],
    ['$ in a name', 'Hi {user$} and {$a$b}', 'Hi {user} and {ab}'],
    ['a list without text of its own', 'For {items.map((i) => <b key={i}>{i}</b>)}', 'For {items}'],
    ['a list with its own <T>', 'For {items.map((i) => <T key={i}>one</T>)}', 'For {items}'],
    ['apostrophe', "It's here", "It's here"],
    ['literal brace', "Type {'{name}'}", "Type '{'name'}'"],
    [
      'plural',
      '<Plural value={count} one="# file" other="# files" /> left',
      '{count, plural, one {# file} other {# files}} left',
    ],
    [
      'plural with elements',
      '<Plural value={n} one={<b># file</b>} other={<><b>#</b> files</>} />',
      '{n, plural, one {<x0># file</x0>} other {<x1>#</x1> files}}',
    ],
    [
      'select',
      '<Select value={role} admin="Admin #1" other="Member" />',
      '{role, select, admin {Admin #1} other {Member}}',
    ],
    [
      'select in a plural',
      '<Plural value={n} one="# file" other={<Select value={kind} photo="# photos" other="# files" />} />',
      '{n, plural, one {# file} other {{kind, select, photo {# photos} other {# files}}}}',
    ],
    [
      'plural in a plural',
      '<Plural value={n} one="# folder" other={<Plural value={m} one="# file" other="# files" />} />',
      '{n, plural, one {# folder} other {{m, plural, one {# file} other {# files}}}}',
    ],
  ])('%s', (_, jsx, expected) => {
    expect(source(jsx)).toBe(expected);
  });

  test('the key depends on the text and the context, not on the place', () => {
    const id = (code: string, file?: string) => run(code, file).messages[0]?.id;
    const open = id('const a = <T>Open</T>;');
    expect(open).toMatchInlineSnapshot(`"c0ccf75e1cdd451b"`);
    expect(id('\n\nconst b = <p><T>Open</T></p>;', 'other.tsx')).toBe(open);
    expect(id('const a = <T context="adjective">Open</T>;')).not.toBe(open);
  });

  test('keeps outer spaces in the page and out of the message', () => {
    const { code, messages } = run('const a = <p><T>Hello </T><b>Ada</b></p>;');
    expect(messages[0]?.source).toBe('Hello');
    expect(code).toContain(' after');
  });

  test('ignores text without words', () => {
    expect(run('const a = <T>{count} / {total}</T>;').messages).toEqual([]);
  });

  test('follows renamed imports and leaves other components alone', () => {
    const code = `import { T as Text } from 'blank-translation/react'; const a = <><Text>Hi</Text><T>No</T></>;`;
    const result = transform(code, 'a.tsx');
    expect(result?.messages.map((m) => m.source)).toEqual(['Hi']);
    expect(result?.code).toContain('<T>No</T>');
  });

  test('keeps line numbers', () => {
    const { code } = run('const a = <T>\n  One\n  <b>two</b>\n</T>;\nconst marker = 1;');
    expect(code.split('\n').findIndex((line) => line.includes('marker'))).toBe(5);
  });
});

describe('t()', () => {
  test('adds the key', () => {
    const { code, messages } = run(
      "function A() { const t = useT(); return t('Search files') + t('Hi {name}', { name }); }",
    );
    expect(messages.map((m) => m.source)).toEqual(['Search files', 'Hi {name}']);
    expect(code).toContain(`t('Search files', undefined, "${messages[0]?.id}")`);
    expect(code).toContain(`t('Hi {name}', { name }, "${messages[1]?.id}")`);
  });

  test('works in an attribute inside <T>', () => {
    const { code, messages } = run(
      `function A() { const t = useT(); return <T>See <img alt={t('A cat')} /></T>; }`,
    );
    expect(messages.map((m) => m.source).sort()).toEqual(['A cat', 'See <x0/>']);
    expect(code).toContain(`alt={t('A cat', undefined, "`);
  });

  test('leaves another function called t alone', () => {
    const { messages } = run(
      `function A() { const t = useT(); return t('Yes'); }
       function B(t) { return t('No'); }
       function C() { const t = useT(); return [1].map((t) => t('No')); }
       const t = (x) => x; t('No');`,
    );
    expect(messages.map((m) => m.source)).toEqual(['Yes']);
  });

  test('leaves props.t alone when another props hides it', () => {
    const code = `import { type Translate } from 'blank-translation/react';
      function A(props: { t: Translate }) {
        props.t('Yes');
        [1].map((props) => props.t('No'));
        const go = (other: { t: Translate }) => { const props = other; return props.t('No'); };
        return go;
      }`;
    expect(transform(code, 'a.tsx')?.messages.map((m) => m.source)).toEqual(['Yes']);
  });

  test.each([
    ['a direct call', "function A() { return useT()('Home'); }"],
    ['a cast', "function A() { const t = useT() as Translate; return t('Home'); }"],
    ['a later value', "function A() { let t; t = useT(); return t('Home'); }"],
    ['a typed helper', "const label = (t: Translate) => t('Home');"],
    ['a typed prop', "function Row({ t }: { t: Translate }) { return t('Home'); }"],
    ['a renamed prop', "const Row = ({ t: tr }: Readonly<{ t: Translate }>) => tr('Home');"],
    [
      'a prop with a type alias',
      "type Props = { id: string } & { t: Translate };\nfunction Row({ t }: Props) { return t('Home'); }",
    ],
    [
      'props.t with an interface',
      "interface Base { t: Translate }\ninterface Props extends Base { id: string }\nfunction Row(props: Props) { return props.t('Home'); }",
    ],
    ['a trailing comma', "function A() { const t = useT(); return t(\n'Home',\n); }"],
    ['extra brackets', "function A() { const t = useT(); return t(('Home')); }"],
    [
      'a switch case',
      "function A() { switch (x) { case 1: const t = useT(); return t('Home'); } }",
    ],
    [
      'a later value in a switch case',
      "function A() { switch (x) { case 1: let t; t = useT(); return t('Home'); } }",
    ],
  ])('finds %s', (_, code) => {
    const imports = `import { useT, type Translate } from 'blank-translation/react';\n`;
    const result = transform(imports + code, 'a.tsx');
    expect(result?.messages.map((m) => m.source)).toEqual(['Home']);
    expect(result?.code).toMatch(/'Home'[)\s]*,\s*undefined, "[0-9a-f]{16}"\)/);
  });

  test.each([
    ['a for...of loop', 'for (const t of list) t(x);'],
    ['a for...in loop', 'for (const t in list) t(x);'],
    ['a for loop', 'for (let t = first; t; t = t.next) t(x);'],
    ['a catch', 'try { run(); } catch (t) { t(x); }'],
    ['a nested function', '{ function t(x) { return x; } t(x); }'],
    ['a switch case', 'switch (x) { case 1: const t = other; t(x); }'],
  ])('leaves another t from %s alone', (_, body) => {
    const { messages } = run(`function A() { const t = useT(); ${body} return t('Home'); }`);
    expect(messages.map((m) => m.source)).toEqual(['Home']);
  });

  test('an assignment in one case of a switch does not change another case', () => {
    const code =
      "function A(x) { let t = useT(); switch (x) { case 1: return t('Home'); case 2: t = other; } }";
    expect(run(code).messages.map((m) => m.source)).toEqual(['Home']);
  });

  test('the value of a switch keeps the scope from before its cases', () => {
    const code =
      "function A(t, x) { switch (t(x)) { case 1: const t = useT(); return t('Home'); } }";
    expect(run(code).messages.map((m) => m.source)).toEqual(['Home']);
  });

  test.each([
    ['Promise.all', "const [user, t] = await Promise.all([getUser(), getT()]); return t('Home');"],
    ['a direct call', "return (await getT())('Home');"],
  ])('finds getT() with %s', (_, body) => {
    const code = `import { getT } from 'blank-translation/server'; export default async function P() { ${body} }`;
    expect(transform(code, 'a.tsx')?.messages[0]?.source).toBe('Home');
  });

  test('explains useT() in an async component', () => {
    expect(() => run("async function A() { const t = useT(); return t('Hi'); }")).toThrow(
      'await getT()',
    );
    expect(() =>
      run("function A() { const t = useT(); return async () => t('Hi'); }"),
    ).not.toThrow();
  });

  test('names the file with a syntax error', () => {
    expect(() => run('const a = <T>;')).toThrow('src/page.tsx');
  });

  test('finds await getT()', () => {
    const code = `import { getT } from 'blank-translation/server';
      export async function generateMetadata() { const t = await getT(); return { title: t('Home') }; }`;
    expect(transform(code, 'page.ts')?.messages[0]?.source).toBe('Home');
  });
});

describe('mistakes', () => {
  test.each([
    [
      'hidden text',
      "<T>{isNew ? 'New' : 'Old'} file</T>",
      'src/page.tsx:2 has text that <T> cannot see',
    ],
    ['hidden element', '<T>Hi {ok && <b>you</b>}</T>', 'cannot see'],
    ['hidden list', '<T>{items.map((i) => <b>Item {i}</b>)}</T>', 'cannot see'],
    ['hidden optional list', '<T>{items?.map((i) => <b>Item {i}</b>)}</T>', 'cannot see'],
    ['hidden block list', '<T>{items.map((i) => { return <b>Item {i}</b>; })}</T>', 'cannot see'],
    [
      'odd option name',
      '<T><Select value={x} $a="A" other="B" /></T>',
      'cannot be the name of an option',
    ],
    ['nested <T>', '<T>One <T>two</T></T>', 'inside another <T>'],
    ['wrong plural form', '<T><Plural value={n} single="a" other="b" /></T>', 'not a plural form'],
    ['no other', '<T><Plural value={n} one="a" /></T>', 'needs an "other" text'],
    ['changing context', '<T context={x}>Hi</T>', 'must be fixed text'],
  ])('%s', (_, jsx, message) => {
    expect(() => run(`const a = ${jsx};`)).toThrow(message);
  });

  test.each([
    ['changing text', 't(text)', 'needs fixed text'],
    ['elements', "t('Hi <x0>you</x0>')", 'Use <T> for elements'],
    ['malformed', "t('Hi {')", 'malformed message'],
  ])('t() with %s', (_, call, message) => {
    expect(() => run(`function A() { const t = useT(); return ${call}; }`)).toThrow(message);
  });

  test('shows every mistake of a file at once, each with its code and the fix', () => {
    const code = `function A({ ok, n, title }) {
  const t = useT();
  return <p>
    <T>{ok ? 'Yes' : 'No'}</T>
    <T>{n} file{n === 1 ? '' : 's'}</T>
    <T>{items.map((i) => <b>Item {i}</b>)}</T>
    {t(title)}
  </p>;
}`;
    let message = '';
    try {
      run(code);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message.split('\n')).toEqual([
      expect.stringMatching(/^src\/page\.tsx:5 .*<T>Yes<\/T>/),
      "    {ok ? 'Yes' : 'No'}",
      expect.stringMatching(/^src\/page\.tsx:6 .*<Plural value=\{n\}/),
      "    {n === 1 ? '' : 's'}",
      expect.stringMatching(/^src\/page\.tsx:7 .*inside the list/),
      '    {items.map((i) => <b>Item {i}</b>)}',
      expect.stringMatching(/^src\/page\.tsx:8 t\(\) needs fixed text/),
      '    t(title)',
    ]);
  });

  test.each([
    ['n === 1', true],
    ['items.length > 1', true],
    ['n > 10', false],
    ['n % 2 === 1', false],
    ['n === 0', false],
  ])('suggests <Plural> for %s: %s', (condition, plural) => {
    const broken = () => run(`const a = <T>{${condition} ? 'one' : 'two'}</T>;`);
    expect(broken).toThrow(plural ? '<Plural value=' : 'Put a <T> in each branch');
  });

  test('warns about a <T> without text of its own', () => {
    expect(run('const a = <T>{title}</T>;').warnings).toEqual([
      expect.stringContaining('src/page.tsx:2 <T> has no fixed text here'),
    ]);
    expect(run('const a = <T>Hi {name}</T>;').warnings).toEqual([]);
  });

  test('warns when JSX joins two words', () => {
    expect(run('const a = <T>Please read\n  <b>this</b></T>;').warnings[0]).toContain(
      'two words join',
    );
    expect(run('const a = <T><b>Now</b>\n  read</T>;').warnings).toHaveLength(1);
    expect(run('const a = <T>\n  Read <b>this</b>\n</T>;').warnings).toEqual([]);
  });
});
