import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type ParserPlugin, parse } from '@babel/parser';
import type * as t from '@babel/types';
import { BlankTranslationError } from './errors.ts';

/** Where the setup file can be, in the order they are tried. */
const SETUP_FILES = ['ts', 'mts', 'js', 'mjs'].flatMap((end) => [
  `translation.${end}`,
  `src/translation.${end}`,
]);

/** The setup file of the app in `root`, such as `src/translation.ts`. */
export const findSetupFile = (root: string): string | undefined =>
  SETUP_FILES.find((name) => existsSync(resolve(root, name)));

/**
 * The folder of the translation files, as a full path. The setup file decides it. A plugin reads it from
 * there without running the file, which would load the models into the bundler. `given` is the plugin's own
 * option, for an app whose setup file has another name.
 *
 * @throws {BlankTranslationError} `invalid-config` when the setup file computes the folder.
 */
export function localeDirectory(root: string, given?: string): string {
  const file = given === undefined ? findSetupFile(root) : undefined;
  return resolve(root, given ?? (file && readDirectory(resolve(root, file), file)) ?? 'locales');
}

function readDirectory(path: string, name: string): string | undefined {
  const code = readFileSync(path, 'utf8');
  // Most apps use the default, and then the file is not parsed.
  if (!code.includes('directory')) return undefined;
  const plugins: ParserPlugin[] = ['typescript'];
  const { program } = parse(code, { sourceType: 'module', plugins, errorRecovery: true });
  for (const call of setupCalls(program)) {
    const [config] = call.arguments;
    if (config?.type !== 'ObjectExpression') continue;
    for (const property of config.properties) {
      if (property.type !== 'ObjectProperty' || property.computed) continue;
      const { key, value } = property;
      if ((key.type === 'Identifier' ? key.name : 'value' in key && key.value) !== 'directory')
        continue;
      if (value.type === 'StringLiteral') return value.value;
      throw new BlankTranslationError(
        'invalid-config',
        `"directory" in ${name} must be fixed text, such as directory: 'translations'. The bundler plugin reads it without running the file. To compute it, pass the same folder to the plugin as "directory".`,
      );
    }
  }
  return undefined;
}

/** Every `blankTranslation(...)` in the file, also under another imported name. */
function setupCalls(program: t.Program): t.CallExpression[] {
  const names = new Set<string>();
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration' || statement.source.value !== 'blank-translation')
      continue;
    for (const specifier of statement.specifiers) {
      if (specifier.type !== 'ImportSpecifier') continue;
      const { imported, local } = specifier;
      const name = imported.type === 'Identifier' ? imported.name : imported.value;
      if (name === 'blankTranslation') names.add(local.name);
    }
  }
  // The setup file exports the call, as `export const bt = ...` or `export default ...`.
  const values = program.body.flatMap((statement): (t.Node | null | undefined)[] => {
    if (statement.type === 'ExportDefaultDeclaration') return [statement.declaration];
    const inner = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    return inner?.type === 'VariableDeclaration' ? inner.declarations.map((d) => d.init) : [];
  });
  return values.filter(
    (value): value is t.CallExpression =>
      value?.type === 'CallExpression' &&
      value.callee.type === 'Identifier' &&
      names.has(value.callee.name),
  );
}
