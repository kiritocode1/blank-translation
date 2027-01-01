// Reads the message format in the type system, so that `t('Hi {name}')` asks for `name`. The grammar is
// the one of `parseMessage` in ../message.ts. Quoted text, such as `'{'`, is left to the bundler plugin.

/** What a type error shows when the text is not fixed, or when `t` goes where the plugin cannot follow it. */
export type FixedTextOnly = string & {
  readonly 'blank-translation': "t() needs fixed text, such as t('Hi {name}', { name }). To pass t on, give the parameter the type Translate.";
};

/**
 * False for `string` and for a text with a changing part, such as `Hello ${string}`. An object must have every
 * key that is one fixed text, but none of the keys that a pattern allows.
 */
export type IsFixed<Source extends string> =
  Record<never, never> extends Record<Source, unknown> ? false : true;

/** The values that a message needs: a number for a plural, and a text or a number for anything else. */
export type MessageValues<Source extends string> = Source extends `${string}'${Special}${string}`
  ? Readonly<Record<string, string | number>>
  : Flat<Text<Source, []>>;

/** The arguments after the text: none when the message has no variables. */
export type ValuesArgument<Source extends string> = string extends Source
  ? [values?: Readonly<Record<string, string | number>>]
  : Source extends `${string}'${Special}${string}`
    ? [values?: MessageValues<Source>]
    : Source extends `${string}{${string}`
      ? [values: MessageValues<Source>]
      : [];

type Special = '{' | '}' | '<' | '>' | '#';
type Flat<Found> = { readonly [Name in keyof Found]: Found[Name] };
type Space = ' ' | '\n' | '\t' | '\r';
type Trim<Word extends string> = Word extends `${Space}${infer Rest}`
  ? Trim<Rest>
  : Word extends `${infer Rest}${Space}`
    ? Trim<Rest>
    : Word;

/** What is open around the current place: a case such as `one {...}`, or a whole `{n, plural, ...}`. */
type Open = 'case' | 'choice';

/** Inside text, `{` starts a variable, a plural or a select, and `}` ends the case around it. */
type Text<
  Rest extends string,
  Around extends Open[],
  Found = unknown,
> = Rest extends `${infer Before}{${infer After}`
  ? Before extends `${string}}${string}`
    ? End<Rest, Around, Found>
    : Brace<After, Around, Found>
  : Rest extends `${string}}${string}`
    ? End<Rest, Around, Found>
    : Found;

type Brace<
  Rest extends string,
  Around extends Open[],
  Found,
> = Rest extends `${infer Head}}${infer After}`
  ? Head extends `${infer Name},${infer Kind},${string}`
    ? Rest extends `${string},${string},${infer Listed}`
      ? Cases<
          Listed,
          ['choice', ...Around],
          Found & { [Key in Trim<Name>]: Trim<Kind> extends 'select' ? string | number : number }
        >
      : Found
    : Text<After, Around, Found & { [Key in Trim<Head>]: string | number }>
  : Found;

/** Between the cases of a plural or select, `{` starts a case, and `}` ends the whole choice. */
type Cases<
  Rest extends string,
  Around extends Open[],
  Found,
> = Rest extends `${infer Before}{${infer After}`
  ? Before extends `${string}}${string}`
    ? End<Rest, Around, Found>
    : Text<After, ['case', ...Around], Found>
  : End<Rest, Around, Found>;

type End<
  Rest extends string,
  Around extends Open[],
  Found,
> = Rest extends `${string}}${infer After}`
  ? Around extends ['case', ...infer Outer extends Open[]]
    ? Cases<After, Outer, Found>
    : Around extends ['choice', ...infer Outer extends Open[]]
      ? Text<After, Outer, Found>
      : Found
  : Found;
