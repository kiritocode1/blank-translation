import { BlankTranslationError } from '../errors.ts';
import type { ChoiceKind } from '../message.ts';

export type PluralForms = {
  /** Every form the language has. */
  readonly all: ReadonlySet<string>;
  /** Forms that a whole number from 0 to 1000 can select. Polish "other", for example, only matches fractions. */
  readonly common: ReadonlySet<string>;
  /** Forms for exactly one number, such as Arabic "two". Russian "one" is not here, because 21 also uses it. */
  readonly exact: ReadonlySet<string>;
  /** For "zero", "one" and "two", another number that uses the form. Hindi "one" is also for 0. */
  readonly also: ReadonlyMap<string, number>;
};

const NAMED = new Map([
  ['zero', 0],
  ['one', 1],
  ['two', 2],
]);

const cache = new Map<string, PluralForms>();

export function pluralForms(locale: string, kind: Exclude<ChoiceKind, 'select'>): PluralForms {
  const key = `${kind}:${locale}`;
  const known = cache.get(key);
  if (known) return known;
  // For a language it does not know, Intl silently uses the machine's own locale. The result would differ per machine.
  if (!isSupported(locale)) {
    throw new BlankTranslationError(
      'unsupported-locale',
      `"${locale}" is not a locale with plural rules in this runtime. Use a BCP 47 tag such as "pt-BR".`,
    );
  }
  const rules = new Intl.PluralRules(locale, { type: kind === 'plural' ? 'cardinal' : 'ordinal' });
  const uses = new Map<string, number>();
  const also = new Map<string, number>();
  for (let n = 0; n <= 1000; n++) {
    const form = rules.select(n);
    uses.set(form, (uses.get(form) ?? 0) + 1);
    if (NAMED.has(form) && NAMED.get(form) !== n && !also.has(form)) also.set(form, n);
  }
  const forms: PluralForms = {
    all: new Set<string>(rules.resolvedOptions().pluralCategories),
    common: new Set(uses.keys()),
    exact: new Set([...uses].filter(([, count]) => count === 1).map(([form]) => form)),
    also,
  };
  cache.set(key, forms);
  return forms;
}

function isSupported(locale: string): boolean {
  try {
    return Intl.PluralRules.supportedLocalesOf(locale).length > 0;
  } catch {
    return false;
  }
}

const ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'];

/**
 * The plural forms of a language, smallest first, as CLDR lists them. Node 22 gives them in
 * alphabetical order and Node 24 in this one, so code that shows or numbers them sorts first.
 */
export function formsInOrder(rules: Intl.PluralRules): string[] {
  return [...rules.resolvedOptions().pluralCategories].sort(
    (a, b) => ORDER.indexOf(a) - ORDER.indexOf(b),
  );
}
