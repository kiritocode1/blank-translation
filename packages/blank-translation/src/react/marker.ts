'use client';
import {
  Component,
  createElement,
  type ReactElement,
  type ReactNode,
  useSyncExternalStore,
} from 'react';
import type { Values } from '../format.ts';
import { type MessageNode, parseMessage } from '../message.ts';
import { renderNodes } from './nodes.ts';

// In development each <T> renders inside this marker. It tells the in-app editor which words came from
// which text, and while the editor has a text open, it shows the draft in place of the translation. It
// is a client component, so a text that a server component rendered can show a draft too.

/**
 * The drafts that the editor shows on the page, by language and then by the key of the text, or its
 * source without a key. A page can show two languages, and a draft belongs to one of them.
 */
const drafts = new Map<string, { owner: string; nodes: readonly MessageNode[] }>();
/**
 * What the editor saved since the page loaded, by the same key. In Vite the page does not load the locale
 * file again after a save, so these words stand in for it until the next reload.
 */
const saved = new Map<string, readonly MessageNode[]>();
const slot = (locale: string, text: string) => `${locale}\n${text}`;
const listeners = new Set<() => void>();

/** Which text a draft is for, and the editor page that shows it. */
export type DraftOf = { readonly locale: string; readonly text: string; readonly owner: string };

/**
 * Shows a draft on the page in every place of the text, or the translation again with `undefined`.
 * A draft that does not parse, such as one with an open `{` while a person types, keeps the last one.
 * Only the page that showed the newest draft of a text can take it away: a panel that closes while a
 * newer one shows the same text leaves its draft.
 */
export function showDraft({ locale, text, owner }: DraftOf, message: string | undefined): void {
  const at = slot(locale, text);
  if (message === undefined) {
    if (drafts.get(at)?.owner !== owner) return;
    drafts.delete(at);
  } else {
    try {
      drafts.set(at, { owner, nodes: parseMessage(message) });
    } catch {
      return;
    }
  }
  for (const listener of listeners) listener();
}

/** Shows a saved message in every place of the text. It stays when the editor closes the text. */
export function showSaved({ locale, text }: Omit<DraftOf, 'owner'>, message: string): void {
  saved.set(slot(locale, text), parseMessage(message));
  for (const listener of listeners) listener();
}

/** What the page shows in place of the translation it loaded: an open draft, else a saved message. */
export const draftOf = (locale: string, text: string): readonly MessageNode[] | undefined =>
  drafts.get(slot(locale, text))?.nodes ?? saved.get(slot(locale, text));

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export type TextMarkerProps = {
  /** The key of the text in the locale files. */
  readonly textKey: string | undefined;
  readonly source: string;
  /** The language of the page, which plural rules and numbers of a draft follow. */
  readonly locale: string;
  readonly values: Values;
  readonly elements: readonly (ReactElement | null)[];
  readonly children?: ReactNode;
};

export function TextMarker({
  textKey,
  source,
  locale,
  values,
  elements,
  children,
}: TextMarkerProps): ReactElement {
  const id = textKey ?? source;
  // The server and the first render in the browser show no draft, so the page hydrates as it is.
  const draft = useSyncExternalStore(
    subscribe,
    () => draftOf(locale, id),
    () => undefined,
  );
  const attributes = {
    'data-bt-source': source,
    ...(textKey ? { 'data-bt-id': textKey } : {}),
    ...(draft ? { 'data-bt-draft': '' } : {}),
    style: { display: 'contents' },
  };
  if (!draft) return createElement('bt-t', attributes, children);
  // A draft that parses can still fail to render, such as words inside a <br>. The page then keeps the
  // translation until the person changes the draft.
  return createElement(
    'bt-t',
    attributes,
    createElement(
      DraftBoundary,
      { draft, fallback: children },
      ...renderNodes(draft, values, elements, locale),
    ),
  );
}

type BoundaryProps = {
  readonly draft: readonly MessageNode[];
  readonly fallback: ReactNode;
  readonly children?: ReactNode;
};
type BoundaryState = {
  readonly draft: readonly MessageNode[] | undefined;
  readonly failed: boolean;
};

/** Shows the translation in place of a draft that throws while it renders, until the draft changes. */
class DraftBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { draft: undefined, failed: false };

  static getDerivedStateFromProps(
    props: BoundaryProps,
    state: BoundaryState,
  ): BoundaryState | null {
    return props.draft === state.draft ? null : { draft: props.draft, failed: false };
  }

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { failed: true };
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
