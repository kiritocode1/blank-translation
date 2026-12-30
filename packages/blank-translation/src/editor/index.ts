'use client';
import type { ReactNode } from 'react';
import { createElement, lazy, Suspense, use } from 'react';
import { TranslationContext } from '../react/context.ts';
import type { EditorProps } from './ui/types';

const Editor = lazy(() => import('./ui/editor'));

/**
 * The editor in your app, for development: a toolbar in a corner, a panel with the texts of the page, and a pick tool
 * to open a text where it appears. Put it inside the TranslationProvider. It renders nothing in a production build.
 */
export function TranslationEditor(props: EditorProps): ReactNode {
  const { locale, sourceLocale } = use(TranslationContext);

  if (!editing()) {
    return null;
  }

  return createElement(
    Suspense,
    { fallback: null },
    createElement(Editor, { ...props, locale, sourceLocale }),
  );
}

export type { EditorProps, Position } from './ui/types';

// The plugins replace this exact text with "1" in development.
declare const process: { readonly env: Readonly<Record<string, string | undefined>> };

function editing(): boolean {
  try {
    return process.env.BLANK_TRANSLATION_EDITOR === '1';
  } catch {
    return false;
  }
}
