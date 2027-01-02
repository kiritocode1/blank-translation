import { expect, test } from 'vitest';
import { findUnwrapped } from '../src/transform/unwrapped.ts';

const find = (code: string) =>
  findUnwrapped(code, 'a.tsx').map(({ kind, line, code: text }) => `${kind} ${line} ${text}`);
const IMPORT = "import { T, useT } from 'blank-translation/react';";

test('lists an element once, with the elements inside its sentence', () => {
  expect(
    find('const a = <div>\n  <p>Read our <a href="/p">policy</a> now</p>\n  <b>{n}</b></div>;'),
  ).toEqual(['element 2 <p>Read our <a href="/p">policy</a> now</p>']);
});

test('finds text that depends on a value, and elements in a list', () => {
  expect(find("const a = <p>{ok ? 'Yes' : 'No'}</p>;")).toEqual([
    "element 1 <p>{ok ? 'Yes' : 'No'}</p>",
  ]);
  expect(find('const a = <ul>{items.map((i) => <li>Item {i}</li>)}</ul>;')).toEqual([
    'element 1 <li>Item {i}</li>',
  ]);
});

test('finds the attributes that people read, also inside an element that is listed', () => {
  expect(
    find('const a = <p className="Big Red">Hi <input type="text" placeholder="Search" /></p>;'),
  ).toEqual([
    'element 1 <p>Hi <input type="text" placeholder="Search" /></p>',
    'attribute 1 placeholder="Search"',
  ]);
});

test('finds strings that look like a sentence', () => {
  expect(
    find(`const labels = { active: 'In progress', id: 'in-progress', one: 'Done' };
const go = () => alert(\`Sent to \${name}\`);`),
  ).toEqual(["string 1 'In progress'", expect.stringContaining('string 2 `Sent to')]);
});

test('reads a .js file with JSX, and leaves one without it alone', () => {
  const kinds = (code: string) => findUnwrapped(code, 'a.js').map(({ kind }) => kind);
  expect(kinds('const a = <p>Hello</p>;')).toEqual(['element']);
  expect(kinds("const a = 'Server is ready';")).toEqual([]);
});

test('leaves out what is wrapped, and what is not for people', () => {
  expect(
    find(`${IMPORT}
type Name = 'Not this';
function A() {
  const t = useT();
  console.log('Not this one');
  if (!t) throw new Error('Not this either');
  return <p title={t('Hello there')}><T>Hi <b>you</b></T>{ok ? <T>Yes</T> : null}
    <code>Not code</code><span translate="no" title="Blank Inc">Blank Inc</span> · {t('Good day')}</p>;
}`),
  ).toEqual([]);
});
