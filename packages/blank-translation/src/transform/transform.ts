import { parse } from '@babel/parser';
import type * as t from '@babel/types';
import MagicString, { type SourceMap } from 'magic-string';
import { BlankTranslationError } from '../errors.ts';
import { type MessageNode, parseMessage, printMessage } from '../message.ts';
import { messageKey } from './key.ts';

export type FoundMessage = {
  readonly id: string;
  readonly source: string;
  /** From the `context` prop. Part of the key. */
  readonly context?: string;
  /** What each numbered element is, such as `a`. */
  readonly elements: readonly string[];
  readonly file: string;
  readonly line: number;
};

export type Transformed = {
  readonly code: string;
  readonly map: SourceMap;
  readonly messages: readonly FoundMessage[];
  readonly warnings: readonly string[];
};

/** The translations of one message, by language. */
export type Targets = Readonly<Record<string, string>>;

const RUNTIME = /^blank-translation\/(react|server)$/;

/** Quick test, so that files without translations are never parsed. */
export const mayHaveMessages = (code: string): boolean =>
  code.includes('blank-translation/react') || code.includes('blank-translation/server');

/** Local names of the imports, because `import { T as Text }` is allowed. */
export type Imports = {
  T: Set<string>;
  Plural: Set<string>;
  Select: Set<string>;
  getters: Set<string>;
  hooks: Set<string>;
  Translate: Set<string>;
};

/**
 * Turns every `<T>` and `t('...')` into a message with a key. The bundler plugins and the command both
 * use this function, so they always agree on the keys.
 *
 * With `targetsOf`, the code gets the translations themselves instead of the key. The bundler then puts
 * each one only into the pages and scripts that show it.
 *
 * @throws {BlankTranslationError} `untranslatable`, with the place, the code and the fix of every mistake in
 * the file.
 */
