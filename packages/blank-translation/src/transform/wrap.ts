import type * as t from '@babel/types';
import MagicString from 'magic-string';
import { printMessage } from '../message.ts';
import {
  childrenOf,
  findImports,
  hidesText,
  type Imports,
  namesIn,
  parseFile,
  transform,
} from './transform.ts';
import {
  ATTRIBUTES,
  CODE,
  findUnwrapped,
  hasJsx,
  isOff,
  shorten,
  shortened,
  tagOf,
} from './unwrapped.ts';

/** A text that a person has to wrap, with the reason. */
export type Left = { readonly line: number; readonly code: string; readonly why: string };
export type Wrapped = {
  /** The new code, or the same code when nothing was wrapped. */
  readonly code: string;
  /** How many texts are wrapped now. */
  readonly count: number;
  readonly left: readonly Left[];
};

/** Elements that belong to the sentence around them, so they go into the same `<T>`. */
const INLINE: ReadonlySet<string> = new Set(
  'a abbr b bdi bdo br cite code del dfn em i ins kbd mark q s samp small span strong sub sup time u var wbr'.split(
    ' ',
  ),
);
/** Components that are most likely a link or a style for words, such as `<Link>`. */
const INLINE_COMPONENT = /(Link|Anchor|Bold|Strong|Emphasis|Highlight|Code|Kbd)$/;
/** These hold only text, and no element, so their text needs `t()`. */
const TEXT_ONLY: ReadonlySet<string> = new Set(['option', 'title', 'textarea']);

type Parent = t.JSXElement | t.JSXFragment;
/** A function around a text, with the name that it is declared under. */
type Around = { readonly node: t.Function; readonly name: string };
/** How a file writes its own imports, so that new lines look like them. */
type Style = { readonly quote: string; readonly end: string };

/**
 * Puts the text of a file into `<T>` and `t()`, where it is clear how. The page stays exactly the same. Everything
 * else is left alone and listed, such as a plural, a text that depends on a value, or a text in a list of data.
 *
 * `textComponents` are components that take only plain text as children, from `textComponentsIn` of every file. They
 * get `t()`, because a `<T>` would break them.
 *
 * @throws {BlankTranslationError} `untranslatable`, when the file has a mistake that must be fixed first.
 */
