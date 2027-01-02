import { parse } from '@babel/parser';
import type * as t from '@babel/types';
import MagicString from 'magic-string';
import { childrenOf } from '../transform/transform.ts';

// The edits that init makes in files of the app. Each one takes the code and returns the new code, the same
// code when there is nothing to do, or null when it cannot tell where the edit belongs.

/**
 * `export default config` becomes `export default withBlankTranslation(config)`. Returns the code as it is
 * when the exported value already calls withBlankTranslation, and null when there is no value to wrap.
 */
export function wrapNextConfig(code: string, file: string): string | null {
  const program = parseModule(code, file);
  if (!program) return null;
  const exported = program.body.find((node) => node.type === 'ExportDefaultDeclaration');
  const value = exported?.declaration;
  if (!value || value.type.endsWith('Declaration') || value.start == null || value.end == null)
    return null;
  const name = importedName(program, 'blank-translation/next', 'withBlankTranslation');
  if (name && callsTo(value, name)) return code;
  const out = new MagicString(code);
  out.appendLeft(value.start, `${name ?? 'withBlankTranslation'}(`);
  out.appendLeft(value.end, ')');
  if (!name)
    addImport(out, program, "import { withBlankTranslation } from 'blank-translation/next';");
  return out.toString();
}

/**
 * Puts `blankTranslation()` first in the `plugins` of the exported config, before the React plugin.
 * Returns the code as it is when the plugin is already in that list, and null when the list is not found.
 */
export function addVitePlugin(code: string, file: string): string | null {
  const program = parseModule(code, file);
  const plugins = program && exportedPlugins(program);
  if (!program || !plugins || plugins.start == null) return null;
  const name = importedName(program, 'blank-translation/vite', 'blankTranslation');
  if (name && plugins.elements.some((element) => element && callsTo(element, name))) return code;
  const out = new MagicString(code);
  const call = `${name ?? 'blankTranslation'}()`;
  const [first] = plugins.elements;
  if (first?.start != null) out.appendLeft(first.start, `${call}, `);
  else out.appendLeft(plugins.start + 1, call);
  if (!name) addImport(out, program, "import { blankTranslation } from 'blank-translation/vite';");
  return out.toString();
}

/**
 * Puts the provider around everything in `<body>` of a Next.js root layout. `suspense` is for a language that is
 * read from a cookie or a header. `languages` is the import path of the locale index, for a layout that has to
 * name its languages.
 */
export function wrapLayout(
  code: string,
  file: string,
  { suspense, languages }: { suspense: boolean; languages?: string | undefined },
): string | null {
  const program = parseModule(code, file);
  const bodies = program ? elementsNamed(program, 'body') : [];
  const [body] = bodies;
  if (!program || !body?.closingElement || bodies.length > 1) return null;
  const out = new MagicString(code);
  const [open, close] = suspense
    ? ['<Suspense><TranslationProvider>', '</TranslationProvider></Suspense>']
    : ['<TranslationProvider>', '</TranslationProvider>'];
  out.appendLeft(body.openingElement.end ?? 0, open);
  out.appendRight(body.closingElement.start ?? 0, close);
  const lines: string[] = [];
  if (suspense && !importedName(program, 'react', 'Suspense'))
    lines.push("import { Suspense } from 'react';");
  lines.push("import { TranslationProvider } from 'blank-translation/server';");
  if (languages) {
    lines.push(
      `import { locales } from '${languages}';`,
      '',
      '// Next.js builds each page once per language.',
      'export const generateStaticParams = () => locales.locales.map((locale) => ({ locale }));',
    );
  }
  addImport(out, program, lines.join('\n'));
  return out.toString();
}

/** Loads the visitor's language in the entry of a Vite app, and puts the provider around what it renders. */
export function wrapEntry(code: string, file: string, languages: string): string | null {
  const program = parseModule(code, file);
  if (!program) return null;
  const rendered = program.body.flatMap((statement) =>
    // `await` works at the top of a module only.
    statement.type === 'ExpressionStatement' || statement.type === 'IfStatement'
      ? callsOf(statement, 'render').map(([shown]) => ({ statement, shown }))
      : [],
  );
  const [only] = rendered;
  if (only?.shown?.type !== 'JSXElement' || rendered.length > 1) return null;
  const { statement, shown } = only;
  const out = new MagicString(code);
  out.appendLeft(
    statement.start ?? 0,
    'const translations = await locales.load(navigator.languages);\n\n',
  );
  out.appendLeft(shown.start ?? 0, '<TranslationProvider translations={translations}>');
  out.appendRight(shown.end ?? 0, '</TranslationProvider>');
  addImport(
    out,
    program,
    `import { TranslationProvider } from 'blank-translation/react';\nimport { locales } from '${languages}';`,
  );
  return out.toString();
}