export function transform(
  code: string,
  file: string,
  targetsOf?: (id: string) => Targets,
): Transformed | null {
  if (!mayHaveMessages(code)) return null;
  const jsx = !/\.[cm]?ts$/.test(file);
  const program = parseFile(code, file, jsx);
  const imports = findImports(program);
  if (!imports) return null;
  const localTypes = findTypes(program);
  // Types declared inside a block, innermost last. `type Props` in a function hides the file's own.
  const typeScopes: Map<string, TypeDeclaration>[] = [];
  const typeNamed = (name: string): TypeDeclaration | undefined => {
    for (let i = typeScopes.length - 1; i >= 0; i--) {
      const found = typeScopes[i]?.get(name);
      if (found) return found;
    }
    return localTypes.get(name);
  };

  const out = new MagicString(code);
  const messages: FoundMessage[] = [];
  const warnings: string[] = [];
  const mistakes: string[] = [];
  const at = (node: t.Node) => `${file}:${node.loc?.start.line ?? 0}`;
  /** The first line of a node's code, so that a person or an agent sees what is meant without opening the file. */
  const show = (node: t.Node) => {
    const [first = '', ...rest] = original(node).split('\n');
    return `\n    ${first.trim()}${rest.length ? ' ...' : ''}`;
  };
  const fail = (node: t.Node, why: string): never => {
    throw new Mistake(`${at(node)} ${why}${show(node)}`);
  };
  /** Goes on after a mistake, so that one run shows them all. The code is not used then. */
  const attempt = (rewrite: () => void) => {
    try {
      rewrite();
    } catch (error) {
      if (!(error instanceof Mistake)) throw error;
      mistakes.push(error.message);
    }
  };
  const add = (node: t.Node, source: string, elements: readonly string[], context?: string) => {
    const id = messageKey(source, context);
    if (hasWords(source)) {
      messages.push({
        id,
        source,
        ...(context === undefined ? {} : { context }),
        elements,
        file,
        line: node.loc?.start.line ?? 0,
      });
    }
    return JSON.stringify(targetsOf ? targetsOf(id) : id);
  };

  visit(program, new Set(), false);
  if (mistakes.length) throw new BlankTranslationError('untranslatable', mistakes.join('\n'));

  /** `translators` holds the names that `useT()` or `getT()` returned in the current scope. */
  function visit(node: t.Node, translators: ReadonlySet<string>, inAsync: boolean): void {
    let scope = translators;
    let isAsync = inAsync;
    if ('params' in node && Array.isArray(node.params)) {
      isAsync = 'async' in node && node.async === true;
      scope = withParameters(node.params as t.Node[], scope);
    }
    if (node.type === 'BlockStatement' || node.type === 'Program')
      scope = withStatements(node.body, scope);
    // The value a switch tests is outside its cases, so it keeps the scope from before.
    const outside = scope;
    // All cases of a switch share one scope: `case 1: const t = useT();` declares t for them all.
    // Only the declarations: an assignment runs only in its own case, so it is applied there.
    if (node.type === 'SwitchStatement')
      scope = withStatements(
        node.cases.flatMap((each) =>
          each.consequent.filter(
            (statement) =>
              statement.type === 'VariableDeclaration' || statement.type === 'FunctionDeclaration',
          ),
        ),
        scope,
      );
    if (node.type === 'SwitchCase') scope = withStatements(node.consequent, scope);
    // A loop or catch variable hides a translator of the same name, also `props` in `props.t`.
    const hidden =
      node.type === 'ForOfStatement' || node.type === 'ForInStatement'
        ? node.left.type === 'VariableDeclaration'
          ? node.left.declarations.flatMap((d) => namesIn(d.id))
          : []
        : node.type === 'ForStatement' && node.init?.type === 'VariableDeclaration'
          ? node.init.declarations.flatMap((d) => namesIn(d.id))
          : node.type === 'CatchClause' && node.param
            ? namesIn(node.param)
            : [];
    if (hidden.length) {
      const inner = new Set(scope);
      for (const name of hidden) forget(inner, name);
      scope = inner;
    }
    const types = node.type === 'BlockStatement' ? blockTypes(node.body) : null;
    if (types) typeScopes.push(types);
    // Children first, so that a `t()` inside an attribute of `<T>` is already rewritten.
    for (const child of childrenOf(node)) {
      const discriminant = node.type === 'SwitchStatement' && child === node.discriminant;
      visit(child, discriminant ? outside : scope, isAsync);
      // props.t = (text) => text.toUpperCase(): from here on in this block, props.t is not a translator.
      const key =
        node.type === 'BlockStatement' || node.type === 'Program' ? memberAssigned(child) : null;
      if (key) {
        const next = new Set(scope);
        const value =
          child.type === 'ExpressionStatement' && child.expression.type === 'AssignmentExpression'
            ? child.expression.right
            : null;
        if (isTranslator(value, scope)) next.add(key);
        else next.delete(key);
        scope = next;
      }
    }
    if (types) typeScopes.pop();
    if (node.type === 'JSXElement' && isNamed(node, imports?.T))
      attempt(() => rewriteElement(node));
    if (node.type !== 'CallExpression') return;
    if (isTranslator(node.callee, scope)) attempt(() => rewriteCall(node));
    if (isAsync && node.callee.type === 'Identifier' && imports?.hooks.has(node.callee.name)) {
      attempt(() =>
        fail(
          node,
          'useT() does not work in an async function. Use "await getT()" from blank-translation/server.',
        ),
      );
    }
  }

  /** `t`, `useT()`, `await getT()` and the same with a TypeScript cast. */
  function isTranslator(node: t.Node | null | undefined, scope: ReadonlySet<string>): boolean {
    switch (node?.type) {
      case 'Identifier':
        return scope.has(node.name);
      case 'CallExpression':
        return node.callee.type === 'Identifier' && !!imports?.getters.has(node.callee.name);
      case 'MemberExpression':
        return (
          !node.computed &&
          node.object.type === 'Identifier' &&
          node.property.type === 'Identifier' &&
          scope.has(`${node.object.name}.${node.property.name}`)
        );
      case 'AwaitExpression':
        return isTranslator(node.argument, scope);
      case 'TSAsExpression':
      case 'TSSatisfiesExpression':
      case 'TSNonNullExpression':
        return isTranslator(node.expression, scope);
      default:
        return false;
    }
  }

  /**
   * A helper such as `function label(t: Translate)`, a component such as `function Row({ t }: { t: Translate })`,
   * or `props.t` when `props` has a type from this file. `props.t` is kept in the scope under that name.
   */
  function withParameters(
    params: readonly t.Node[],
    outer: ReadonlySet<string>,
  ): ReadonlySet<string> {
    const scope = new Set(outer);
    for (const param of params) {
      for (const name of namesIn(param)) forget(scope, name);
      const pattern = param.type === 'AssignmentPattern' ? param.left : param;
      const type = annotationOf(pattern);
      if (pattern.type === 'Identifier') {
        if (isTranslateType(type)) scope.add(pattern.name);
        else for (const key of translateKeys(type)) scope.add(`${pattern.name}.${key}`);
      } else if (pattern.type === 'ObjectPattern') {
        const keys = translateKeys(type);
        for (const property of pattern.properties) {
          if (property.type !== 'ObjectProperty' || property.computed) continue;
          const value =
            property.value.type === 'AssignmentPattern' ? property.value.left : property.value;
          const key = keyName(property.key);
          if (key !== null && keys.has(key) && value.type === 'Identifier') scope.add(value.name);
        }
      }
    }
    return scope;
  }

  function isTranslateType(type: t.Node | null | undefined): boolean {
    return (
      type?.type === 'TSTypeReference' &&
      type.typeName.type === 'Identifier' &&
      !!imports?.Translate.has(type.typeName.name)
    );
  }

  /** The properties of a type that are a `Translate`. Follows types and interfaces declared in this file. */
  function translateKeys(type: t.Node | null | undefined, seen = new Set<string>()): Set<string> {
    const keys = new Set<string>();
    const members = (list: readonly t.Node[]) => {
      for (const member of list) {
        if (member.type !== 'TSPropertySignature' || member.computed) continue;
        const key = keyName(member.key);
        if (key !== null && isTranslateType(member.typeAnnotation?.typeAnnotation)) keys.add(key);
      }
    };
    const follow = (name: string) => {
      const declaration = typeNamed(name);
      if (!declaration || seen.has(name)) return;
      seen.add(name);
      if (declaration.type === 'TSTypeAliasDeclaration') {
        for (const key of translateKeys(declaration.typeAnnotation, seen)) keys.add(key);
        return;
      }
      members(declaration.body.body);
      for (const parent of declaration.extends ?? []) {
        if (parent.expression.type === 'Identifier') follow(parent.expression.name);
      }
    };
    switch (type?.type) {
      case 'TSTypeLiteral':
        members(type.members);
        break;
      case 'TSIntersectionType':
        for (const part of type.types) for (const key of translateKeys(part, seen)) keys.add(key);
        break;
      case 'TSTypeReference': {
        if (type.typeName.type !== 'Identifier') break;
        const { name } = type.typeName;
        // Readonly<{ t: Translate }>
        const [inner] = type.typeArguments?.params ?? [];
        if (name === 'Readonly' && inner)
          for (const key of translateKeys(inner, seen)) keys.add(key);
        else follow(name);
        break;
      }
    }
    return keys;
  }

  function withStatements(
    body: readonly t.Node[],
    outer: ReadonlySet<string>,
  ): ReadonlySet<string> {
    const scope = new Set(outer);
    const assign = (target: t.Node, value: t.Node | null | undefined) => {
      // A property gets its new value in order, while the block is visited. See visit().
      if (target.type === 'MemberExpression') return;
      if (target.type === 'ArrayPattern') {
        // const [t, user] = await Promise.all([getT(), getUser()])
        const list = value?.type === 'AwaitExpression' ? value.argument : null;
        const [items] = list?.type === 'CallExpression' ? list.arguments : [];
        for (const [index, element] of target.elements.entries()) {
          if (element)
            assign(element, items?.type === 'ArrayExpression' ? items.elements[index] : null);
        }
        return;
      }
      const translates = isTranslator(value, scope);
      for (const name of namesIn(target)) {
        if (translates) scope.add(name);
        else forget(scope, name);
      }
    };
    for (const statement of body) {
      const inner = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
      if (inner?.type === 'VariableDeclaration') {
        for (const { id, init } of inner.declarations) assign(id, init);
      } else if (inner?.type === 'FunctionDeclaration' && inner.id) {
        // function t(x) { return x; } is not a translator, also when an outer t is one.
        forget(scope, inner.id.name);
      } else if (
        inner?.type === 'ExpressionStatement' &&
        inner.expression.type === 'AssignmentExpression'
      ) {
        assign(inner.expression.left, inner.expression.right);
      }
    }
    return scope;
  }

  function rewriteCall(node: t.CallExpression): void {
    const [text, values] = node.arguments;
    const source =
      text?.type === 'StringLiteral'
        ? text.value
        : text?.type === 'TemplateLiteral' && text.expressions.length === 0
          ? (text.quasis[0]?.value.cooked ?? '')
          : fail(
              node,
              "t() needs fixed text. Write t('Hello {name}', { name }) for a variable. For one of several texts, write one t('...') for each.",
            );
    let nodes: readonly MessageNode[] = [];
    try {
      nodes = parseMessage(source);
    } catch (error) {
      fail(node, `t() has a malformed message: ${(error as Error).message}`);
    }
    if (nodes.some((n) => n.type === 'tag')) fail(node, 't() returns text. Use <T> for elements.');
    const id = add(node, source, []);
    const end = (node.end ?? 0) - 1;
    const comma = /,\s*$/.test(code.slice((values ?? text)?.end ?? end, end)) ? ' ' : ', ';
    out.appendLeft(end, `${comma}${values ? '' : 'undefined, '}${id}`);
  }

  function rewriteElement(node: t.JSXElement): void {
    const variables = new Map<string, string>();
    const elements: string[] = [];
    const elementNames: string[] = [];
    let context: string | undefined;
    for (const attribute of node.openingElement.attributes) {
      if (attribute.type !== 'JSXAttribute') fail(attribute, '<T> does not accept a spread.');
      else if (attribute.name.name !== 'context') {
        // React handles `key` itself.
        if (attribute.name.name !== 'key') fail(attribute, '<T> only accepts "context" and "key".');
      } else {
        context = attribute.value?.type === 'StringLiteral' ? attribute.value.value : undefined;
        if (context === undefined) fail(attribute, 'The context of <T> must be fixed text.');
      }
    }

    const read = (children: readonly t.Node[]): MessageNode[] => {
      warnAboutLostSpaces(children);
      return joinText(children.flatMap(readChild));
    };

    const readChild = (child: t.Node): MessageNode[] => {
      switch (child.type) {
        case 'JSXText':
          return text(cookText(child.value));
        case 'JSXFragment':
          return read(child.children);
        case 'JSXExpressionContainer': {
          const { expression } = child;
          if (expression.type === 'JSXEmptyExpression') return [];
          if (expression.type === 'StringLiteral') return text(expression.value);
          if (expression.type === 'NumericLiteral') return text(String(expression.value));
          if (expression.type === 'JSXElement' || expression.type === 'JSXFragment') {
            return readChild(expression);
          }
          if (hidesText(expression, isT)) {
            fail(child, `has text that <T> cannot see. ${adviceFor(expression)}`);
          }
          return [{ type: 'variable', name: variable(expression) }];
        }
        case 'JSXElement': {
          if (isNamed(child, imports?.T)) fail(child, 'A <T> cannot be inside another <T>.');
          if (isNamed(child, imports?.Plural)) return [readChoice(child, 'plural')];
          if (isNamed(child, imports?.Select)) return [readChoice(child, 'select')];
          const id = elements.length;
          const name = original(child.openingElement.name);
          elementNames.push(name);
          elements.push('');
          const {
            attributes,
            name: tag,
            typeParameters,
          } = child.openingElement as t.JSXOpeningElement & {
            typeParameters?: t.Node | null;
          };
          const props = attributes.map((attribute) => ` ${rewritten(attribute)}`).join('');
          elements[id] =
            `<${rewritten(tag)}${typeParameters ? rewritten(typeParameters) : ''}${props} />`;
          return [{ type: 'tag', id, children: read(child.children) }];
        }
        default:
          return fail(child, 'cannot be translated.');
      }
    };

    const isT = (element: t.JSXElement) => isNamed(element, imports?.T);

    const readChoice = (child: t.JSXElement, kind: 'plural' | 'select'): MessageNode => {
      const tag = kind === 'plural' ? '<Plural>' : '<Select>';
      let name: string | undefined;
      const cases: Record<string, MessageNode[]> = Object.create(null);
      for (const attribute of child.openingElement.attributes) {
        if (attribute.type !== 'JSXAttribute')
          return fail(attribute, `${tag} does not accept a spread.`);
        const key = String(attribute.name.name);
        const { value } = attribute;
        const expression = value?.type === 'JSXExpressionContainer' ? value.expression : value;
        if (key === 'value') {
          if (value?.type !== 'JSXExpressionContainer' || !expression) {
            return fail(attribute, `${tag} needs a value such as value={count}.`);
          }
          name = variable(expression);
        } else if (!/^[\p{L}_][\p{L}\p{N}_-]*$/u.test(key)) {
          return fail(attribute, `"${key}" cannot be the name of an option.`);
        } else if (kind === 'plural' && !PLURAL_FORMS.has(key)) {
          return fail(
            attribute,
            `"${key}" is not a plural form. Use ${[...PLURAL_FORMS].join(', ')}.`,
          );
        } else if (expression?.type === 'StringLiteral') {
          // Like JSX, a line break in an attribute becomes one space.
          const inline = value?.type === 'StringLiteral';
          cases[key] = text(
            inline ? expression.value.replace(/\s*\r?\n\s*/g, ' ') : expression.value,
          );
        } else if (expression?.type === 'JSXElement' || expression?.type === 'JSXFragment') {
          cases[key] = joinText(readChild(expression));
        } else return fail(attribute, `"${key}" must be fixed text or an element.`);
      }
      if (name === undefined) return fail(child, `${tag} needs a value.`);
      if (!cases.other) return fail(child, `${tag} needs an "other" text.`);
      if (kind === 'plural') {
        for (const [key, content] of Object.entries(cases)) cases[key] = nameCounts(content, name);
      }
      return { type: 'choice', kind, name, cases };
    };

    /** The name a translator sees. The same expression keeps its name, another one gets a number. */
    const variable = (expression: t.Node): string => {
      const written = rewritten(expression);
      const value = expression.type === 'SequenceExpression' ? `(${written})` : written;
      const base = nameOf(expression);
      let name = base;
      for (let n = 2; variables.has(name) && variables.get(name) !== value; n++)
        name = `${base}${n}`;
      variables.set(name, value);
      return name;
    };

    const { nodes, before, after } = trim(read(node.children));

    const source = printMessage(nodes);
    const id = add(node, source, elementNames, context);
    if (variables.size && !hasWords(source)) {
      warnings.push(
        `${at(node)} <T> has no fixed text here, so nothing is translated. Put <T> or t() where the text is written.${show(node)}`,
      );
    }
    const key = node.openingElement.attributes.find(
      (attribute) => attribute.type === 'JSXAttribute' && attribute.name.name === 'key',
    );
    const values = [...variables].map(([name, value]) => `${JSON.stringify(name)}: ${value}`);
    const props = [
      ...(key ? [rewritten(key)] : []),
      `id={${id}}`,
      `source={${JSON.stringify(source)}}`,
      ...(values.length ? [`values={{ ${values.join(', ')} }}`] : []),
      ...(elements.length ? [`elements={[${elements.join(', ')}]}`] : []),
      ...(before ? ['before'] : []),
      ...(after ? ['after'] : []),
    ];
    // Keep the number of lines, so that errors in the browser still point at the right line.
    const replacement = `<${original(node.openingElement.name)} ${props.join(' ')}`;
    const lines = countLines(original(node)) - countLines(replacement);
    out.overwrite(
      node.start ?? 0,
      node.end ?? 0,
      `${replacement}${'\n'.repeat(Math.max(0, lines))} />`,
    );
  }

  /** How to write text that depends on a value. */
  function adviceFor(expression: t.Node): string {
    if (expression.type === 'ConditionalExpression') {
      const count = countOf(expression.test);
      return count
        ? `Use <Plural value={${original(count)}} one="# file" other="# files" /> with your own words.`
        : 'Put a <T> in each branch: {ok ? <T>Yes</T> : <T>No</T>}. Inside a longer text, use <Select>.';
    }
    if (expression.type === 'CallExpression' || expression.type === 'OptionalCallExpression')
      return 'Put the <T> inside the list: {items.map((item) => <li><T>Item {item}</T></li>)}.';
    return 'Use <Select>, <Plural> or one <T> per text.';
  }

  function original(node: t.Node): string {
    return code.slice(node.start ?? 0, node.end ?? 0);
  }

  /** The code of a node, including rewrites inside it. */
  function rewritten(node: t.Node): string {
    return out.slice(node.start ?? 0, node.end ?? 0);
  }

  /** JSX drops a line break next to an element, which joins two words. */
  function warnAboutLostSpaces(children: readonly t.Node[]): void {
    for (const [index, child] of children.entries()) {
      if (child.type !== 'JSXText') continue;
      const next = children[index + 1];
      const previous = children[index - 1];
      const joinsNext =
        next && startsText(next) && /[\p{L}\p{N},.:;!?]\s*\n\s*$/u.test(child.value);
      const joinsPrevious =
        previous && startsText(previous) && /^\s*\n\s*[\p{L}\p{N}]/u.test(child.value);
      if (joinsNext || joinsPrevious) {
        warnings.push(
          `${at(joinsNext ? next : child)} JSX removes the line break here, so two words join. Add {' '}.`,
        );
      }
    }
  }

  return {
    code: out.toString(),
    map: out.generateMap({ source: file, includeContent: true, hires: 'boundary' }),
    messages,
    warnings,
  };
}

