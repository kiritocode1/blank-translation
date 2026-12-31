import type { Report } from './check.ts';
import { VARIABLE } from './meaning.ts';
import { PLACES } from './places.ts';

/** Text the user typed, in straight or curly double quotes. */
const QUOTED = /["“]([^"“”]+)["”]/g;
/** A run of letters and digits, joined by the marks code uses inside a name. */
const TOKEN = /[\p{L}\p{N}][\p{L}\p{N}._@/+-]*[\p{L}\p{N}_]|[\p{L}\p{N}]/gu;

/**
 * True when no translator could write the token in another language: a name with a mark inside, a
 * digit or a capital inside, or a version number such as 2.4.1.
 */
function looksLikeCode(token: string): boolean {
  if (/^\d+(?:\.\d+){2,}$/.test(token)) return true;
  if (!/\p{L}/u.test(token)) return false;
  return /[._@/+]/.test(token) || /\p{Ll}\p{Lu}/u.test(token) || /\p{N}/u.test(token);
}

/**
 * English function words: pronouns, determiners, prepositions, conjunctions and auxiliaries. Written
 * from the closed word classes of English grammar, not from any text the rule is scored on. A command
 * does not take one as its argument: "run npm to update" is the command "npm".
 */
const FUNCTION_WORDS = new Set(
  `a an the this that these those my your his her its our their i you he she it we they me him us
  them who whom whose which what where when why how all any both each every few many more most some
  such no nor not only own same so than too very and or but if then else because as until while of at
  by for with about against between into through during before after above below to from up down in
  out on off over under again further once here there is are was were be been being have has had do
  does did can could will would shall should may might must yes please`.split(/\s+/),
);

type Word = { text: string; start: boolean; joined: boolean; gap: string };

/**
 * The words of the text. `start`: it starts a sentence. `joined`: only one space separates it from
 * the word before, so the two can be one name. `gap`: what separates it from the word before.
 */
function words(text: string): Word[] {
  const out: Word[] = [];
  let end = 0;
  for (const match of text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)) {
    const gap = text.slice(end, match.index);
    const before = text.slice(0, match.index).trimEnd();
    end = match.index + match[0].length;
    out.push({
      text: match[0],
      start: before === '' || /[.!?:]["”)]?$/.test(before),
      joined: gap === ' ',
      gap,
    });
  }
  return out;
}

/**
 * A capitalised word that can be part of a name. Not an acronym in capitals, which often has a local
 * form (VAT is MwSt in German).
 */
const nameLike = (word: string) => /^\p{Lu}/u.test(word) && /\p{Ll}/u.test(word);

/**
 * After these words a capitalised noun is a title that translators translate, as in "this
 * Agreement", "our Privacy Policy" or "the courts of Berlin". A brand usually stands bare.
 */
const TITLE_BEFORE = new Set(
  'the this that these those my your his her its our their a an of'.split(' '),
);

/** Runs of capitalised words that do not start a sentence, such as "Apple Pay". */
function names(text: string): string[] {
  const out: string[] = [];
  let run: string[] = [];
  let title = false;
  let previous = '';
  const flush = () => {
    const name = run.join(' ');
    // "Berlin-Charlottenburg" is a part of Berlin.
    const place = PLACES.has(name) || PLACES.has(name.split('-')[0] ?? '');
    if (run.length && !title && !place) out.push(name);
    run = [];
  };
  const list = words(text);
  for (const [i, word] of list.entries()) {
    if (!word.joined) flush();
    const next = list[i + 1];
    // "Notion, Slack and Linear": the first item of a list of names is a name, though it starts a sentence.
    const listed = word.start && next?.gap === ', ' && nameLike(next.text);
    if (nameLike(word.text) && (!word.start || listed)) {
      if (!run.length) title = TITLE_BEFORE.has(previous);
      run.push(word.text);
    } else flush();
    previous = word.text.toLowerCase();
  }
  flush();
  return out;
}

/**
 * Words of the source a translation must show unchanged. Names and commands are read from English
 * grammar, so only an English source has them. German capitalises every noun.
 */
function keptWords(source: string, english: boolean): Set<string> {
  const found = new Set<string>();
  for (const [, quoted] of source.matchAll(QUOTED)) if (quoted) found.add(quoted.trim());
  for (const [token] of source.matchAll(TOKEN)) if (looksLikeCode(token)) found.add(token);
  if (!english) return found;
  for (const name of names(source)) found.add(name);
  for (const command of commands(source)) found.add(command);
  return found;
}

/**
 * A lowercase word of three letters or more with no vowel is a tool name, not English, as in "npm".
 * With the lowercase word after it, it is a command the reader types, so the two are kept together.
 * Two letters would catch the ordinal endings "st", "nd", "rd" and "th".
 */
function commands(text: string): string[] {
  const out: string[] = [];
  const list = words(text);
  for (const [i, word] of list.entries()) {
    if (!/^\p{Ll}{3,}$/u.test(word.text) || /[aeiouy]/.test(word.text)) continue;
    const next = list[i + 1];
    const argument = next?.joined && /^\p{Ll}+$/u.test(next.text) && !FUNCTION_WORDS.has(next.text);
    out.push(argument ? `${word.text} ${next.text}` : word.text);
  }
  return out;
}

/**
 * Sends a translation to review when it changed a word the reader must see as written. It keeps:
 * text in double quotes, which the user typed; tokens shaped like code, such as `docs.acme.dev`,
 * `sk_live_`, `GitHub`, `DE123456789` or `2.4.1`; a tool name with no vowel and its argument, such as
 * `npm install`; and a run of capitalised words inside a sentence, such as a brand or a plan name.
 *
 * It lets the translator change what translators do write in their own language: a capitalised word
 * after "the", "our", "this", "of" and similar words, which is a title such as "our Terms of Service";
 * an acronym in capitals, such as VAT; a country or large city; and the first word of a sentence,
 * unless it starts a list of names. Names and commands are looked for only when `sourceLocale` is
 * English; quotes and code shapes in any language. The rule guesses, so a translation that changed
 * one goes to a person, never to a retry.
 *
 * `source` and `target` are one plural or select case of each, without tags.
 */
export function checkKept(
  source: string,
  target: string,
  sourceLocale: string,
  report: Report,
): void {
  const english = sourceLocale.toLowerCase().split(/[-_]/)[0] === 'en';
  const text = withoutAddresses(plain(target));
  for (const word of keptWords(withoutAddresses(plain(source)), english)) {
    if (!contains(text, word)) report('review', 'name-lost', word);
  }
}

/** The text without the marks that stand for variables. */
const plain = (text: string) => text.normalize('NFC').replaceAll(VARIABLE, '');

/** Links and email addresses have checks of their own, and a link may point to a localized page. */
const withoutAddresses = (text: string) =>
  text.replace(/https?:\/\/[^\s<>"')]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, ' ');

// Korean, Chinese, Japanese and Thai write a particle or the next word right after a name.
const JOINS = /[\p{L}\p{N}]/u;
const NO_SPACES =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
const joins = (char: string | undefined) => !!char && JOINS.test(char) && !NO_SPACES.test(char);

/** True when `word` is in `text` and not the start or end of a longer word, as "Linear" in "Lineare". */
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
