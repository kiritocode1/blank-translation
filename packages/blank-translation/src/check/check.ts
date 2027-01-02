import { BlankTranslationError } from '../errors.ts';
import { type ChoiceKind, type MessageNode, parseMessage } from '../message.ts';
import { toAscii } from '../split.ts';
import { checkKept } from './keep.ts';
import { checkMeaning } from './meaning.ts';
import { pluralForms } from './plural.ts';
import { checkTerms, type Terms } from './terms.ts';
import { listVariants, type Variant } from './variants.ts';

/** `accept`: save it. `review`: save it as unapproved and show it to a person. `reject`: never save it. */
export type Verdict = 'accept' | 'review' | 'reject';

export type IssueCode =
  | 'malformed'
  | 'no-words'
  | 'control-character'
  | 'unbalanced-direction'
  | 'new-url'
  | 'value-lost'
  | 'date-order'
  | 'term-missing'
  | 'name-lost'
  | 'meaning-lost'
  | 'unchanged'
  | 'untranslated'
  | 'wrong-script'
  | 'commentary'
  | 'context-leaked'
  | 'repetition'
  | 'too-long'
  | 'no-context'
  | 'choice-added'
  | 'choice-lost'
  | 'choice-kind'
  | 'case-missing'
  | 'case-unknown'
  | 'variable-unknown'
  | 'variable-lost'
  | 'variable-repeated'
  | 'tag-unknown'
  | 'tag-lost'
  | 'tag-emptied'
  | 'tag-filled'
  | 'tag-repeated'
  | 'tag-split'
  | 'tag-moved';

export type Issue = {
  readonly severity: 'review' | 'reject';
  readonly code: IssueCode;
  /** What is affected, for people and for a retry prompt. */
  readonly detail: string;
};

export type CheckInput = {
  readonly source: string;
  /** The translation. Treated as untrusted, so bad input gives a `reject` and never throws. */
  readonly target: string;
  /** Locale of `target`, as a BCP 47 tag. */
  readonly locale: string;
  /** Locale of `source`. With it, a copy into the same language, such as from en to en-GB, is allowed. */
  readonly sourceLocale?: string;
  /** What the model was told about the text. A part of it in the answer means the model copied it in. */
  readonly context?: string;
  /** The glossary for `locale`. A translation without a required word waits for review. */
  readonly terms?: Terms;
};

export type CheckResult = { readonly verdict: Verdict; readonly issues: readonly Issue[] };

export type Report = (severity: Issue['severity'], code: IssueCode, detail: string) => void;
type Side = {
  /** The language of the text, which decides the plural case a number gets. */
  readonly locale: string;
  readonly text: string;
  readonly variants: readonly Variant[];
  readonly choices: ReadonlyMap<string, Choice>;
};
type Choice = { readonly kind: ChoiceKind; readonly keys: Set<string> };

/**
 * Decides if a translation is safe to save. It proves that variables, tags and plural forms survived,
 * and catches answers that are not a translation at all, such as the source copied back or a note
 * from the model. It cannot prove that the meaning is right.
 *
 * @throws {BlankTranslationError} when `source` is missing or malformed, or a plural needs a locale the runtime does not know.
 */