/** `n` in `n === 1`, `n !== 1` and `n > 1`. Another test, such as `n > 10` or `n % 2 === 1`, is not about a plural. */
const countOf = (test: t.Node): t.Node | null =>
  test.type === 'BinaryExpression' &&
  /^([!=]==?|>)$/.test(test.operator) &&
  test.right.type === 'NumericLiteral' &&
  test.right.value === 1 &&
  /^(Identifier|(Optional)?MemberExpression)$/.test(test.left.type)
    ? test.left
    : null;

/** One place that cannot be translated. Only used inside `transform`, which collects them. */
class Mistake extends Error {}

const countLines = (code: string): number => code.split('\n').length;

const PLURAL_FORMS: ReadonlySet<string> = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

const hasWords = (source: string): boolean =>
  /\p{L}/u.test(source.replace(/\{[^{}]*\}|<\/?x\d+\s*\/?>/gu, '')) ||
  source.includes(', plural,') ||
  source.includes(', select,');

export function findImports(program: t.Program): Imports | null {
  const imports: Imports = {
    T: new Set(),
    Plural: new Set(),
    Select: new Set(),
    getters: new Set(),
    hooks: new Set(),
    Translate: new Set(),
  };
  let found = false;
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration' || !RUNTIME.test(statement.source.value)) continue;
    for (const specifier of statement.specifiers) {
      if (specifier.type !== 'ImportSpecifier') continue;
      const name =
        specifier.imported.type === 'Identifier'
          ? specifier.imported.name
          : specifier.imported.value;
      const local = specifier.local.name;
      if (name === 'T' || name === 'Plural' || name === 'Select') imports[name].add(local);
      else if (name === 'Translate') imports.Translate.add(local);
      else if (name === 'useT' || name === 'getT') {
        imports.getters.add(local);
        if (name === 'useT') imports.hooks.add(local);
      } else continue;
      found = true;
    }
  }
  return found ? imports : null;
}

