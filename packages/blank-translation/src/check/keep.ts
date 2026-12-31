import type { Report } from './check.ts';

/** Text the user typed, in straight or curly double quotes. */
const QUOTED = /["“]([^"“”]+)["”]/g;
/** A run of letters and digits, joined by the marks code uses inside a name. */
const TOKEN = /[\p{L}\p{N}][\p{L}\p{N}._@/+-]*[\p{L}\p{N}_]|[\p{L}\p{N}]/gu;

/** True when no translator could write the token in another language. */
function looksLikeCode(token: string): boolean {
  if (!/\p{L}/u.test(token)) return false;
  return /[._@/+]/.test(token) || /\p{Ll}\p{Lu}/u.test(token) || /\p{N}/u.test(token);
}

/** Words of the source a translation must show unchanged. */
function keptWords(source: string): Set<string> {
  const found = new Set<string>();
  for (const [, quoted] of source.matchAll(QUOTED)) if (quoted) found.add(quoted.trim());
  for (const [token] of source.matchAll(TOKEN)) if (looksLikeCode(token)) found.add(token);
  return found;
}

/**
 * Words of the source that a translation must show unchanged, such as a product name, a command or
 * a file name. The rule guesses, so a translation that changed one goes to a person, never to a retry.
 */
export function checkKept(source: string, target: string, report: Report): void {
  const text = target.normalize('NFC');
  for (const word of keptWords(source.normalize('NFC'))) {
    if (!text.includes(word)) report('review', 'name-lost', word);
  }
}
