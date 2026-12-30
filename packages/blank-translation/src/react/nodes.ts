import {
  cloneElement,
  createElement,
  Fragment,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { formatCount, pickCase, type Values } from '../format.ts';
import type { MessageNode } from '../message.ts';

/**
 * The React children of a parsed message: its words, its values, and the developer's elements with
 * the words of each tag inside. `<T>` renders a translation with it, and in development the marker
 * renders a draft from the in-app editor with it.
 */
export function renderNodes(
  nodes: readonly MessageNode[],
  values: Values,
  elements: readonly (ReactElement | null)[],
  locale: string,
): ReactNode[] {
  const uses = new Map<string, number>();
  const render = (list: readonly MessageNode[]): ReactNode[] => {
    const children: ReactNode[] = [];
    const add = (child: ReactNode) => {
      // One string instead of several, because <option> and many components expect plain text.
      const last = children.at(-1);
      if (typeof child === 'string' && typeof last === 'string')
        children[children.length - 1] = last + child;
      else children.push(child);
    };
    for (const node of list) {
      switch (node.type) {
        case 'text':
          add(node.value);
          break;
        case 'variable':
          // As it is, so that a component inside <T> gets the same children as without <T>.
          children.push(values[node.name] as ReactNode);
          break;
        case 'count':
          add(formatCount(values[node.name], locale));
          break;
        case 'choice':
          for (const child of render(pickCase(node, values, locale))) add(child);
          break;
        case 'tag': {
          const element = elements[node.id] ?? createElement(Fragment);
          // The number of the element is its key, so React keeps it when a language moves it. A language can
          // also use it twice, and the developer's own key still resets the component when it changes.
          const base = element.key === null ? `x${node.id}` : `x${node.id}:${element.key}`;
          const use = uses.get(base) ?? 0;
          uses.set(base, use + 1);
          const key = use === 0 ? base : `${base}/${use}`;
          children.push(cloneElement(element, { key }, ...render(node.children)));
          break;
        }
        default:
          node satisfies never;
      }
    }
    return children;
  };
  return render(nodes);
}

/**
 * The values a component can give the marker, which is a client component. A value that cannot cross,
 * such as a function, is left out, so that the page renders as in production; a draft shows it as
 * empty. On the server, an element of a server component is left out too: the server would render it
 * a second time for the marker.
 */
export function crossing(values: Values, server: boolean): Values {
  const kept: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(values))
    if (crosses(value, server)) kept[name] = value;
  return kept;
}

const crosses = (value: unknown, server: boolean): boolean => {
  const type = typeof value;
  return (
    value === null ||
    type === 'string' ||
    type === 'number' ||
    type === 'boolean' ||
    type === 'bigint' ||
    value instanceof Date ||
    (isValidElement(value) && (!server || renderedInBrowser(value))) ||
    (Array.isArray(value) && value.every((item) => crosses(item, server)))
  );
};

/**
 * The elements of a text that the marker may wrap the words of a draft in. The plugin writes each one
 * without children, and a server would render the element of a server component without them for the
 * marker, which can throw. So on the server only HTML elements and client components cross, and the
 * words of any other tag show without their element in a draft.
 */
export function crossingElements(
  elements: readonly ReactElement[],
  server: boolean,
): readonly (ReactElement | null)[] {
  // null, not an empty fragment: the server would unwrap a fragment in a list and ask for keys.
  return server
    ? elements.map((element) => (renderedInBrowser(element) ? element : null))
    : elements;
}

const CLIENT_REFERENCE = Symbol.for('react.client.reference');

/** An HTML element, or a client component, which the server sends to the browser as it is. */
const renderedInBrowser = ({ type }: ReactElement): boolean =>
  typeof type === 'string' ||
  ((typeof type === 'function' || (typeof type === 'object' && type !== null)) &&
    (type as { $$typeof?: unknown }).$$typeof === CLIENT_REFERENCE);
