import type { Issue } from './check/check.ts';

/** How often one model is asked for the same text. */
export const MAX_ROUNDS = 3;

/** A translation with what the checks found in it. No issues means that it is fine. */
export type Checked = { readonly target: string; readonly issues: readonly Issue[] };

/** What a model gave for one text: a checked translation, nothing, or an error for the whole call. */
export type Reply = Checked | 'none' | { readonly error: string };

export type Turn = {
  /** Counts from 1 for each model. */
  readonly round: number;
  /** Who gets the text after this model: the next one of this run, one that only a later run calls, or nobody. */
  readonly after: 'model' | 'later-run' | 'nobody';
  /** The text's answer from the turn before, when that one was not good enough. */
  readonly rejected?: Checked | undefined;
};

export type Ending =
  | ({ readonly status: 'accepted' | 'review' } & Checked)
  | { readonly status: 'failed'; readonly reason: string; readonly issues: readonly Issue[] };

/** `again` asks the same model, `pass` the next one. Both show it the rejected answer. */
export type Step =
  | { readonly go: 'again' | 'pass'; readonly rejected?: Checked | undefined }
  | { readonly go: 'end'; readonly ending: Ending };

/**
 * Decides what happens to one text after a model's reply. These are all the rules for retries and
 * fallbacks, and `models/ladder.tla.ts` checks this function for every order of replies.
 *
 * An answer without a glossary word gets another try while there is one. It is still a translation, so
 * when nobody is left to ask it waits for review instead of failing.
 */
export function nextStep(reply: Reply, { round, after, rejected }: Turn): Step {
  const lastRound = round >= MAX_ROUNDS;

  /** This model is done with the text and has no translation that can be saved. */
  const giveUp = (reason: string, issues: readonly Issue[], latest = rejected): Step => {
    if (after === 'model') return { go: 'pass', rejected: latest };
    // A later run can still do better than a held answer, and it only translates what is not saved.
    if (after === 'nobody' && rejected && !rejected.issues.some(isReject))
      return { go: 'end', ending: { status: 'review', ...rejected } };
    return { go: 'end', ending: { status: 'failed', reason, issues } };
  };

  if (reply === 'none') {
    // A model that leaves a text out once will leave it out again. The next one may not.
    if (after === 'nobody' && !lastRound) return { go: 'again', rejected };
    return rejected
      ? giveUp('every answer was rejected', rejected.issues)
      : giveUp('the model gave no answer', []);
  }
  // The caller has its own retries for a call, so the same model would fail again.
  if ('error' in reply)
    return giveUp(`the model call failed: ${reply.error}`, rejected?.issues ?? []);

  const { issues } = reply;
  const canAskAgain = !lastRound || after !== 'nobody';
  const wordMissing = issues.some((issue) => issue.code === 'term-missing');
  if (!issues.some(isReject) && !(wordMissing && canAskAgain))
    return { go: 'end', ending: { status: issues.length ? 'review' : 'accepted', ...reply } };
  if (!lastRound) return { go: 'again', rejected: reply };
  return giveUp('every answer was rejected', issues, reply);
}

const isReject = (issue: Issue) => issue.severity === 'reject';
