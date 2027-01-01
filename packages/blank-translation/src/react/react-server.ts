import { type ReactNode, use } from 'react';
import type { AppLocale } from '../locales.ts';
import type { PluralProps, SelectProps, TProps } from './props.ts';
import { createTranslate, missingPlugin, renderMessage, type Translate } from './render.ts';
import { requestTranslations } from './request.ts';

// Imported by its public name, because the bundler must see it as a separate client module.
export { TranslationProvider } from 'blank-translation/react/provider';

// `blank-translation/react` resolves to this file inside server components.
export function T(props: TProps): ReactNode {
  return renderMessage(props, use(requestTranslations()), true);
}
export function Plural(_: PluralProps): ReactNode {
  throw missingPlugin();
}
export function Select(_: SelectProps): ReactNode {
  throw missingPlugin();
}
export function useT(): Translate {
  return createTranslate(use(requestTranslations()));
}
export function useLocale(): AppLocale {
  return use(requestTranslations()).locale as AppLocale;
}
