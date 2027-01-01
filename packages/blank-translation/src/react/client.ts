'use client';
import { type ReactNode, use, useMemo } from 'react';
import type { AppLocale } from '../locales.ts';
import { TranslationContext } from './context.ts';
import type { PluralProps, SelectProps, TProps } from './props.ts';
import { createTranslate, missingPlugin, renderMessage, type Translate } from './render.ts';

export { TranslationProvider, type TranslationProviderProps } from './provider.ts';
export type { PluralProps, SelectProps, TProps, Translate };

/** Translates its content. Write elements and variables inside it as usual. */
export function T(props: TProps): ReactNode {
  return renderMessage(props, use(TranslationContext));
}

/** Text that depends on a number. Only works inside `<T>`. */
export function Plural(_: PluralProps): ReactNode {
  throw missingPlugin();
}

/** Text that depends on a fixed set of values. Only works inside `<T>`. */
export function Select(_: SelectProps): ReactNode {
  throw missingPlugin();
}

/** For text outside of elements, such as a placeholder: `const t = useT()`, then `t('Search files')`. */
export function useT(): Translate {
  const translations = use(TranslationContext);
  return useMemo(() => createTranslate(translations), [translations]);
}

/** The language on screen. */
export function useLocale(): AppLocale {
  return use(TranslationContext).locale as AppLocale;
}