type TypeDeclaration = t.TSTypeAliasDeclaration | t.TSInterfaceDeclaration;

/** Types and interfaces at the top of the file, by name, so that `{ t }: RowProps` can be followed. */
function findTypes(program: t.Program): Map<string, TypeDeclaration> {
  return blockTypes(program.body) ?? new Map();
}

/** The types and interfaces that a list of statements declares, or null when there are none. */
function blockTypes(body: readonly t.Node[]): Map<string, TypeDeclaration> | null {
  const types = new Map<string, TypeDeclaration>();
  for (const statement of body) {
    const inner =
      statement.type === 'ExportNamedDeclaration' ? statement.declaration : (statement as t.Node);
    if (inner?.type === 'TSTypeAliasDeclaration' || inner?.type === 'TSInterfaceDeclaration')
      types.set(inner.id.name, inner);
  }
  return types.size ? types : null;
}

const annotationOf = (node: t.Node): t.Node | null => {
  const annotation = 'typeAnnotation' in node ? node.typeAnnotation : null;
  return annotation && annotation.type === 'TSTypeAnnotation' ? annotation.typeAnnotation : null;
};

const keyName = (key: t.Node): string | null =>
  key.type === 'Identifier' ? key.name : key.type === 'StringLiteral' ? key.value : null;