export function checkTranslation(input: CheckInput): CheckResult {
  const { source, target, locale } = input;
  if (typeof source !== 'string' || typeof locale !== 'string')
    throw new BlankTranslationError(
      'invalid-message',
      'checkTranslation needs a source and a locale',
    );
  if (typeof target !== 'string') {
    const issue: Issue = {
      severity: 'reject',
      code: 'malformed',
      detail: 'the translation is not text',
    };
    return { verdict: 'reject', issues: [issue] };
  }
  const from = read(source, input.sourceLocale ?? 'en');
  let to: Side;
  try {
    to = read(target, locale);
  } catch (error) {
    if (!(error instanceof BlankTranslationError)) throw error;
    const issue: Issue = { severity: 'reject', code: 'malformed', detail: error.message };
    return { verdict: 'reject', issues: [issue] };
  }

  // A small model can repeat itself until it reaches its limit. That is no translation, and the checks below
  // would take seconds to say so, in which nothing else runs.
  const [before, after] = [longest(from.variants), longest(to.variants)];
  if (after > ENDLESS && after > before * 5) {
    const detail = `${after} characters from ${before}`;
    return { verdict: 'reject', issues: [{ severity: 'reject', code: 'too-long', detail }] };
  }

  const issues = new Map<string, Issue>();
  const report: Report = (severity, code, detail) => {
    const key = `${severity} ${code} ${detail}`;
    if (!issues.has(key)) issues.set(key, { severity, code, detail });
  };
  checkText(from, to, report);
  // Case by case, so a word kept in one plural or select case does not excuse another case. A case
  // of the translation that stands for several of the source must keep the words of each.
  for (const variant of to.variants) {
    for (const original of from.variants) {
      if (!sameSituation(original, variant, from)) continue;
      checkKept(original.text, variant.text, (severity, code, detail) =>
        report(severity, code, detail + when(variant)),
      );
    }
  }
  if (input.terms) checkTerms(from.text, to.text, input.terms, report);
  if (input.sourceLocale) checkDates(from.text, to.text, input.sourceLocale, locale, report);
  checkMeaning(
    {
      // Each sentence of the translation with the source sentence a reader would see in its place.
      pairs: to.variants.flatMap((variant) => {
        const original = from.variants.find((o) => sameSituation(o, variant, from));
        return original
          ? [{ source: original.text, target: variant.text, where: when(variant) }]
          : [];
      }),
      locale,
      sourceLocale: input.sourceLocale,
      context: input.context,
    },
    report,
  );
  checkChoices(from, to, locale, report);
  checkVariants(from, to, locale, report);

  const list = [...issues.values()];
  const rejected = list.some((issue) => issue.severity === 'reject');
  return { verdict: rejected ? 'reject' : list.length ? 'review' : 'accept', issues: list };
}

function read(message: string, locale: string): Side {
  const nodes = parseMessage(message);
  return {
    locale,
    text: plainText(nodes),
    variants: listVariants(nodes),
    choices: listChoices(nodes),
  };
}

function plainText(nodes: readonly MessageNode[]): string {
  let text = '';
  for (const node of nodes) {
    if (node.type === 'text') text += node.value;
    if (node.type === 'tag') text += plainText(node.children);
    if (node.type === 'choice') text += Object.values(node.cases).map(plainText).join(' ');
  }
  return text;
}

function listChoices(nodes: readonly MessageNode[], found = new Map<string, Choice>()) {
  for (const node of nodes) {
    if (node.type === 'tag') listChoices(node.children, found);
    if (node.type === 'choice') {
      const choice = found.get(node.name) ?? { kind: node.kind, keys: new Set<string>() };
      found.set(node.name, choice);
      for (const [key, content] of Object.entries(node.cases)) {
        choice.keys.add(key);
        listChoices(content, found);
      }
    }
  }
  return found;
}

const URL_PATTERN = /https?:\/\/[^\s<>"')]+/g;
/** The links in a text, without the punctuation that ends a sentence after one. */
const linksIn = (text: string) =>
  (text.match(URL_PATTERN) ?? []).map((url) => url.replace(/[.,;:!?。、，！？]+$/u, ''));
// biome-ignore lint/suspicious/noControlCharactersInRegex: finding control characters is the purpose
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffd]/;
/** In characters. Longer than any interface text that is five times its source. */
const ENDLESS = 2000;
const longest = (variants: readonly Variant[]) => Math.max(...variants.map((v) => v.length));

function checkText(from: Side, to: Side, report: Report): void {
  if (CONTROL.test(to.text)) {
    report('reject', 'control-character', 'control or replacement character');
  }
  if (!directionIsBalanced(to.text)) {
    report('reject', 'unbalanced-direction', 'a text direction mark is not closed');
  }
  for (const url of linksIn(to.text)) {
    if (!from.text.includes(url)) report('review', 'new-url', url);
  }
  // Case by case, so a code cannot move to another case of a plural or select. A case of the
  // translation that stands for several cases of the source, as when Japanese drops a plural, must
  // keep the values of each of them.
  for (const variant of to.variants) {
    for (const original of from.variants) {
      if (sameSituation(original, variant, from))
        checkValues(original.text, variant.text, when(variant), report);
    }
  }
  const before = longest(from.variants);
  const after = longest(to.variants);
  // German can be three times as long as English. Five times is a model that did not stop.
  if (after > 60 && after > before * 3) {
    const severity = after > before * 5 ? 'reject' : 'review';
    report(severity, 'too-long', `${after} characters from ${before}`);
  }
}

