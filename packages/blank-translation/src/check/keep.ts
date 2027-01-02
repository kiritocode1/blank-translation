import type { Report } from './check.ts';

/** Text in straight or curly double quotes. */
const QUOTED = /["“]([^"“”]+)["”]/g;
/** A run of letters and digits, joined by the marks code uses inside a name. */
const TOKEN = /[\p{L}\p{N}][\p{L}\p{N}._/+-]*[\p{L}\p{N}_]|[\p{L}\p{N}]/gu;

/**
 * Text the user typed, such as a search term or a word to type back. A quote that ends in a comma or
 * a full stop is speech, which a translator translates.
 */
const typed = (quote: string) => !/[,.;!?]$/.test(quote.trim());

/**
 * True when the words right before a quote say the user wrote it: a search or a match (`No results
 * for "blue mug"`, `No files match "invoice"`), something to type (`Type "yes"`), a name the user
 * gave (`a folder called "Taxes"`, `set to "Away"`), or one of the user's own items (`your search
 * "two bedroom flat"`, `Your reminder "call the landlord"`). Any other quote is a button label, a
 * title, speech or a scare quote, which a translator translates; the shape of a quote alone cannot
 * tell these apart.
 */
const userText = (before: string) =>
  /\b(?:(?:results|search(?:es|ed|ing)?) for|search(?:es)?|match(?:es|ed|ing)?|found|contain(?:s|ing)?|type[ds]?|enter(?:ed)?|called|named|(?:set|renamed|changed) to|reminder|note|status|folder|file|list|project|workspace|channel|network|tag)\s*:?\s*$/i.test(
    before,
  );

/**
 * True when no translator could write the token in another language:
 * - a version number, such as 2.4.1, but not a date such as 18.12.2003, which languages write
 *   their own way;
 * - a name with `_`, `/` or `+` inside, such as `sk_live_` or `Ctrl+K`, but not plain words
 *   joined by a slash, such as "and/or" or "km/h", or a unit such as "g/m2";
 * - a dotted name whose every part has two characters or more, such as `docs.acme.dev`, and not an
 *   abbreviation such as "U.S" or "e.g";
 * - a small letter before a capital, such as `GitHub` or `iOS`, but not a two-letter unit such as
 *   "pH" or "kW";
 * - capitals, a hyphen and three digits or more, such as the order number `A-48213`;
 * - one capital and two capitalised parts or more joined by hyphens, such as the header name
 *   `X-Request-Id`, but not "T-Shirt" or "X-Ray";
 * - letters and digits mixed inside one hyphen-free part, such as `7f3c9e1` or `F2`, but not a decade
 *   or a unit such as "1850s" or "5km", and not "4-month-old".
 */
function looksLikeCode(token: string): boolean {
  if (/^\d+(?:\.\d+){2,}$/.test(token)) return !/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(token);
  if (!/\p{L}/u.test(token)) return false;
  if (/^\p{L}+(?:\/\p{L}+)+$|^\p{Ll}{1,2}\d?\/\p{Ll}{1,2}\d?$/u.test(token)) return false;
  if (/[_/+]/.test(token)) return true;
  if (token.includes('.') && token.split('.').every((part) => part.length >= 2)) return true;
  if (token.length > 2 && /\p{Ll}\p{Lu}/u.test(token)) return true;
  if (/^\p{Lu}+-\p{N}{3,}$/u.test(token)) return true;
  if (/^\p{Lu}(?:-\p{Lu}\p{Ll}*){2,}$/u.test(token)) return true;
  return token
    .split('-')
    .some(
      (part) => /\p{L}/u.test(part) && /\p{N}/u.test(part) && !/^\p{N}+\p{L}{1,3}$/u.test(part),
    );
}

/**
 * Shapes the token grammar does not cover, each written the same in every language: keyboard
 * symbols (`⌘⇧D`), a slash command (`/remind`), a host with a port (`localhost:5173`), a file
 * extension on its own (`.png`), a Windows path (`C:\ProgramData\Acme`), and a handle or hashtag
 * with its mark (`@acme_help`, `#DeskTour`).
 */
const SHAPES =
  /[⌘⌥⇧⌃⎋⏎⌫⌦⇥]+[\p{L}\p{N}]?|(?<![\p{L}\p{N}/.~])\/\p{Ll}[\p{L}\p{N}_-]*|\p{L}[\p{L}\p{N}.-]{0,252}:\d{2,5}(?!\d)|\.\p{Ll}[\p{Ll}\p{N}]{1,4}(?![\p{L}\p{N}])|\b\p{Lu}:\\[\p{L}\p{N}._\\-]*[\p{L}\p{N}_]|(?<![\p{L}\p{N}_&])[@#]\p{L}[\p{L}\p{N}_]*/gu;

/** Words of the source a translation must show unchanged. */
function keptWords(source: string): Set<string> {
  const found = new Set<string>();
  for (const match of source.matchAll(QUOTED)) {
    const quote = match[1];
    if (quote && typed(quote) && userText(source.slice(0, match.index))) found.add(quote.trim());
  }
  for (const match of source.matchAll(TOKEN)) {
    const [token] = match;
    // The handle and hashtag shape keeps the name with its mark.
    if (!looksLikeCode(token) || /[@#]$/.test(source.slice(0, match.index))) continue;
    // An official document number such as 2007/98/EC: each language writes its own abbreviation
    // after the last slash (CE, EG, WE), so only the numbers must stay.
    const numbered = /^(\d+(?:\/\d+)+\/)\p{Lu}{1,4}$/u.exec(token);
    // Capitalised words around a name with a small letter before a capital are part of it:
    // "iCloud Drive", "Acme Logistics GmbH". Words before it count only inside a sentence, so the
    // verb of "Open WhatsApp" is not taken.
    const camel = /\p{Ll}\p{Lu}/u.test(token);
    const next = camel
      ? /^ (\p{Lu}\p{Ll}+)\b/u.exec(source.slice(match.index + token.length))?.[1]
      : undefined;
    const before = camel
      ? /\p{Ll} ((?:\p{Lu}\p{Ll}+ )+)$/u.exec(source.slice(0, match.index))?.[1]
      : undefined;
    found.add(numbered?.[1] ?? `${before ?? ''}${token}${next ? ` ${next}` : ''}`);
  }
  for (const [shape] of source.matchAll(SHAPES)) found.add(shape);
  for (const [, command] of source.matchAll(COMMAND)) {
    const words = command?.split(' ') ?? [];
    const end = words.findIndex((word) => FUNCTION_WORDS.has(word));
    const kept = end === -1 ? words : words.slice(0, end);
    if (kept.length >= 2) found.add(kept.join(' '));
  }
  const ending = source.includes(':') ? COLON_END.exec(source)?.[1] : undefined;
  if (ending && !ending.split(' ').some((word) => FUNCTION_WORDS.has(word))) found.add(ending);
  const subject = commandSubject(source);
  if (subject) found.add(subject);
  for (const [, before = '', flags = ''] of source.includes('--') ? source.matchAll(FLAG) : []) {
    const words = before.split(' ').filter(Boolean);
    let start = words.length;
    while (start > 0 && !FUNCTION_WORDS.has(words[start - 1] ?? '')) start--;
    found.add([...words.slice(start), flags].join(' '));
  }
  for (const [, caps, prefix] of source.matchAll(TYPED_WORD)) {
    const word = caps ?? prefix;
    if (word) found.add(word);
  }
  return found;
}

/**
 * A word the user types or a prefix a value starts with: a word in capitals after "type" (`Type
 * DELETE to confirm`), or any word after "starts with" or "begin with" (`begin with AKIA`).
 */
const TYPED_WORD =
  /(?:(?:^|[.!?:;,]\s+)[Tt]ype\s+(\p{Lu}{2,}\b)|\b(?:start|begin)s?\s+with\s+(?!(?:a|an|the|your|this|that)\b)([\p{L}\p{N}][\p{L}\p{N}_-]*))/gu;

/**
 * Lowercase words after "run" or "type" at the start of a clause, as in "If it fails, run docker
 * compose up again": interface text names a command this way. The words up to the first function
 * word are the command.
 */
const COMMAND =
  /(?:^|[.!?:;,]\s+)(?:[Rr]un|[Tt]ype)\s+(\p{Ll}(?:[\p{Ll}\p{N}._-]*[\p{Ll}\p{N}])?(?: \p{Ll}(?:[\p{Ll}\p{N}._-]*[\p{Ll}\p{N}])?)*)/gu;

/**
 * A long option such as `--release`, with the lowercase words right before it, as in "Build the
 * binary with cargo build --release": the words up to the last function word are the command.
 */
const FLAG =
  /(?<![\p{L}\p{N}._-])((?:\p{Ll}[\p{Ll}\p{N}._-]* )*)(--\p{Ll}[\p{Ll}\p{N}-]*(?: --\p{Ll}[\p{Ll}\p{N}-]*)*)/gu;

/**
 * Lowercase words after a colon that end the text with no full stop, as in "Start the local server:
 * yarn dev": two words or more, and none may be a function word. The clause before the colon needs
 * three words or more, so a label and its value (`Sort by: newest first`) are not read as a command.
 */
const COLON_END =
  /(?:^|[.!?]\s+)(?:[^\s:]+ ){2,}[^\s:]+:\s+(\p{Ll}[\p{Ll}\p{N}._-]*(?: \p{Ll}[\p{Ll}\p{N}._-]*)*? \p{Ll}(?:[\p{Ll}\p{N}._-]*[\p{Ll}\p{N}])?)$/u;

/**
 * A text that starts with a lowercase command as the subject of its verb, as in "terraform plan
 * shows what will change": two words or more, none a function word, then a verb ending in "s".
 * English starts a sentence with a small letter only for code; legal fragments that do ("in the
 * adaptation text", "member states shall") have a function word or no such verb.
 */
const LOWERCASE_START = /^\p{Ll}[\p{Ll}\p{N}._-]*(?: \p{Ll}[\p{Ll}\p{N}._-]*)*/u;
function commandSubject(source: string): string | undefined {
  const words = LOWERCASE_START.exec(source)?.[0].split(' ') ?? [];
  for (const [i, word] of words.entries()) {
    if (FUNCTION_WORDS.has(word)) return undefined;
    if (i >= 2 && /^\p{Ll}{2,}s$/u.test(word)) return words.slice(0, i).join(' ');
  }
  return undefined;
}

/** English articles, pronouns, prepositions, conjunctions and a few adverbs that end a command. */
const FUNCTION_WORDS = new Set(
  'a an the this that these those it its them their your my our his her any all some each every to in on at for from with by of into onto over under about before after until when while if and or but then again now once so as is are was be here there'.split(
    ' ',
  ),
);

/**
 * Sends a translation to review when it changed a word the reader must see as written:
 * - text in double quotes that the words before it say the user wrote, such as a search term (`No
 *   files match "invoice"`) or a name they gave (`a folder called "Taxes"`);
 * - tokens shaped like code, such as `docs.acme.dev`, `sk_live_`, `GitHub`, `2.4.1`, `A-48213`,
 *   `X-Request-Id`, `⌘K`, `/remind`, `localhost:5173`, `.png`, `C:\ProgramData\Acme` or
 *   `@acme_help`, with the capitalised words that belong to a name such as `iCloud Drive`; of a
 *   document number such as `2007/98/EC`, only the numbers;
 * - a command: after "run" or "type" at the start of a clause (`run docker compose up`), before a
 *   long option (`with cargo build --release`), at the start of the text before its verb
 *   (`terraform plan shows`), or after a colon at the end of the text (`Start the local server:
 *   yarn dev`);
 * - a word in capitals after "type" (`Type DELETE`) and the word after "starts with" (`starts with
 *   AKIA`).
 *
 * It lets the translator change:
 * - any other quote: speech (it ends in punctuation), a scare quote (`Our "no questions asked"
 *   returns`), a button label (`Tap "Add to cart"`) or a title (`reading "The Quiet Orchard"`);
 * - a date with dots, words or units joined by a slash (`and/or`, `g/m2`), a two-letter unit (`pH`),
 *   a decade (`1850s`), an abbreviation (`U.S.`), a two-part hyphenated word (`T-Shirt`) and the
 *   abbreviation of a document number (`/EC`);
 * - lowercase text that starts with a function word or has no verb ending in "s" (`member states
 *   shall notify`), and the value of a short label (`Sort by: newest first`);
 * - names written as plain words, such as a brand or a plan name, which are not guessed: a
 *   capitalised word is as often a month, a place or a page title that a translator translates.
 *
 * The rule guesses, so a translation that changed one goes to a person, never to a retry.
 *
 * `source` and `target` are one plural or select case of each, without tags.
 */
export function checkKept(source: string, target: string, report: Report): void {
  const text = withoutAddresses(plain(target));
  for (const word of keptWords(withoutAddresses(plain(source)))) {
    if (!contains(text, word)) report('review', 'name-lost', word);
  }
}

/** Composed accents, so a name pasted with decomposed ones still matches. */
const plain = (text: string) => text.normalize('NFC');

/** Links and email addresses have checks of their own, and a link may point to a localized page. */
const withoutAddresses = (text: string) =>
  text.replace(
    /https?:\/\/[^\s<>"')]+|[A-Za-z0-9._%+-]{1,254}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g,
    ' ',
  );

// Korean, Chinese, Japanese and Thai write a particle or the next word right after a name. Script
// extensions also cover marks those scripts share, such as the Japanese long vowel mark ー.
const JOINS = /[\p{L}\p{N}]/u;
const NO_SPACES = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}\p{scx=Thai}]/u;
const joins = (char: string | undefined) => !!char && JOINS.test(char) && !NO_SPACES.test(char);

/**
 * True when `word` is in `text` and not part of a longer word, as "GitLab" in "GitLabs" or
 * "rk_test_" in "erk_test_".
 */
function contains(text: string, word: string): boolean {
  const edgeStart = JOINS.test(word[0] ?? '');
  const edgeEnd = JOINS.test(word.at(-1) ?? '');
  for (let at = text.indexOf(word); at !== -1; at = text.indexOf(word, at + 1)) {
    if (edgeStart && joins(text[at - 1])) continue;
    if (edgeEnd && joins(text[at + word.length])) continue;
    return true;
  }
  return false;
}