/** `props.t` for a statement `props.t = value`, else null. */
function memberAssigned(statement: t.Node): string | null {
  if (statement.type !== 'ExpressionStatement') return null;
  const { expression } = statement;
  if (expression.type !== 'AssignmentExpression') return null;
  const target = expression.left;
  if (target.type !== 'MemberExpression' || target.computed) return null;
  if (target.object.type !== 'Identifier' || target.property.type !== 'Identifier') return null;
  return `${target.object.name}.${target.property.name}`;
}

/** Removes a name, and `name.t` with it, when a new value hides it. */
function forget(scope: Set<string>, name: string): void {
  scope.delete(name);
  for (const entry of scope) if (entry.startsWith(`${name}.`)) scope.delete(entry);
}

const isNamed = (node: t.JSXElement, names: ReadonlySet<string> | undefined): boolean =>
  node.openingElement.name.type === 'JSXIdentifier' && !!names?.has(node.openingElement.name.name);

const SKIPPED = new Set([
  'loc',
  'extra',
  'leadingComments',
  'trailingComments',
  'innerComments',
  'errors',
]);

export function childrenOf(node: t.Node): t.Node[] {
  const children: t.Node[] = [];
  const add = (value: unknown) => {
    if (typeof value === 'object' && value !== null && 'type' in value) {
      if (typeof value.type === 'string') children.push(value as t.Node);
    }
  };
  // This runs for every node of every file with messages, so it makes no list of pairs.
  for (const key of Object.keys(node)) {
    const value: unknown = node[key as keyof t.Node];
    if (typeof value !== 'object' || value === null || SKIPPED.has(key)) continue;
    if (Array.isArray(value)) value.forEach(add);
    else add(value);
  }
  return children;
}

