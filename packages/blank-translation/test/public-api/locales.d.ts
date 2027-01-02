export interface AppLocales {}
export type AppLocale = [keyof AppLocales] extends [never] ? string : keyof AppLocales;
export type LocaleEntry = {
  readonly source: string;
  readonly target: string;
  readonly state: 'accepted' | 'review';
};
export type LocaleFile = Readonly<Record<string, LocaleEntry>>;
export type Translations = {
  readonly locale: string;
  readonly sourceLocale: string;
    readonly messages: Readonly<Record<string, string>>;
};
type Loaded = Readonly<Record<string, {
  readonly target: string;
  readonly state: string;
} | string>>;
type Loader = () => Promise<{
  readonly default: Loaded;
}>;
export type Locales<Locale extends string> = {
  readonly sourceLocale: Locale;
  readonly locales: readonly Locale[];
    has(locale: string | undefined): locale is Locale;
    load(locale: string | readonly string[] | undefined): Promise<Translations>;
};
export declare function defineLocales<Source extends string, Target extends string>(sourceLocale: Source, loaders: Readonly<Record<Target, Loader>>): Locales<Source | Target>;
export {};