/**
 * Links, email addresses and numbers that no translation writes in words must reach the reader
 * unchanged. A link can point to a page in the reader's language, so a lost link goes to a person.
 */
function checkValues(source: string, target: string, where: string, report: Report): void {
  for (const url of linksIn(source)) {
    if (!target.includes(url)) report('review', 'value-lost', url + where);
  }
  // A link is judged above, by a person. Its numbers, such as an article id, are part of it.
  const from = source.replace(URL_PATTERN, ' ');
  const to = target.replace(URL_PATTERN, ' ');
  const addresses = new Set((to.match(EMAIL) ?? []).map((a) => a.toLowerCase()));
  for (const address of from.match(EMAIL) ?? []) {
    if (!addresses.has(address.toLowerCase())) report('reject', 'value-lost', address + where);
  }
  const needed = exactNumbers(from);
  if (!needed.length) return;
  // A translation can put two numbers side by side, as in "48213 03/04/2026". Read apart, they are
  // still the numbers of the source. "1.234" in the source can be 1234 or 1.234, so a decimal with
  // three digits after the point, such as Arabic "١٫٢٣٤", also counts as 1234.
  const numbers = new Set([...exactNumbers(to, true, true), ...exactNumbers(to, false, true)]);
  // "A-123 456 items" may be a code and a count, not 123456. When the translation has each group
  // as a number of its own, it kept them. A group inside another grouped number does not count, so
  // an IBAN with a group repeated or dropped is still caught.
  const grouped = groupedNumbers(from);
  const alone = singleGroups(to);
  for (const number of needed) {
    if (numbers.has(number)) continue;
    if (grouped.get(number)?.every((group) => alone.has(group))) continue;
    report('reject', 'value-lost', number + where);
  }
}