/** Every name that a pattern such as `{ a, b: [c] }` declares. */
export function namesIn(node: t.Node): string[] {
  switch (node.type) {
    case 'Identifier':
      return [node.name];
    case 'ObjectPattern':
      return node.properties.flatMap((p) =>
        namesIn(p.type === 'RestElement' ? p.argument : p.value),
      );
    case 'ArrayPattern':
      return node.elements.flatMap((element) => (element ? namesIn(element) : []));
    case 'AssignmentPattern':
      return namesIn(node.left);
    case 'RestElement':
      return namesIn(node.argument);
    default:
      return [];
  }
}

/**
 * Text in an expression, such as `isNew ? 'New' : 'Old'`, would silently stay in the source language.
 * Without `inElements`, text of an element in the expression does not count.
 */
export function hidesText(
  node: t.Node | null | undefined,
  isT: (element: t.JSXElement) => boolean,
  inElements = true,
): boolean {
  const hides = (inner: t.Node | null | undefined): boolean => hidesText(inner, isT, inElements);
  switch (node?.type) {
    case 'JSXText':
      return /\p{L}/u.test(node.value);
    case 'JSXElement':
      // Text in its own <T> is translated there.
      return inElements && !isT(node) && node.children.some(hides);
    case 'JSXFragment':
      return inElements && node.children.some(hides);
    case 'JSXExpressionContainer':
      return hides(node.expression);
    case 'StringLiteral':
      return /\p{L}/u.test(node.value);
    case 'TemplateLiteral':
      return (
        node.quasis.some((quasi) => /\p{L}/u.test(quasi.value.raw)) || node.expressions.some(hides)
      );
    case 'ConditionalExpression':
      return hides(node.consequent) || hides(node.alternate);
    case 'LogicalExpression':
      return hides(node.left) || hides(node.right);
    case 'BinaryExpression':
      return node.operator === '+' && (hides(node.left) || hides(node.right));
    case 'TSAsExpression':
    case 'TSNonNullExpression':
    case 'TSSatisfiesExpression':
      return hides(node.expression);
    case 'CallExpression':
    case 'OptionalCallExpression':
      // items.map((item) => <b>Item {item}</b>)
      return node.arguments.some(
        (argument) =>
          (argument.type === 'ArrowFunctionExpression' || argument.type === 'FunctionExpression') &&
          (argument.body.type === 'BlockStatement'
            ? returnedBy(argument.body).some(hides)
            : hides(argument.body)),
      );
    default:
      return false;
  }
}

