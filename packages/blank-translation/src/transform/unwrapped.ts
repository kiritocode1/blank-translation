import type * as t from '@babel/types';
import { childrenOf, findImports, hidesText, parseFile } from './transform.ts';

export type Unwrapped = {
  readonly line: number;
  /** The start of the code, on one line. */
  readonly code: string;
  /**
   * - `element`: text that JSX shows. It needs `<T>`.
   * - `attribute`: text in an attribute that people read or hear, such as `placeholder`. It needs `t()`.
   * - `string`: another string that looks like a sentence. It can be text for people, or not.
   */
  readonly kind: 'element' | 'attribute' | 'string';
};

const ATTRIBUTES: ReadonlySet<string> = new Set([
  'alt',
  'aria-description',
  'aria-label',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
  'label',
  'placeholder',
  'title',
]);
/** What these hold is code, not text for people. */
const CODE: ReadonlySet<string> = new Set(['code', 'kbd', 'pre', 'samp', 'script', 'style']);
/** Calls whose strings are for developers. */
const DEVELOPER = /^(console\..*|invariant|assert)$/;
const LENGTH = 100;

/**
 * Lists the text in a file with JSX that is not in `<T>` or `t()` yet. It reads one file without types, so
 * a text that comes from another file is only found there.
 */
export function findUnwrapped(code: string, file: string): Unwrapped[] {
  // A .js file can hold JSX too. One without it is often not about people, such as a server or a script.
  if (!/\.[cm]?[jt]sx$/.test(file) && !(/\.[cm]?js$/.test(file) && /<\/|\/>/.test(code))) return [];
  const program = parseFile(code, file, true);
  const imports = findImports(program);
  const found: Unwrapped[] = [];
  const tagOf = (element: t.JSXElement) => {
    const { name } = element.openingElement;
    return name.type === 'JSXIdentifier' ? name.name : '';
  };
  const add = (node: t.Node, kind: Unwrapped['kind']) => {
    // An element without its attributes, which would push the text out of the line.
    const text = (
      node.type === 'JSXElement'
        ? `<${tagOf(node) || '...'}>${code.slice(node.openingElement.end ?? 0, node.end ?? 0)}`
        : code.slice(node.start ?? 0, node.end ?? 0)
    ).replace(/\s+/g, ' ');
    found.push({
      line: node.loc?.start.line ?? 0,
      code: text.length > LENGTH ? `${text.slice(0, LENGTH)}...` : text,
      kind,
    });
  };
  const isT = (element: t.JSXElement) => imports?.T.has(tagOf(element)) ?? false;
  const shows = (child: t.Node) =>
    child.type === 'JSXText'
      ? /\p{L}/u.test(child.value)
      : child.type === 'JSXExpressionContainer' && hidesText(child.expression, isT, false);

  /** `listed`: an element around this node is in the list already, so only its attributes are new. */
  const visit = (node: t.Node, listed: boolean): void => {
    switch (node.type) {
      case 'ImportDeclaration':
      case 'ThrowStatement':
        return;
      case 'JSXElement': {
        const { attributes } = node.openingElement;
        const off = attributes.some(
          (one) =>
            one.type === 'JSXAttribute' &&
            one.name.name === 'translate' &&
            one.value?.type === 'StringLiteral' &&
            one.value.value === 'no',
        );
        if (off) return;
        for (const attribute of attributes) visit(attribute, listed);
        if (isT(node) || CODE.has(tagOf(node))) return;
        const here = !listed && node.children.some(shows);
        if (here) add(node, 'element');
        for (const child of node.children) visit(child, listed || here);
        return;
      }
      case 'JSXFragment': {
        const here = !listed && node.children.some(shows);
        if (here) add(node, 'element');
        for (const child of node.children) visit(child, listed || here);
        return;
      }
      case 'JSXAttribute': {
        const { value } = node;
        const name = typeof node.name.name === 'string' ? node.name.name : '';
        const inside = value?.type === 'JSXExpressionContainer' ? value.expression : value;
        if (ATTRIBUTES.has(name) && hidesText(inside, isT)) add(node, 'attribute');
        // Other fixed attributes, such as className, are for the browser.
        else if (value?.type === 'JSXExpressionContainer') visit(value, false);
        return;
      }
      case 'StringLiteral':
      case 'TemplateLiteral':
        if (!listed && isSentence(node)) add(node, 'string');
        return;
      case 'CallExpression': {
        const callee = code.slice(node.callee.start ?? 0, node.callee.end ?? 0);
        // t('...') is done. The values of t() can still hold text.
        const fixed = imports && isTranslateCall(node, code);
        if (DEVELOPER.test(callee)) return;
        visit(node.callee, listed);
        for (const argument of node.arguments.slice(fixed ? 1 : 0)) visit(argument, listed);
        return;
      }
    }
    if (node.type.startsWith('TS') && !/^TS(As|Satisfies|NonNull)Expression$/.test(node.type))
      return;
    for (const child of childrenOf(node)) visit(child, listed);
  };
  visit(program, false);
  return found;
}

/** `t('...')` and `props.t('...')`. By name, because a wrong guess only hides one line of a list. */
const isTranslateCall = ({ callee }: t.CallExpression, code: string): boolean =>
  /(^|\.)t$/.test(code.slice(callee.start ?? 0, callee.end ?? 0));

/** Starts with a capital letter and has at least two words, such as "In progress". */
const isSentence = (node: t.StringLiteral | t.TemplateLiteral): boolean =>
  /^\p{Lu}[\p{L}\p{M}'’]*[,:]? +\S*\p{L}/u.test(
    node.type === 'StringLiteral' ? node.value : (node.quasis[0]?.value.cooked ?? ''),
  );
