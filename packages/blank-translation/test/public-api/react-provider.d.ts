import { ReactElement, ReactNode } from "react";
import { Translations } from "./locales.js";
export type TranslationProviderProps = {
    readonly translations: Translations;
  readonly children: ReactNode;
};
export declare function TranslationProvider({ translations, children }: TranslationProviderProps): ReactElement;