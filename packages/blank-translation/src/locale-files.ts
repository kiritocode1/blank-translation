import { sep } from 'node:path';
import { BlankTranslationError } from './errors.ts';
import { type LocaleEntry, readLocaleFile } from './locales.ts';

export function parseLocaleFile(content: string, path: string): Record<string, LocaleEntry> {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch (error) {
    throw new BlankTranslationError(
      'invalid-message',
      `${path} is not valid JSON: ${(error as Error).message}`,
    );
  }
  return readLocaleFile(value, path);
}

/** Only what the page needs: no source texts and nothing that still waits for review. */
export function compactLocaleFile(content: string, path: string): string {
  const messages: Record<string, string> = {};
  for (const [key, entry] of Object.entries(parseLocaleFile(content, path))) {
    if (entry.state === 'accepted') messages[key] = entry.target;
  }
  return JSON.stringify(messages);
}

export const normalizePath = (path: string): string =>
  sep === '\\' ? path.replaceAll('\\', '/') : path;