/** The values that a function returns, without the functions inside it. */
function returnedBy(node: t.Node): t.Node[] {
  if (node.type === 'ReturnStatement') return node.argument ? [node.argument] : [];
  if ('params' in node) return [];
  return childrenOf(node).flatMap(returnedBy);
}

function nameOf(node: t.Node): string {
  switch (node.type) {
    case 'Identifier':
      return node.name.replace(/[^\p{L}\p{N}_]/gu, '').replace(/^\p{N}+/u, '') || 'value';
    case 'MemberExpression':
    case 'OptionalMemberExpression':
      return node.computed ? nameOf(node.object) : nameOf(node.property);
    case 'CallExpression':
    case 'OptionalCallExpression': {
      // name.trim() is called "name", formatDate(date) is called "formatDate".
      const { callee } = node;
      return callee.type === 'MemberExpression' || callee.type === 'OptionalMemberExpression'
        ? nameOf(callee.object)
        : nameOf(callee);
    }
    case 'TSAsExpression':
    case 'TSNonNullExpression':
    case 'TSSatisfiesExpression':
    case 'AwaitExpression':
      return nameOf('expression' in node ? node.expression : node.argument);
    default:
      return 'value';
  }
}

const startsText = (node: t.Node): boolean =>
  node.type === 'JSXElement' ||
  (node.type === 'JSXExpressionContainer' &&
    node.expression.type !== 'JSXEmptyExpression' &&
    node.expression.type !== 'StringLiteral');