type DateOrder = 'mdy' | 'dmy' | 'ymd';
const ORDER_NAMES = { mdy: 'month/day/year', dmy: 'day/month/year', ymd: 'year/month/day' };
const DATE_SHORT = /(?<!\d)(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/g;
const DATE_YEAR_FIRST = /(?<!\d)(\d{4})([/.-])(\d{1,2})\2(\d{1,2})(?!\d)/g;

/**
 * "03/04/2026" is 4 March in English and 3 April in German. A translation that keeps the numbers
 * in the source's order tells a reader in another locale the wrong day, so a person decides.
 */
function checkDates(
  source: string,
  target: string,
  sourceLocale: string,
  locale: string,
  report: Report,
): void {
  const from = dateOrder(sourceLocale);
  const to = dateOrder(locale);
  if (!from || !to || from === to) return;
  const written = readDates(toAscii(target), to);
  const has = (year: string, month: number, day: number) =>
    written.some((d) => d.year === year && d.month === month && d.day === day);
  for (const date of readDates(toAscii(source), from)) {
    if (date.month === date.day) continue;
    // Only the source's digits in the source's order, with the right date nowhere in the
    // translation. Another date of the same year is a different date, not a mistake.
    if (!has(date.year, date.month, date.day) && has(date.year, date.day, date.month)) {
      report(
        'review',
        'date-order',
        `${date.text} is ${ORDER_NAMES[from]}, but ${locale} reads ${ORDER_NAMES[to]}`,
      );
    }
  }
}

function readDates(text: string, order: DateOrder) {
  const dates: { text: string; year: string; month: number; day: number }[] = [];
  for (const [whole, a = '', , b = '', year = ''] of text.matchAll(DATE_SHORT)) {
    const [month, day] = order === 'mdy' ? [a, b] : [b, a];
    dates.push({ text: whole, year, month: Number(month), day: Number(day) });
  }
  for (const [whole, year = '', , month = '', day = ''] of text.matchAll(DATE_YEAR_FIRST)) {
    dates.push({ text: whole, year, month: Number(month), day: Number(day) });
  }
  return dates;
}

const dateOrders = new Map<string, DateOrder | undefined>();

/** The order of day, month and year in the locale's short date, such as "dmy" for German. */
function dateOrder(locale: string): DateOrder | undefined {
  // A date formatter takes longer to make than all the other checks of a text together.
  if (!dateOrders.has(locale)) dateOrders.set(locale, readDateOrder(locale));
  return dateOrders.get(locale);
}

function readDateOrder(locale: string): DateOrder | undefined {
  try {
    const parts = new Intl.DateTimeFormat(locale, { dateStyle: 'short' })
      .formatToParts(0)
      .map((part) => part.type[0])
      .filter((letter) => letter === 'd' || letter === 'm' || letter === 'y')
      .join('');
    return parts === 'mdy' || parts === 'dmy' || parts === 'ymd' ? parts : undefined;
  } catch {
    return undefined;
  }
}

// ASCII only: Japanese and Korean write a particle right after an address, as in "billing@acme.exampleに".
// At most 254 characters before the @, which is more than a whole address can have. Without a limit, a long run of letters is read again
// from each of them.
const EMAIL = /[A-Za-z0-9._%+-]{1,254}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;

/**
 * Numbers that no translation writes in words: four digits or more, such as a year, an IBAN, an
 * order number or a one-time code, and numbers with a decimal part, such as a rate of 1.5%. They are
 * in ASCII digits, with a minus sign when they have one. A model may write them in the target's
 * digits or group them differently, so "١٠٬٠٠٠", "10.000", "10 000" and "1,00,000" are read as the
 * same kind of number and "1,5" is 1.5, but a digit or a sign it drops or changes is caught. A date
 * may change its order: "12/31/2025" and "31.12.2025" both keep 2025.
 *
 * With `spaces`, digit groups split by spaces ("DE89 3704 0044", "10 000") are one number. Without
 * it, each group is read on its own. With `both`, a point or comma before three digits is read both
 * ways: Arabic "١٫٢٣٤" is also 1234, and "1.234" is also the decimal 1.234.
 */
function exactNumbers(text: string, spaces = true, both = false): string[] {
  const raw = toAscii(text);
  if (!/\d/.test(raw)) return [];
  const ascii = withoutSeparators(raw);
  const joined = spaces
    ? ascii.replace(SPACED, (run) =>
        groupsOf(run)
          .map((g) => g.join(''))
          .join(' '),
      )
    : ascii;
  // A sign only after a space or a bracket: the hyphen in "A-48213" or "2025-2026" is not one.
  const sign = '((?<=^|[\\s(])[-\u2212])?';
  const long = [...joined.matchAll(new RegExp(`${sign}(\\d+)`, 'g'))]
    .filter(([, , digits]) => (digits ?? '').length >= 4)
    .map(([, minus, digits]) => (minus ? '-' : '') + digits);
  // Not a part of "31.12.2025" or "v1.2.3", whose parts are the long numbers or a version.
  const decimal = new RegExp(`(?<![\\d.,٫])${sign}(\\d+)[.,٫](\\d+)(?![.,٫]?\\d)`, 'g');
  const decimals = (from: string) =>
    [...from.matchAll(decimal)].flatMap(([, minus, whole, part = '']) => {
      const sign = minus ? '-' : '';
      // 1.5 and 1,50 are the same value.
      const value = `${sign}${whole}.${part.replace(/0+$/, '') || '0'}`;
      return both && part.length === 3 ? [value, `${sign}${whole}${part}`] : [value];
    });
  // With `both`, "1.234" is also read before the thousands rule joins it, as the decimal 1.234.
  return [...long, ...decimals(joined), ...(both ? decimals(raw) : [])];
}

/**
 * Splits a space-separated run into the numbers it holds. Groups are one number, as in "10 000" or
 * "DE89 3704 0044 0532 0130 00": groups of three or four digits, after a first group that is no
 * longer, with a shorter last group only after two full ones. Groups of four, as in a card number or
 * an IBAN, need three groups at least, because "A-1234 2026" is a code and a year. "48213 03/04/2026"
 * is two numbers too.
 */
function groupsOf(run: string): string[][] {
  const groups = run.split(/[ \u00a0\u202f]/);
  const out: string[][] = [];
  let i = 0;
  while (i < groups.length) {
    const first = groups[i] ?? '';
    const size = groups[i + 1]?.length ?? 0;
    let end = i + 1;
    while (groups[end + 1]?.length === size) end++;
    const last = groups[end + 1];
    if (last !== undefined && last.length < size && end - i >= 2) end++;
    // Groups of four need three groups at least, as in a card number or an IBAN.
    const isNumber =
      (size === 3 || size === 4) && first.length <= size && (size === 3 || end - i >= 2);
    if (!isNumber) {
      out.push([first]);
      i++;
      continue;
    }
    out.push(groups.slice(i, end + 1));
    i = end + 1;
  }
  return out;
}

/** Thousands separators removed, as in "1,000,000", "1.000" and Indian "1,00,000". */
function withoutSeparators(ascii: string): string {
  return ascii
    .replace(/(?<![\d.,٬])\d{1,2}(?:[,٬]\d{2})+[,٬]\d{3}(?![\d,٬])/g, (n) => n.replace(/[,٬]/g, ''))
    .replace(/(\d)[.,'’٬](?=\d{3}(?!\d))/g, '$1');
}

const SPACED = /(?<!\d)\d+(?:[ \u00a0\u202f]\d+)+/g;

/** The numbers that `exactNumbers` joins from groups, such as 123456 from "123 456", with their groups. */
function groupedNumbers(text: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const [run] of withoutSeparators(toAscii(text)).matchAll(SPACED)) {
    for (const groups of groupsOf(run)) if (groups.length > 1) found.set(groups.join(''), groups);
  }
  return found;
}

/**
 * Numbers written on their own, not as a group of a longer number. Groups joined by a space, a
 * hyphen, a dash, a point or a slash are one number, as in "DE89-3704-0044".
 */
function singleGroups(text: string): Set<string> {
  const runs =
    withoutSeparators(toAscii(text)).match(/\d+(?:[ \u00a0\u202f\-\u2010-\u2013./]\d+)*/g) ?? [];
  return new Set(runs.filter((run) => /^\d+$/.test(run)));
}

/** Direction marks are normal in Arabic and Hebrew, but an open one changes the text that follows the message. */
function directionIsBalanced(text: string): boolean {
  let embeds = 0;
  let isolates = 0;
  for (const char of text) {
    if (/[\u202a\u202b\u202d\u202e]/.test(char)) embeds++;
    if (char === '\u202c') embeds--;
    if (/[\u2066-\u2068]/.test(char)) isolates++;
    if (char === '\u2069') isolates--;
    if (embeds < 0 || isolates < 0) return false;
  }
  return embeds === 0 && isolates === 0;
}

function checkChoices(from: Side, to: Side, locale: string, report: Report): void {
  for (const [name, choice] of to.choices) {
    const original = from.choices.get(name);
    if (!original) report('reject', 'choice-added', name);
    else if (original.kind !== choice.kind) report('reject', 'choice-kind', name);
    else if (choice.kind === 'select') {
      for (const key of original.keys) {
        if (!choice.keys.has(key)) report('reject', 'case-missing', `${name}: ${key}`);
      }
      for (const key of choice.keys) {
        if (!original.keys.has(key)) report('reject', 'case-unknown', `${name}: ${key}`);
      }
    } else {
      const forms = pluralForms(locale, choice.kind);
      for (const form of forms.all) {
        if (!choice.keys.has(form)) {
          report(forms.common.has(form) ? 'reject' : 'review', 'case-missing', `${name}: ${form}`);
        }
      }
      for (const key of choice.keys) {
        if (!key.startsWith('=') && !forms.all.has(key)) {
          report('reject', 'case-unknown', `${name}: ${key}`);
        }
      }
    }
  }
  for (const [name, choice] of from.choices) {
    // With only "other", or in a language with one form, "{n} tabs" says the same as the plural.
    const optional =
      choice.keys.size === 1 ||
      (choice.kind !== 'select' && pluralForms(locale, choice.kind).all.size === 1);
    if (!to.choices.has(name) && !optional) report('reject', 'choice-lost', name);
  }
}

function checkVariants(from: Side, to: Side, locale: string, report: Report): void {
  const variables = new Set(
    from.variants.flatMap((v) => [...v.variables.keys(), ...v.path.keys()]),
  );
  const tags = new Set(from.variants.flatMap((v) => [...v.tags.keys()]));
  // Plurals that show their number in at least one case, so every case for several numbers needs it.
  const counted = new Set(
    from.variants.flatMap((v) => [...v.path.keys()].filter((name) => v.variables.has(name))),
  );
  for (const variant of to.variants) {
    for (const [name, choice] of variant.path) {
      if (counted.has(name) && !variant.variables.has(name) && !impliesNumber(choice, locale)) {
        report('reject', 'variable-lost', lostVariable(name, variant, locale));
      }
    }
    for (const name of variant.variables.keys()) {
      if (!variables.has(name)) report('reject', 'variable-unknown', name);
    }
    for (const id of variant.tags.keys()) {
      if (!tags.has(id)) report('reject', 'tag-unknown', `x${id}`);
    }
    for (const original of from.variants) {
      if (sameSituation(original, variant, from)) compare(original, variant, locale, report);
    }
  }
}

/** True when a reader who sees `variant` in the translation would have seen `original` in the source. */
function sameSituation(original: Variant, variant: Variant, from: Side): boolean {
  for (const [name, { key }] of original.path) {
    const chosen = variant.path.get(name)?.key;
    if (chosen === undefined) continue;
    if (key !== sourceCase(from, name, chosen)) return false;
  }
  return true;
}

/**
 * The case of the source that a reader sees where the translation shows `key`. A German "=1" that
 * English lacks is English "one", the case English shows for 1. Any other unknown case is "other".
 */
function sourceCase(from: Side, name: string, key: string): string {
  const choice = from.choices.get(name);
  if (!choice || choice.keys.has(key)) return key;
  if (choice.kind !== 'select' && key.startsWith('=')) {
    const rules = new Intl.PluralRules(from.locale, {
      type: choice.kind === 'plural' ? 'cardinal' : 'ordinal',
    });
    const form = rules.select(Number(key.slice(1)));
    if (choice.keys.has(form)) return form;
  }
  return 'other';
}

function compare(original: Variant, variant: Variant, locale: string, report: Report): void {
  const where = when(variant);
  if (original.hasWords && !variant.hasWords) {
    // "{home} vs {away}" can become "{home} : {away}", so a person decides when variables remain.
    const severity = variant.variables.size > 0 ? 'review' : 'reject';
    report(severity, 'no-words', `the translation has no words${where}`);
  }

  for (const [name, times] of original.variables) {
    const found = variant.variables.get(name) ?? 0;
    if (found === 0) {
      if (!impliesNumber(variant.path.get(name), locale))
        report('reject', 'variable-lost', lostVariable(name, variant, locale));
    } else if (found !== times) report('review', 'variable-repeated', name + where);
  }

  for (const [id, before] of original.tags) {
    const after = variant.tags.get(id);
    const tag = `x${id}${where}`;
    if (!after) {
      report('reject', 'tag-lost', tag);
      continue;
    }
    if (before.full && !after.full) report('reject', 'tag-emptied', tag);
    if (!before.full && after.full) report('reject', 'tag-filled', tag);
    if (!before.full && after.empty !== before.empty) report('reject', 'tag-repeated', tag);
    // A German verb can split one link into two. That is valid, but a person should look.
    if (before.full && after.full > before.full) report('review', 'tag-split', tag);
    if ([...after.parents].some((parent) => !before.parents.has(parent))) {
      report('review', 'tag-moved', tag);
    }
  }
}

/** Names the plural and select cases, such as " when count=few". */
function when(variant: Variant): string {
  const path = [...variant.path].map(([name, { key }]) => `${name}=${key}`);
  return path.length ? ` when ${path.join(', ')}` : '';
}

/** A model that reads "one" as 1 repeats its mistake, so this names another number that uses the form. */
function lostVariable(name: string, variant: Variant, locale: string): string {
  const choice = variant.path.get(name);
  const also =
    choice && choice.kind !== 'select' && pluralForms(locale, choice.kind).also.get(choice.key);
  const hint =
    typeof also === 'number' ? `. "${choice?.key}" is also for ${also}, so show the number` : '';
  return name + when(variant) + hint;
}

/** "Close one tab" may leave out the number, because the form is for that number only. "Close tabs" may not. */
function impliesNumber(
  choice: { kind: ChoiceKind; key: string } | undefined,
  locale: string,
): boolean {
  if (!choice || choice.kind === 'select') return false;
  return choice.key.startsWith('=') || pluralForms(locale, choice.kind).exact.has(choice.key);
}
