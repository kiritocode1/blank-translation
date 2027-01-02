import { join } from 'node:path';
import { Effect } from 'effect';
import { checkTranslation, type Issue } from '../check/check.ts';
import type { Terms } from '../check/terms.ts';
import { termsOf } from '../config.ts';
import type { LocaleEntry } from '../locales.ts';
import { isShortLabel } from '../split.ts';
import {
  type CommandInput,
  type CommandOptions,
  localePath,
  modelContext,
  runWithLog,
  targetLocales,
} from './commands.ts';
import { decide } from './entries.ts';
import { type Held, LocaleFiles, Lock, Output, SourceScanner } from './services.ts';

export type ReviewInput = CommandInput & {
  /** Keys, unique starts of keys, or `all`. These are shown in the app from now on. */
  readonly accept?: readonly string[];
  /** Keys, unique starts of keys, or `all`. These are deleted, so the next `translate` tries again. */
  readonly reject?: readonly string[];
};
export type ReviewOptions = ReviewInput & Pick<CommandOptions, 'log'>;

type Waiting = { readonly id: string; readonly entry: LocaleEntry; readonly issues: Issue[] };
type Plan = Map<
  string,
  { accepted: Record<string, LocaleEntry>; rejected: Record<string, LocaleEntry> }
>;

/**
 * Lists the translations that wait for a person, or approves and rejects them. Changes nothing unless every
 * key matches, so a typo cannot half apply. Succeeds with false when a key is wrong or cannot be approved.
 */
export const review = Effect.fn('review')(function* (input: ReviewInput) {
  const { root, config, accept = [], reject = [], dryRun } = input;
  const out = yield* Output;
  const files = yield* LocaleFiles;
  const locales = yield* targetLocales(input);
  const changes = accept.length > 0 || reject.length > 0;

  /** Without the lock, it only lists. */
  const run = Effect.fnUntraced(function* (held: Held | null) {
    // The context the model saw, so that the checks find a context copied into a translation, as check does.
    const { messages } = yield* (yield* SourceScanner).scan(root, config.include);
    const contextOf = (id: string) => {
      const message = messages.get(id);
      return message ? modelContext(message) : undefined;
    };
    const waiting = new Map<string, Waiting[]>();
    for (const locale of locales) {
      const entries = yield* files.read(localePath(input, locale));
      waiting.set(
        locale,
        Object.entries(entries)
          .filter(([, entry]) => entry.state === 'review')
          .map(([id, entry]) => ({
            id,
            entry,
            issues: issuesOf(
              entry,
              locale,
              config.sourceLocale,
              contextOf(id),
              termsOf(config, locale).terms,
            ),
          })),
      );
    }
    if (!changes) {
      yield* out.line(listing(waiting).join('\n'));
      return true;
    }

    const { plan, problems, lines } = planReview(waiting, accept, reject);
    if (problems.length) {
      yield* out.line([...problems.map((p) => `error  ${p}`), 'Nothing was changed.'].join('\n'));
      return false;
    }
    if (lines.length) yield* out.line(lines.join('\n'));
    if (!held) {
      yield* out.line('Dry run: no file was changed.');
      return true;
    }
    for (const [locale, { accepted, rejected }] of plan) {
      // Only what was checked above. An entry that someone edited since stays as it is.
      const changed = yield* files.edit(held, locale, decide(accepted, rejected));
      const lines = changed.map(
        (id) => `  changed  ${locale} "${id}" was edited while review ran, so it was left as it is`,
      );
      const approved = Object.keys(accepted).filter((id) => !changed.includes(id)).length;
      const deleted = Object.keys(rejected).filter((id) => !changed.includes(id)).length;
      const parts = [
        ...(approved ? [`${approved} approved`] : []),
        ...(deleted ? [`${deleted} rejected, translate again to retry`] : []),
      ];
      if (parts.length) lines.push(`${locale.padEnd(7)}  ${parts.join(', ')}`);
      if (lines.length) yield* out.line(lines.join('\n'));
    }
    return true;
  });

  // Listing changes nothing, so it does not wait for a running translate.
  if (!changes || dryRun) return yield* run(null);
  return yield* Effect.scoped(
    Effect.flatMap((yield* Lock).hold(join(root, config.directory)), run),
  );
});