const text = (value: string): MessageNode[] => (value ? [{ type: 'text', value }] : []);

/** The whitespace rules of JSX: a line break and its indentation disappear, other spaces stay. */
function cookText(value: string): string {
  const lines = value.split(/\r\n|\n|\r/);
  return lines
    .map((line, index) => {
      let cooked = line.replaceAll('\t', ' ');
      if (index > 0) cooked = cooked.replace(/^ +/, '');
      if (index < lines.length - 1) cooked = cooked.replace(/ +$/, '');
      return cooked;
    })
    .filter(Boolean)
    .join(' ');
}

function joinText(nodes: readonly MessageNode[]): MessageNode[] {
  const joined: MessageNode[] = [];
  for (const node of nodes) {
    const last = joined.at(-1);
    if (node.type === 'text' && last?.type === 'text') {
      joined[joined.length - 1] = { type: 'text', value: last.value + node.value };
    } else joined.push(node);
  }
  return joined;
}

/**
 * Spaces at the ends stay in the page, but a model would lose them, so they are kept out of the message.
 * Other white space, such as a non-breaking space, is there on purpose and stays.
 */
function trim(nodes: readonly MessageNode[]) {
  const trimmed = [...nodes];
  const first = trimmed[0];
  const before = first?.type === 'text' && first.value.startsWith(' ');
  if (first?.type === 'text') trimmed[0] = { type: 'text', value: first.value.replace(/^ +/, '') };
  const last = trimmed.at(-1);
  const after = last?.type === 'text' && last.value.endsWith(' ');
  if (last?.type === 'text') {
    trimmed[trimmed.length - 1] = { type: 'text', value: last.value.replace(/ +$/, '') };
  }
  return {
    nodes: trimmed.filter((node) => node.type !== 'text' || node.value !== ''),
    before,
    after,
  };
}

/**
 * `#` in the text of a plural stands for the number, also inside a `<Select>` in it. A `#` inside
 * a nested `<Plural>` stands for that plural's number, so it is left alone.
 */
function nameCounts(nodes: readonly MessageNode[], name: string): MessageNode[] {
  return nodes.flatMap((node): MessageNode[] => {
    if (node.type === 'tag') return [{ ...node, children: nameCounts(node.children, name) }];
    if (node.type === 'choice' && node.kind === 'select') {
      const cases: Record<string, MessageNode[]> = Object.create(null);
      for (const [key, content] of Object.entries(node.cases))
        cases[key] = nameCounts(content, name);
      return [{ ...node, cases }];
    }
    if (node.type !== 'text') return [node];
    return node.value
      .split('#')
      .flatMap((part, index) => [
        ...(index > 0 ? [{ type: 'count', name } as const] : []),
        ...text(part),
      ]);
  });
}

export function parseFile(code: string, file: string, jsx: boolean): t.Program {
  try {
    const plugins = ['typescript', 'decorators', ...(jsx ? (['jsx'] as const) : [])] as const;
    return parse(code, { sourceType: 'module', plugins: [...plugins] }).program;
  } catch (error) {
    throw new BlankTranslationError('untranslatable', `${file} ${(error as Error).message}`);
  }
}
