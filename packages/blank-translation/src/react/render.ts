// Imported by its public name, because the bundler must see it as a separate client module.
import { TextMarker } from 'blank-translation/react/marker';
import { createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import { BlankTranslationError } from '../errors.ts';
import { findMessage, formatText, type MessageId, type Values } from '../format.ts';
import type { Translations } from '../locales.ts';
import type { FixedTextOnly, IsFixed, ValuesArgument } from './message-values.ts';
import { crossing, crossingElements, renderNodes } from './nodes.ts';

/** What the bundler plugin writes in place of the children of `<T>`. */
export type CompiledProps = {
  readonly id: MessageId;
  readonly source: string;
  readonly values?: Values;
  readonly elements?: readonly ReactElement[];
  readonly before?: boolean;
  readonly after?: boolean;
};

/**
 * Translates fixed text. The values come from the text itself: `t('Hi {name}')` is a type error without
 * `name`. So is giving `t` to a parameter of another type, where the bundler plugin would lose sight of it
 * and the text would stay untranslated.
 */
export type Translate = <const Source extends string>(
  /** Fixed text in your source language. `{name}` is a variable. */
  source: IsFixed<Source> extends true ? Source : FixedTextOnly,
  ...values: ValuesArgument<NoInfer<Source>>
) => string;

/** `server` is true for a server component, whose marker gets only what can cross to the browser. */
export function renderMessage(
  props: object,
  translations: Translations,
  server = false,
): ReactNode {
  if (!('source' in props)) throw missingPlugin();
  const { id, source, values = {}, elements = [], before, after } = props as CompiledProps;
  const { nodes, locale } = findMessage(translations, id, source);

  const words = renderNodes(nodes, values, elements, locale);
  // Written out here, because a bundler only drops the marker when it can see that this is false. A production
  // build sets it to "", and without the plugin there may be no `process`.
  if (
    typeof process !== 'undefined' &&
    process.env.BLANK_TRANSLATION_EDITOR === '1' &&
    !words.some(isTablePart)
  ) {
    // A box-less element tells the in-app editor which words came from which text, and shows its draft
    // while the editor has the text open. The key tells two texts with the same source and another
    // context apart. When the Next.js plugin wrote the translations into the code, it keeps the key
    // under "#" in development.
    const key = typeof id === 'string' ? id : id?.['#'];
    words.splice(
      0,
      words.length,
      createElement(
        TextMarker,
        {
          key: 'bt',
          textKey: key,
          source,
          locale: translations.locale,
          values: crossing(values, server),
          elements: crossingElements(elements, server),
        },
        ...words,
      ),
    );
  }
  return createElement(Fragment, null, before ? ' ' : null, ...words, after ? ' ' : null);
}

// The HTML parser moves an unknown element out of a table row or a select. Server HTML would then
// differ from what React hydrates, so a <T> that renders such parts gets no marker.
const TABLE_PARTS = new Set([
  'tr',
  'td',
  'th',
  'tbody',
  'thead',
  'tfoot',
  'caption',
  'col',
  'colgroup',
  'option',
  'optgroup',
]);
const isTablePart = (child: ReactNode): boolean =>
  typeof child === 'object' &&
  child !== null &&
  'type' in child &&
  typeof child.type === 'string' &&
  TABLE_PARTS.has(child.type);

// The plugins replace `process.env.BLANK_TRANSLATION_EDITOR` with "1" in development and with "" in a build, on
// the server and in the browser.
declare const process: { readonly env: Readonly<Record<string, string | undefined>> };

const warned = new Set<string>();

export const createTranslate = (translations: Translations): Translate => {
  // The plugin adds the third argument.
  const translate = (source: string, values: Values = {}, id?: MessageId): string => {
    if (id === undefined && !warned.has(source)) {
      warned.add(source);
      const { console } = globalThis as { console?: { warn(message: string): void } };
      console?.warn(
        `blank-translation: t(${JSON.stringify(source)}) stays untranslated, because the bundler plugin did not see where this t comes from. Call the result of useT() or getT() directly, or give a parameter the type Translate.`,
      );
    }
    return formatText(findMessage(translations, id, source), values);
  };
  // The types of `Translate` read the text. At run time it is any string.
  return translate as unknown as Translate;
};

export const missingPlugin = (): BlankTranslationError =>
  new BlankTranslationError(
    'missing-plugin',
    'The Blank Translation plugin did not process this <T>. Add blankTranslation() from "blank-translation/vite" or withBlankTranslation() from "blank-translation/next" to your config.',
  );
