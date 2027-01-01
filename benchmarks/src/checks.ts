import { type MessageNode, parseMessage } from '../../packages/blank-translation/src/message.ts';
import type { Check, Language } from './case.ts';

export type CheckResult = { readonly check: string; readonly pass: boolean };

/** Runs the checks that apply to this language. A `term` or `avoid` without words for it is skipped. */
export function runChecks(
  checks: readonly Check[],
  source: string,
  target: string,
  language: Language,
): CheckResult[] {
  const text = fold(target);
  const results: CheckResult[] = [];
  for (const check of checks) {
    if (check.kind === 'keep') {
      results.push({
        check: `keep ${check.text}`,
        pass: containsToken(target.normalize('NFC'), check.text, 'edges'),
      });
    } else if (check.kind === 'digits') {
      const missing = missingNumbers(source, target);
      results.push({
        check: missing.length ? `digits (lost ${missing.join(', ')})` : 'digits',
        pass: !missing.length,
      });
    } else {
      const words = check.words[language];
      if (!words) continue;
      const found = words.some((word) =>
        check.kind === 'term' && check.whole
          ? containsToken(text, fold(word), 'whole')
          : text.includes(fold(word)),
      );
      results.push({
        check: `${check.kind} ${check.name}`,
        pass: check.kind === 'term' ? found : !found,
      });
    }
  }
  return results;
}

const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase('und');

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
// These scripts put no space between words, or, in Korean, put a particle right after a word, so a
// letter of theirs next to the text does not join it: `F2를` keeps `F2`.
const NO_SPACES = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}\p{scx=Thai}]/u;
const joins = (char: string | undefined) =>
  char !== undefined && LETTER_OR_DIGIT.test(char) && !NO_SPACES.test(char);

/**
 * True when `part` is in `text` and not part of a longer word. `edges`: only an end of `part` that is
 * a letter or digit must not touch another, so "npm install" is not in "npm installieren" and
 * "finance@acme.example" is not in "confinance@acme.example". `whole`: both ends always.
 */
function containsToken(text: string, part: string, mode: 'edges' | 'whole'): boolean {
  const first = [...part][0];
  const last = [...part].at(-1);
  for (let at = text.indexOf(part); at !== -1; at = text.indexOf(part, at + 1)) {
    const before = [...text.slice(0, at)].at(-1);
    const after = [...text.slice(at + part.length)][0];
    const startOk = !joins(before) || (mode === 'edges' && !LETTER_OR_DIGIT.test(first ?? ''));
    const endOk = !joins(after) || (mode === 'edges' && !LETTER_OR_DIGIT.test(last ?? ''));
    if (startOk && endOk) return true;
  }
  return false;
}

/**
 * The numbers of the source that the translation lost. Any script's digits count, so "٣٠" is 30.
 * Only text counts: `=0` in a plural is message syntax.
 */
export function missingNumbers(source: string, target: string): string[] {
  const left = numbers(plain(target));
  const missing: string[] = [];
  for (const number of numbers(plain(source))) {
    const at = left.indexOf(number);
    if (at === -1) missing.push(number);
    else left.splice(at, 1);
  }
  return missing;
}

/**
 * The numbers of the text, written the same way for every language. A space between digits, or a
 * dot, comma or apostrophe before three digits, groups a number, so "1000", "1 000" and "1.000" and
 * an IBAN in groups of four are one number. Another dot or comma is a decimal mark, so "1.5" and
 * "1,5" are 1.5, which is not 15.
 */
function numbers(text: string): string[] {
  const ascii = cjkNumerals(text).replace(/\p{Nd}/gu, (d) => String(digitValue(d)));
  // \s covers the no-break and thin spaces; ٫ and ٬ are the Arabic decimal and thousands signs.
  const grouped = ascii.replace(/(\d)(?:[.,'’٬](?=\d{3}(?!\d))|\s(?=\d))/gu, '$1');
  return (grouped.match(/\d+(?:[.,٫]\d+)?/g) ?? []).map((n) => n.replace(/[,٫]/, '.'));
}

/**
 * Chinese and Japanese numerals as digits, so "十分钟" keeps the 10 of "10 minutes" and "二〇二五年"
 * is 2025. Only a numeral before a counter or after 第 is a number: the 一 of "一般" (general) is not 1.
 */
function cjkNumerals(text: string): string {
  return text.replace(/[〇一二三四五六七八九十]+/g, (all: string, offset: number) => {
    if (text[offset - 1] !== '第' && !COUNTER.test(text[offset + all.length] ?? '')) return all;
    const tens = /^([一二三四五六七八九])?十([一二三四五六七八九])?$/.exec(all);
    if (tens) {
      const [, high, low] = tens;
      return String(
        (high ? CJK_DIGITS.indexOf(high) : 1) * 10 + (low ? CJK_DIGITS.indexOf(low) : 0),
      );
    }
    // Digit by digit, as in a year. A form such as 百 or 二十五 above 99 is left as it is.
    if (all.includes('十')) return all;
    return [...all].map((digit) => CJK_DIGITS.indexOf(digit)).join('');
  });
}

const CJK_DIGITS = '〇一二三四五六七八九';
const COUNTER = /^[分日天月年条條个個件时時秒号號回次人倍岁歳项項周週章节節页頁%％]/u;

function digitValue(digit: string): number {
  const code = digit.codePointAt(0) ?? 0;
  // Unicode keeps each script's digits 0 to 9 in a row, so the value is the distance from the first.
  for (let zero = code; zero > code - 10; zero--) {
    if (!/\p{Nd}/u.test(String.fromCodePoint(zero - 1))) return code - zero;
  }
  return 0;
}

/** The words of a message, without variables or tags, for chrF and for counting characters. */
export function plain(message: string): string {
  try {
    const out: string[] = [];
    const walk = (nodes: readonly MessageNode[]) => {
      for (const node of nodes) {
        if (node.type === 'text') out.push(node.value);
        else if (node.type === 'tag') walk(node.children);
        else if (node.type === 'choice') walk(node.cases.other ?? []);
      }
    };
    walk(parseMessage(message));
    return out.join('');
  } catch {
    return message;
  }
}
