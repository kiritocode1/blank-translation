'use client';
import { createElement, type ReactElement, type ReactNode, useSyncExternalStore } from 'react';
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
const drafts = new Map<string, readonly MessageNode[]>();
const slot = (locale: string, text: string) => `${locale}\n${text}`;
const listeners = new Set<() => void>();

/**
 * Shows a draft on the page in every place of the text, or the translation again with `undefined`.
 * A draft that does not parse, such as one with an open `{` while a person types, keeps the last one.
 */
export function showDraft(locale: string, text: string, message: string | undefined): void {
  if (message === undefined) drafts.delete(slot(locale, text));
  else {
    try {
      drafts.set(slot(locale, text), parseMessage(message));
    } catch {
      return;
    }
  }
  for (const listener of listeners) listener();
}

/** The draft that the page shows for a text, if any. */
export const draftOf = (locale: string, text: string): readonly MessageNode[] | undefined =>
  drafts.get(slot(locale, text));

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
  readonly elements: readonly ReactElement[];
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
  return draft
    ? createElement('bt-t', attributes, ...renderNodes(draft, values, elements, locale))
    : createElement('bt-t', attributes, children);
}
