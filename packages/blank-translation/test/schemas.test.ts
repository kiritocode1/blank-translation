import { Result } from 'effect';
import { expect, test } from 'vitest';
import { EditRequest, fromJson, PackageJson, TsConfig } from '../src/cli/schemas.ts';

test('a failure says what is wrong and where, on one line', () => {
  const wrong = fromJson(EditRequest)('{"id":"a","cases":{"one":3}}');
  expect(Result.isFailure(wrong) && wrong.failure).toMatch(/string.*at \["cases"\]\["one"\]/);
  expect(Result.isFailure(wrong) && wrong.failure).not.toContain('\n');
});

test.each([
  ['an edit', EditRequest, '{"id":"a","target":"Hallo","approve":true}', true],
  ['an edit without an id', EditRequest, '{"target":"Hallo"}', false],
  ['an edit with an empty id', EditRequest, '{"id":""}', false],
  ['an edit with a number as text', EditRequest, '{"id":"a","target":5}', false],
  ['no JSON', EditRequest, 'hello', false],
  ['nothing', EditRequest, '', false],
  ['null', EditRequest, 'null', false],
  ['a package.json with other fields', PackageJson, '{"type":"module","workspaces":[]}', true],
  ['dependencies as a list', PackageJson, '{"dependencies":["react"]}', false],
  ['a tsconfig that extends two files', TsConfig, '{"extends":["a","b"]}', true],
  [
    'an alias that is not a list',
    TsConfig,
    '{"compilerOptions":{"paths":{"@/*":"./src/*"}}}',
    false,
  ],
])('%s', (_, schema, json, valid) => {
  expect(Result.isSuccess(fromJson<unknown>(schema)(json))).toBe(valid);
});
