import "react";
type FixedTextOnly = string & {
  readonly 'blank-translation': "t() needs fixed text, such as t('Hi {name}', { name }). To pass t on, give the parameter the type Translate.";
};
type IsFixed<Source extends string> = Record<never, never> extends Record<Source, unknown> ? false : true;
type MessageValues<Source extends string> = Source extends `${string}'${Special}${string}` ? Readonly<Record<string, string | number>> : Flat<Text<Source, []>>;
type ValuesArgument<Source extends string> = string extends Source ? [values?: Readonly<Record<string, string | number>>] : Source extends `${string}'${Special}${string}` ? [values?: MessageValues<Source>] : Source extends `${string}{${string}` ? [values: MessageValues<Source>] : [];
type Special = '{' | '}' | '<' | '>' | '#';
type Flat<Found> = { readonly [Name in keyof Found]: Found[Name]; };
type Space = ' ' | '\n' | '\t' | '\r';
type Trim<Word extends string> = Word extends `${Space}${infer Rest}` ? Trim<Rest> : Word extends `${infer Rest}${Space}` ? Trim<Rest> : Word;
type Open = 'case' | 'choice';
type Text<Rest extends string, Around extends Open[], Found = unknown> = Rest extends `${infer Before}{${infer After}` ? Before extends `${string}}${string}` ? End<Rest, Around, Found> : Brace<After, Around, Found> : Rest extends `${string}}${string}` ? End<Rest, Around, Found> : Found;
type Brace<Rest extends string, Around extends Open[], Found> = Rest extends `${infer Head}}${infer After}` ? Head extends `${infer Name},${infer Kind},${string}` ? Rest extends `${string},${string},${infer Listed}` ? Cases<Listed, ['choice', ...Around], Found & { [Key in Trim<Name>]: Trim<Kind> extends 'select' ? string | number : number; }> : Found : Text<After, Around, Found & { [Key in Trim<Head>]: string | number; }> : Found;
type Cases<Rest extends string, Around extends Open[], Found> = Rest extends `${infer Before}{${infer After}` ? Before extends `${string}}${string}` ? End<Rest, Around, Found> : Text<After, ['case', ...Around], Found> : End<Rest, Around, Found>;
type End<Rest extends string, Around extends Open[], Found> = Rest extends `${string}}${infer After}` ? Around extends ['case', ...infer Outer extends Open[]] ? Cases<After, Outer, Found> : Around extends ['choice', ...infer Outer extends Open[]] ? Text<After, Outer, Found> : Found : Found;
export type Translate = <const Source extends string>(
source: IsFixed<Source> extends true ? Source : FixedTextOnly, ...values: ValuesArgument<NoInfer<Source>>) => string;
export {};