const elementsNamed = (node: t.Node, name: string): t.JSXElement[] => [
  ...(node.type === 'JSXElement' &&
  node.openingElement.name.type === 'JSXIdentifier' &&
  node.openingElement.name.name === name
    ? [node]
    : []),
  ...childrenOf(node).flatMap((child) => elementsNamed(child, name)),
];

/** The arguments of each call such as `root.render(...)`, outside of functions. */
const callsOf = (node: t.Node, method: string): t.Node[][] =>
  'params' in node
    ? []
    : [
        ...(node.type === 'CallExpression' &&
        node.callee.type === 'MemberExpression' &&
        node.callee.property.type === 'Identifier' &&
        node.callee.property.name === method
          ? [node.arguments]
          : []),
        ...childrenOf(node).flatMap((child) => callsOf(child, method)),
      ];

/** The local name of `exported` imported from `source`, such as `bt` in `import { blankTranslation as bt }`. */
function importedName(program: t.Program, source: string, exported: string): string | null {
  for (const node of program.body) {
    if (node.type !== 'ImportDeclaration' || node.source.value !== source) continue;
    for (const specifier of node.specifiers) {
      if (specifier.type !== 'ImportSpecifier') continue;
      const name =
        specifier.imported.type === 'Identifier'
          ? specifier.imported.name
          : specifier.imported.value;
      if (name === exported) return specifier.local.name;
    }
  }
  return null;
}

/** True when `node` contains a call of the function `name`. */
function callsTo(node: t.Node, name: string): boolean {
  if (
    node.type === 'CallExpression' &&
    node.callee.type === 'Identifier' &&
    node.callee.name === name
  )
    return true;
  return childrenOf(node).some((child) => callsTo(child, name));
}

/**
 * The `plugins` array of the config the file exports: `export default { ... }`, `defineConfig({ ... })`,
 * `defineConfig(() => ({ ... }))`, or a variable that holds one of those. Only its own `plugins`, not one
 * nested in an option such as `css.postcss.plugins`.
 */
function exportedPlugins(program: t.Program): t.ArrayExpression | null {
  const exported = program.body.find((node) => node.type === 'ExportDefaultDeclaration');
  let value: t.Node | null | undefined = exported?.declaration;
  for (let depth = 0; value && depth < 6; depth++) {
    if (value.type === 'ObjectExpression') {
      for (const property of value.properties) {
        if (property.type !== 'ObjectProperty' || property.computed) continue;
        const key = property.key;
        const named =
          (key.type === 'Identifier' && key.name === 'plugins') ||
          (key.type === 'StringLiteral' && key.value === 'plugins');
        if (named) return property.value.type === 'ArrayExpression' ? property.value : null;
      }
      return null;
    }
    if (value.type === 'CallExpression') value = value.arguments[0];
    else if (value.type === 'ArrowFunctionExpression' || value.type === 'FunctionExpression') {
      const body: t.Node = value.body;
      value =
        body.type === 'BlockStatement'
          ? body.body.find((statement) => statement.type === 'ReturnStatement')?.argument
          : body;
    } else if (
      value.type === 'TSAsExpression' ||
      value.type === 'TSSatisfiesExpression' ||
      value.type === 'ParenthesizedExpression'
    ) {
      value = value.expression;
    } else if (value.type === 'Identifier') {
      const name: string = value.name;
      const declared: t.VariableDeclarator | undefined = program.body
        .flatMap((node) => (node.type === 'VariableDeclaration' ? node.declarations : []))
        .find(
          (declaration) => declaration.id.type === 'Identifier' && declaration.id.name === name,
        );
      value = declared?.init;
    } else return null;
  }
  return null;
}

/** After the last import, or at the top. */
function addImport(out: MagicString, program: t.Program, line: string): void {
  const last = program.body.filter((node) => node.type === 'ImportDeclaration').at(-1);
  if (last?.end != null) out.appendLeft(last.end, `\n${line}`);
  else out.prepend(`${line}\n\n`);
}

function parseModule(code: string, file: string): t.Program | null {
  try {
    const plugins = [
      ...(/\.m?tsx?$/.test(file) ? (['typescript'] as const) : []),
      ...(/\.ts$|\.mts$/.test(file) ? [] : (['jsx'] as const)),
    ];
    return parse(code, { sourceType: 'module', plugins }).program;
  } catch {
    return null;
  }
}