export function wrapText(
  code: string,
  file: string,
  textComponents: ReadonlySet<string> = textComponentsIn(code, file),
): Wrapped {
  const nothing: Wrapped = { code, count: 0, left: [] };
  if (!hasJsx(code, file)) return nothing;
  transform(code, file);
  const program = parseFile(code, file, true);
  const imports = findImports(program);
  const style = styleOf(program, code);
  const out = new MagicString(code);
  const left: Left[] = [];
  const names = {
    T: first(imports?.T) ?? 'T',
    useT: first(imports?.hooks) ?? 'useT',
    getT: [...(imports?.getters ?? [])].find((name) => !imports?.hooks.has(name)) ?? 'getT',
  };
  const needed = new Set<'T' | 'useT' | 'getT'>();
  /** The name of the translator in each component that has one now. */
  const translators = new Map<t.Function, string>();
  const used = identifiers(program);
  let count = 0;

  const leave = (node: t.Node, why: string, shown = shorten(node, code)) => {
    left.push({ line: node.loc?.start.line ?? 0, code: shown, why });
  };
  const isTextOnly = (tag: string) => TEXT_ONLY.has(tag) || textComponents.has(tag);
  const isT = (element: t.JSXElement) => imports?.T.has(tagOf(element)) ?? false;
  const has = (node: t.Node, inElements = true) => hidesText(node, isT, inElements);

  /** `inSentence`: the words here are in a `<T>` already, or left for a person. Only attributes are new. */
  const visit = (node: t.Node, around: readonly Around[], inSentence = false, name = ''): void => {
    let inside = around;
    let inner = '';
    switch (node.type) {
      case 'ImportDeclaration':
      case 'ThrowStatement':
        return;
      case 'VariableDeclarator':
        // Also through memo(...) and forwardRef(...).
        inner = node.id.type === 'Identifier' ? node.id.name : '';
        break;
      case 'CallExpression':
        inner = name;
        break;
      case 'ExportDefaultDeclaration':
        inner = 'Default';
        break;
      case 'JSXFragment':
        wrapChildren(node, around, inSentence);
        return;
      case 'JSXElement':
        if (isOff(node)) return;
        for (const attribute of node.openingElement.attributes) visit(attribute, around);
        if (isT(node) || CODE.has(tagOf(node))) return;
        wrapChildren(node, around, inSentence);
        return;
      case 'JSXAttribute': {
        const { value } = node;
        const attribute = typeof node.name.name === 'string' ? node.name.name : '';
        const content = value?.type === 'JSXExpressionContainer' ? value.expression : value;
        if (value && content && ATTRIBUTES.has(attribute) && has(content)) {
          if (content.type === 'StringLiteral') {
            // Like JSX, a line break in an attribute becomes one space.
            const words =
              value === content ? content.value.replace(/\s*\r?\n\s*/g, ' ') : content.value;
            callT(node, value, words, around);
          } else leave(node, "depends on a value. Use t('...') for each text");
        } else if (value?.type === 'JSXExpressionContainer') visit(value, around);
        return;
      }
    }
    if ('params' in node && 'body' in node) {
      const fn = node as t.Function;
      const own = 'id' in fn && fn.id?.type === 'Identifier' ? fn.id.name : name;
      inside = [...around, { node: fn, name: own }];
    }
    if (node.type.startsWith('TS') && !/^TS(As|Satisfies|NonNull)Expression$/.test(node.type))
      return;
    for (const child of childrenOf(node)) visit(child, inside, inSentence, inner);
  };

  /** Wraps each run of words between the elements that are parts of their own, such as a list. */
  function wrapChildren(parent: Parent, around: readonly Around[], inSentence: boolean): void {
    if (inSentence) {
      for (const child of parent.children) visit(child, around, true);
      return;
    }
    const textOnly = parent.type === 'JSXElement' && isTextOnly(tagOf(parent));
    let run: t.Node[] = [];
    const end = () => {
      const words = trimRun(run);
      const isSentence = words.some(shows);
      if (isSentence && textOnly) wrapTextOnly(parent, words, around);
      else if (isSentence) wrapRun(words);
      for (const child of run) visit(child, around, isSentence && words.includes(child));
      run = [];
    };
    for (const child of parent.children) {
      if (belongs(child)) {
        run.push(child);
        continue;
      }
      end();
      visit(child, around);
    }
    end();
  }

  /** True when a child is a part of the sentence around it. */
  function belongs(child: t.Node): boolean {
    if (child.type === 'JSXElement') {
      if (isOff(child)) return true;
      // An icon or an input has no words, but it can stand in the middle of them.
      if (!child.children.some((one) => has(one))) return true;
      const tag = tagOf(child);
      if (isTextOnly(tag)) return false;
      return (INLINE.has(tag) || INLINE_COMPONENT.test(tag)) && child.children.every(belongs);
    }
    if (child.type === 'JSXFragment') return child.children.every(belongs);
    if (child.type !== 'JSXExpressionContainer') return true;
    // {open && <Dialog>...</Dialog>} is a part of its own. {ok && <b>now</b>} is one of the sentence.
    const { expression } = child;
    return !has(expression) || has(expression, false) || elementsIn(expression).some(belongs);
  }

  const shows = (child: t.Node): boolean =>
    child.type === 'JSXText'
      ? /\p{L}/u.test(child.value)
      : child.type === 'JSXExpressionContainer' && has(child.expression, false);

  /** Without what has no words at its ends, so that an icon before a label stays outside. */
  function trimRun(run: readonly t.Node[]): readonly t.Node[] {
    const empty = (child: t.Node | undefined) =>
      child !== undefined &&
      (child.type === 'JSXText'
        ? !child.value.trim()
        : child.type === 'JSXElement'
          ? !isOff(child) && !child.children.some((one) => has(one))
          : child.type === 'JSXExpressionContainer' &&
            child.expression.type === 'JSXEmptyExpression');
    let [from, to] = [0, run.length];
    while (from < to && empty(run[from])) from++;
    while (to > from && empty(run[to - 1])) to--;
    return run.slice(from, to);
  }

  function wrapRun(run: readonly t.Node[]): void {
    const [start, end] = [run[0], run.at(-1)];
    if (!start || !end) return;
    // JSX drops the line breaks at both ends, so they stay outside. Other spaces show, so they go into the <T>.
    const source = code.slice(start.start ?? 0, end.end ?? 0);
    const isKept = run.some((child) => child.type === 'JSXElement' && contains(child, isOff));
    const before = start.type === 'JSXText' ? (/^\s*\n\s*/.exec(source)?.[0].length ?? 0) : 0;
    const after = end.type === 'JSXText' ? (/\s*\n\s*$/.exec(source)?.[0].length ?? 0) : 0;
    const problem = isKept
      ? 'holds an element with translate="no". Put a {variable} there, or wrap it yourself'
      : problemWith(source.slice(before, source.length - after));
    if (problem) {
      leave(start, problem, shortened(source));
      return;
    }
    out.appendRight((start.start ?? 0) + before, `<${names.T}>`);
    out.appendLeft((end.end ?? 0) - after, `</${names.T}>`);
    needed.add('T');
    count++;
  }

  /** What the real transform says about these words in a `<T>`. */
  function problemWith(words: string): string | undefined {
    const choices = ['Plural', 'Select'].filter(
      (one) => imports?.[one as 'Plural' | 'Select'].size,
    );
    const line = `import { ${['T', ...choices].join(', ')} } from 'blank-translation/react';`;
    try {
      transform(`${line}\nconst a = <T>${words}</T>;`, file);
      return undefined;
    } catch (error) {
      return (error as Error).message.split('\n')[0]?.replace(/^\S+:\d+ /, '');
    }
  }

  function wrapTextOnly(parent: Parent, run: readonly t.Node[], around: readonly Around[]): void {
    const [only] = run;
    if (run.length !== 1 || only?.type !== 'JSXText') {
      leave(parent, "holds only text, so it needs t('...') with its variables");
      return;
    }
    callT(only, only, only.value.replace(/\s+/g, ' ').trim(), around);
  }

  /** Writes `{t('...')}` in the place of `target`. */
  function callT(shown: t.Node, target: t.Node, words: string, around: readonly Around[]): void {
    const translator = translatorFor(around);
    if ('why' in translator) {
      leave(shown, translator.why);
      return;
    }
    const message = printMessage([{ type: 'text', value: words }]);
    const quote = message.includes(style.quote) && !message.includes('"') ? '"' : style.quote;
    const literal = JSON.stringify(message)
      .slice(1, -1)
      .replaceAll('\\"', '"')
      .replaceAll(quote, `\\${quote}`);
    out.overwrite(
      target.start ?? 0,
      target.end ?? 0,
      `{${translator.name}(${quote}${literal}${quote})}`,
    );
    count++;
  }

  /** The translator of the component around a text. Adds one when it has none. */
  function translatorFor(around: readonly Around[]): { name: string } | { why: string } {
    const component = around.findLast(({ name }) => /^\p{Lu}/u.test(name))?.node;
    if (!component) return { why: 'is outside of a component, where useT() does not work' };
    const known = translators.get(component) ?? ownTranslator(component, imports);
    if (known) return { name: known };
    if (used.has('t')) return { why: 'needs t(), but this file already uses the name t' };
    const getter = component.async ? 'getT' : 'useT';
    const line = `const t = ${component.async ? 'await ' : ''}${names[getter]}()${style.end}`;
    const { body } = component;
    if (body.type === 'BlockStatement') {
      const [statement] = body.body;
      if (!statement) return { why: 'is in a component that returns nothing' };
      out.appendLeft(statement.start ?? 0, `${line}\n${indentAt(code, statement.start ?? 0)}`);
    } else {
      // () => <p /> becomes () => { const t = useT(); return <p />; }
      const [start, end] = withParentheses(body, code);
      out.appendRight(start, `{\n  ${line}\n  return `);
      out.appendLeft(end, `${style.end}\n}`);
    }
    translators.set(component, 't');
    needed.add(getter);
    return { name: 't' };
  }

  // Another value with one of our names, in the file or in one component, would be taken for ours.
  const ours = new Set([...(imports ? [names.T, names.useT, names.getT] : ['T', 'useT', 'getT'])]);
  const taken = declaredNames(program).find((name) => ours.has(name));
  if (taken) {
    if (!findUnwrapped(code, file).some(({ kind }) => kind !== 'string')) return nothing;
    const why = `This file has its own "${taken}", so nothing in it was wrapped. Import ours under another name, such as { T as Text }`;
    return { ...nothing, left: [{ line: 1, code: '', why }] };
  }
  visit(program, []);
  if (!count) return { ...nothing, left };
  addImports(out, program, imports, needed, style);
  const result = out.toString();
  // Never write a file that the plugin would refuse.
  transform(result, file);
  return { code: result, count, left };
}

