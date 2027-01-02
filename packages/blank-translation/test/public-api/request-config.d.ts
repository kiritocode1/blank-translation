import { Locales } from "./locales.js";
export type RequestConfig = {
    readonly locales: Pick<Locales<string>, 'has' | 'sourceLocale'>;
    readonly locale: () => string | undefined | Promise<string | undefined>;
};
export declare const defineRequest: (config: RequestConfig) => RequestConfig;