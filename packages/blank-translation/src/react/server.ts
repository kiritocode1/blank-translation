import { TranslationProvider as ClientProvider } from 'blank-translation/react/provider';
import { createElement, type ReactElement, type ReactNode } from 'react';
import type { AppLocale } from '../locales.ts';
import { createTranslate, type Translate } from './render.ts';
import { requestTranslations } from './request.ts';

export type { RequestConfig } from './request-config.ts';
export { defineRequest } from './request-config.ts';

/** For async server code, such as `generateMetadata`: `const t = await getT()`. */
export async function getT(): Promise<Translate> {
  return createTranslate(await requestTranslations());
}

/** The language of the current request. */
export async function getLocale(): Promise<AppLocale> {
  return (await requestTranslations()).locale as AppLocale;
}

/** Put this in your root layout. It gives client components the language of the request. */
export async function TranslationProvider({
  children,
}: {
  readonly children: ReactNode;
}): Promise<ReactElement> {
  return createElement(ClientProvider, { translations: await requestTranslations(), children });
}