/** What only works on text, such as `children.split('')` for an animation letter by letter. */
const TEXT_MEMBERS =
  /^(split|charAt|charCodeAt|slice|substring|replace|replaceAll|trim|match|to(Upper|Lower)Case)$/;

/**
 * The components of a file that take only plain text as children: their type says `children: string`, or they use
 * `children` as text.
 */
export function textComponentsIn(code: string, file: string): Set<string> {
  const found = new Set<string>();
  // Most files have no such component, and then the file is not parsed.
  if (!hasJsx(code, file) || !/children\??\s*:\s*string|children\s*\??\.\s*[a-z]/.test(code))
    return found;
  const program = parseFile(code, file, true);
  const types = new Map<string, t.Node>();
  const isText = (node: t.Node): boolean => {
    if (node.type === 'TSPropertySignature')
      return (
        node.key.type === 'Identifier' &&
        node.key.name === 'children' &&
        node.typeAnnotation?.typeAnnotation.type === 'TSStringKeyword'
      );
    if (node.type === 'TSTypeReference' && node.typeName.type === 'Identifier') {
      const type = types.get(node.typeName.name);
      types.delete(node.typeName.name);
      const text = type !== undefined && isText(type);
      if (type) types.set(node.typeName.name, type);
      if (text) return true;
    }
    return childrenOf(node).some(isText);
  };
  const usesText = (node: t.Node): boolean =>
    ((node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') &&
      node.property.type === 'Identifier' &&
      TEXT_MEMBERS.test(node.property.name) &&
      /(^|\.)children$/.test(code.slice(node.object.start ?? 0, node.object.end ?? 0))) ||
    childrenOf(node).some(usesText);
  const visit = (node: t.Node, name = ''): void => {
    if (node.type === 'TSTypeAliasDeclaration' || node.type === 'TSInterfaceDeclaration')
      types.set(node.id.name, node);
    let inner = '';
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') inner = node.id.name;
    if (node.type === 'CallExpression') inner = name;
    if ('params' in node && 'body' in node) {
      const fn = node as t.Function;
      const own = 'id' in fn && fn.id?.type === 'Identifier' ? fn.id.name : name;
      if (/^\p{Lu}/u.test(own) && (fn.params.some(isText) || usesText(fn.body))) found.add(own);
    }
    for (const child of childrenOf(node)) visit(child, inner);
  };
  // Twice, because a type can stand below the component that uses it.
  visit(program);
  visit(program);
  return found;
}

const first = (names: ReadonlySet<string> | undefined): string | undefined =>
  names && [...names][0];

/** The elements of an expression such as `ok && <b>now</b>`, without the ones inside them. */
const elementsIn = (node: t.Node): t.Node[] =>
  node.type === 'JSXElement' || node.type === 'JSXFragment'
    ? [node]
    : childrenOf(node).flatMap(elementsIn);

const contains = (element: t.JSXElement, test: (element: t.JSXElement) => boolean): boolean =>
  test(element) ||
  element.children.some((child) =>
    elementsIn(child).some((one) => one.type === 'JSXElement' && contains(one, test)),
  );

/** `t` for `const t = useT()` or `const t = await getT()` at the top of a component. */
function ownTranslator(component: t.Function, imports: Imports | null): string | undefined {
  if (component.body.type !== 'BlockStatement') return undefined;
  for (const statement of component.body.body) {
    if (statement.type !== 'VariableDeclaration') continue;
    for (const { id, init } of statement.declarations) {
      const call = init?.type === 'AwaitExpression' ? init.argument : init;
      const made = call?.type === 'CallExpression' && call.callee.type === 'Identifier';
      if (
        made &&
        id.type === 'Identifier' &&
        imports?.getters.has((call.callee as t.Identifier).name)
      )
        return id.name;
    }
  }
  return undefined;
}

/** Every name in the file, as a variable, a parameter or a use of one. */
function identifiers(node: t.Node, found = new Set<string>()): Set<string> {
  if (node.type === 'Identifier') found.add(node.name);
  for (const child of childrenOf(node)) identifiers(child, found);
  return found;
}

/** The names of every value that the code declares, in any scope, without what it imports from us. */
function declaredNames(node: t.Node): string[] {
  const own: string[] = [];
  if (node.type === 'ImportDeclaration') {
    if (node.source.value.startsWith('blank-translation/')) return [];
    return node.importKind === 'type' ? [] : node.specifiers.map(({ local }) => local.name);
  }
  if (node.type === 'VariableDeclarator' || node.type === 'CatchClause') {
    const target = node.type === 'CatchClause' ? node.param : node.id;
    if (target) own.push(...namesIn(target));
  }
  if ('params' in node && 'body' in node) own.push(...node.params.flatMap((one) => namesIn(one)));
  const isNamed =
    node.type === 'FunctionDeclaration' ||
    node.type === 'FunctionExpression' ||
    node.type === 'ClassDeclaration' ||
    node.type === 'ClassExpression';
  if (isNamed && node.id) own.push(node.id.name);
  return [...own, ...childrenOf(node).flatMap(declaredNames)];
}

function styleOf(program: t.Program, code: string): Style {
  const last = program.body.findLast((node) => node.type === 'ImportDeclaration');
  if (!last) return { quote: "'", end: ';' };
  return {
    quote: code[last.source.start ?? 0] === '"' ? '"' : "'",
    end: code[(last.end ?? 1) - 1] === ';' ? ';' : '',
  };
}

const indentAt = (code: string, at: number): string =>
  /[ \t]*$/.exec(code.slice(code.lastIndexOf('\n', at - 1) + 1, at))?.[0] ?? '';

/** The place of an expression with the parentheses around it. */
function withParentheses(node: t.Node, code: string): [start: number, end: number] {
  const [start, end] = [node.start ?? 0, node.end ?? 0];
  const open = node.extra?.parenthesized === true ? node.extra.parenStart : undefined;
  return typeof open === 'number' ? [open, code.indexOf(')', end) + 1] : [start, end];
}

/** Adds what is missing to an import of ours, or writes a new one below the others. */
function addImports(
  out: MagicString,
  program: t.Program,
  imports: Imports | null,
  needed: ReadonlySet<'T' | 'useT' | 'getT'>,
  { quote, end }: Style,
): void {
  const missing = {
    react: [
      ...(needed.has('T') && !imports?.T.size ? ['T'] : []),
      ...(needed.has('useT') && !imports?.hooks.size ? ['useT'] : []),
    ],
    server:
      needed.has('getT') && !(imports && imports.getters.size > imports.hooks.size) ? ['getT'] : [],
  };
  const lines: string[] = [];
  const all = program.body.filter((node) => node.type === 'ImportDeclaration');
  for (const [entry, names] of Object.entries(missing)) {
    if (!names.length) continue;
    const from = `blank-translation/${entry}`;
    const own = all.find(
      (node) =>
        node.source.value === from &&
        node.importKind !== 'type' &&
        node.specifiers.at(-1)?.type === 'ImportSpecifier',
    );
    const last = own?.specifiers.at(-1);
    if (last?.end != null) out.appendLeft(last.end, names.map((name) => `, ${name}`).join(''));
    else lines.push(`import { ${names.join(', ')} } from ${quote}${from}${quote}${end}`);
  }
  if (!lines.length) return;
  const below = all.at(-1) ?? program.directives.at(-1);
  if (below?.end != null)
    out.appendLeft(below.end, `${all.length ? '' : '\n'}\n${lines.join('\n')}`);
  else out.prepend(`${lines.join('\n')}\n\n`);
}
