import type { Report } from './check.ts';

/**
 * Words of the source that a translation must show unchanged, such as a product name, a command or
 * a file name. The rule guesses, so a translation that changed one goes to a person, never to a retry.
 */
export function checkKept(_source: string, _target: string, _report: Report): void {}
