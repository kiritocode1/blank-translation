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

/** Attributes that people read or hear. */
export const ATTRIBUTES: ReadonlySet<string> = new Set([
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
export const CODE: ReadonlySet<string> = new Set(['code', 'kbd', 'pre', 'samp', 'script', 'style']);
/** Calls whose strings are for developers. */
const DEVELOPER = /^(console\..*|invariant|assert)$/;
const LENGTH = 100;

// A .js file can hold JSX too. One without it is often not about people, such as a server or a script.
export const hasJsx = (code: string, file: string): boolean =>
  /\.[cm]?[jt]sx$/.test(file) || (/\.[cm]?js$/.test(file) && /<\/|\/>/.test(code));

export const tagOf = ({ openingElement: { name } }: t.JSXElement): string =>
  name.type === 'JSXIdentifier' ? name.name : '';

/** An element with `translate="no"`, which stays as it is with everything in it. */
export const isOff = ({ openingElement }: t.JSXElement): boolean =>
  openingElement.attributes.some(
    (one) =>
      one.type === 'JSXAttribute' &&
      one.name.name === 'translate' &&
      one.value?.type === 'StringLiteral' &&
      one.value.value === 'no',
  );

/** The start of a node's code on one line, and of an element without its attributes, which would hide the text. */
export const shorten = (node: t.Node, code: string): string =>
  shortened(
    node.type === 'JSXElement'
      ? `<${tagOf(node) || '...'}>${code.slice(node.openingElement.end ?? 0, node.end ?? 0)}`
      : code.slice(node.start ?? 0, node.end ?? 0),
  );

export function shortened(code: string): string {
  const text = code.replace(/\s+/g, ' ').trim();
  return text.length > LENGTH ? `${text.slice(0, LENGTH)}...` : text;
}

/**
 * Lists the text in a file with JSX that is not in `<T>` or `t()` yet. It reads one file without types, so
 * a text that comes from another file is only found there.
 */
export function findUnwrapped(code: string, file: string): Unwrapped[] {
  if (!hasJsx(code, file)) return [];
  const program = parseFile(code, file, true);
  const imports = findImports(program);
  const found: Unwrapped[] = [];
  const add = (node: t.Node, kind: Unwrapped['kind']) => {
    found.push({ line: node.loc?.start.line ?? 0, code: shorten(node, code), kind });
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
        if (isOff(node)) return;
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