/** Matches every key to the texts it names, and finds every reason to refuse, before anything changes. */
export function planReview(
  waiting: ReadonlyMap<string, readonly Waiting[]>,
  accept: readonly string[],
  reject: readonly string[],
): { plan: Plan; problems: string[]; lines: string[] } {
  const plan: Plan = new Map();
  const problems: string[] = [];
  const lines: string[] = [];
  const claimed = new Map<string, 'accept' | 'reject'>();
  for (const [flag, keys] of [
    ['accept', accept],
    ['reject', reject],
  ] as const) {
    for (const key of keys) {
      // An empty shell variable would otherwise match every key.
      if (key.trim() === '') {
        problems.push(`--${flag} got an empty key. Give a key, the start of one, or "all"`);
        continue;
      }
      const found = [...waiting].flatMap(([locale, list]) =>
        list
          .filter(({ id }) => key === 'all' || id.startsWith(key))
          .map((item) => ({ locale, ...item })),
      );
      if (key !== 'all' && found.length === 0) {
        problems.push(`"${key}" is not a key of a text to review`);
        continue;
      }
      const ids = new Set(found.map(({ id }) => id));
      if (key !== 'all' && ids.size > 1) {
        problems.push(`"${key}" starts ${ids.size} keys: ${[...ids].join(', ')}`);
        continue;
      }
      for (const { locale, id, entry, issues } of found) {
        // A glossary word is a rule: a person adds it, or adds the form they used to the glossary.
        const broken = issues.filter(
          (issue) => issue.severity === 'reject' || issue.code === 'term-missing',
        );
        if (flag === 'accept' && broken.length) {
          const why = `${locale} "${id}" cannot be approved: ${broken.map((i) => `${i.code}: ${i.detail}`).join('; ')}. Fix the target in ${locale}.json or reject it.`;
          // "all" approves what it can. A key that names this text is a mistake.
          if (key === 'all') lines.push(`  skip     ${why}`);
          else problems.push(why);
          continue;
        }
        const earlier = claimed.get(`${locale} ${id}`);
        if (earlier === flag) continue;
        if (earlier) {
          problems.push(`${locale} "${id}" is both in --accept and in --reject`);
          continue;
        }
        claimed.set(`${locale} ${id}`, flag);
        const change = plan.get(locale) ?? { accepted: {}, rejected: {} };
        plan.set(locale, change);
        (flag === 'accept' ? change.accepted : change.rejected)[id] = entry;
        lines.push(
          `  ${flag === 'accept' ? 'approve' : 'reject '}  ${locale} "${id}"  ${entry.target}`,
        );
      }
    }
  }
  return { plan, problems, lines };
}

function issuesOf(
  { source, target }: LocaleEntry,
  locale: string,
  sourceLocale: string,
  context: string | undefined,
  terms: Terms | undefined,
): Issue[] {
  try {
    return [
      ...checkTranslation({
        source,
        target,
        locale,
        sourceLocale,
        ...(context ? { context } : {}),
        ...(terms ? { terms } : {}),
      }).issues,
    ];
  } catch (error) {
    return [{ severity: 'reject', code: 'malformed', detail: (error as Error).message }];
  }
}

function listing(waiting: ReadonlyMap<string, readonly Waiting[]>): string[] {
  const lines: string[] = [];
  let total = 0;
  for (const [locale, items] of waiting) {
    total += items.length;
    lines.push(
      `${locale.padEnd(7)}  ${items.length ? `${items.length} to review` : 'nothing to review'}`,
    );
    for (const { id, entry, issues } of items) {
      lines.push(`  "${id}"`, `    source  ${entry.source}`, `    target  ${entry.target}`);
      for (const issue of issues)
        lines.push(`    ${issue.severity.padEnd(6)}  ${issue.code}: ${issue.detail}`);
      if (!issues.length) lines.push(`    review  ${unsavedReason(entry.source)}`);
    }
  }
  if (total) {
    lines.push(
      'Approve with --accept <key>, or delete with --reject <key> to translate again.',
      'A key can be shortened to its first characters. "all" means every text in the list.',
    );
  }
  return lines;
}

/** For a text that the checks accept. A locale file does not say why `translate` sent it to review. */
const unsavedReason = (source: string): string =>
  isShortLabel(source)
    ? 'the reason was not saved. This is a label of one or two words: make sure that it fits its place in the app'
    : 'the reason was not saved: the meaning check, or an edit that nobody approved yet';

/** Resolves to false when a key is wrong or a text cannot be approved. */
export const reviewCommand = (options: ReviewOptions): Promise<boolean> =>
  runWithLog(review(options), options.log);
