import { ReactElement, ReactNode } from "react";
import { AppLocale } from "./locales.js";
import { Translate } from "./render.js";
import { RequestConfig, defineRequest } from "./request-config.js";
export declare function getT(): Promise<Translate>;
export declare function getLocale(): Promise<AppLocale>;
export declare function TranslationProvider({ children }: {
  readonly children: ReactNode;
}): Promise<ReactElement>;
export { type RequestConfig, defineRequest };