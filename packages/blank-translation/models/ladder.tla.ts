// Checks nextStep from src/next-step.ts, the real function, with tla-ts: `npx tla models/ladder.tla.ts`.
// The loop around it, translateBatch in src/translate.ts, is modeled here. Two texts go to a list of two
// models. On every call, each text can get a good answer, an answer the checks reject, an answer without a
// glossary word, or no answer, and the whole call can throw. The checker tries every combination and proves
// that each text ends exactly once, and that a text with any answer that only missed a glossary word is saved,
// unless a later run can still translate it.

import { type Checked, MAX_ROUNDS, nextStep, type Reply } from '../src/next-step.ts';

type Text = 'a' | 'b';
type Answer = 'good' | 'rejected' | 'missing-term' | 'none';

const replies: Record<Answer, Reply> = {
  good: { target: 'good', issues: [] },
  rejected: {
    target: 'rejected',
    issues: [{ severity: 'reject', code: 'variable-lost', detail: 'name' }],
  },
  'missing-term': {
    target: 'missing-term',
    issues: [{ severity: 'review', code: 'term-missing', detail: 'word' }],
  },
  none: 'none',
};

/** Who takes what the last model leaves. Without a value, so the checker tries both. */
let afterLast: 'later-run' | 'nobody';
/** 0 is the first model, 1 the second one, 2 means every model is done. */
let model = 0;
let round = 1;
/** "open": in the current call. "passed": for the next model. The others: ended. */
type Where = 'open' | 'passed' | 'accepted' | 'review' | 'failed';
const where: { a: Where; b: Where } = { a: 'open', b: 'open' };
/** The last answer that was not good enough. */
const rejected: { a: Checked | null; b: Checked | null } = { a: null, b: null };
/** The last answer that only missed a glossary word, as nextStep gave it back. */
const kept: { a: Checked | null; b: Checked | null } = { a: null, b: null };
/** How often each text ended: it must be exactly once when every model is done. */
const ended = { a: 0, b: 0 };
/** The text had an answer that only missed a glossary word. */
const usable = { a: false, b: false };
/** Set when such a text fails with nobody left to ask. */
let usableFailed = false;
/** Set when an answer that the checks reject is saved. */
let savedRejected = false;

/** One text's reply, as translateBatch handles it. */
const handle = (text: Text, reply: Reply) => {
  if (where[text] !== 'open') return;
  const after = model === 0 ? 'model' : afterLast;
  if (reply === replies['missing-term']) usable[text] = true;
  const step = nextStep(reply, {
    round,
    after,
    rejected: rejected[text] ?? undefined,
    usable: kept[text] ?? undefined,
  });
  if (step.go !== 'end') {
    rejected[text] = step.rejected ?? null;
    kept[text] = step.usable ?? null;
    if (step.go === 'pass') where[text] = 'passed';
    return;
  }
  const { ending } = step;
  where[text] = ending.status;
  ended[text] += 1;
  if (ending.status !== 'failed') {
    if (ending.target === 'rejected') savedRejected = true;
    return;
  }
  if (after === 'nobody' && usable[text]) usableFailed = true;
};

/** After a call: the next round, or the next model with what this one passed on, or done. */
const next = () => {
  if (where.a === 'open' || where.b === 'open') {
    round += 1;
    return;
  }
  if (model === 0 && (where.a === 'passed' || where.b === 'passed')) {
    model = 1;
    round = 1;
    if (where.a === 'passed') where.a = 'open';
    if (where.b === 'passed') where.b = 'open';
    return;
  }
  model = 2;
};

/** The model answers the call. */
export const answer = (forA: Answer, forB: Answer) => {
  if (model === 2) return;
  handle('a', replies[forA]);
  handle('b', replies[forB]);
  next();
};

/** The call throws. */
export const fail = () => {
  if (model === 2) return;
  handle('a', { error: 'timeout' });
  handle('b', { error: 'timeout' });
  next();
};

/** No text ends twice. */
export const endsAtMostOnce = () => ended.a <= 1 && ended.b <= 1;

/** When every model is done, every text has ended: none is lost between the models. */
export const noTextIsLost = () => model !== 2 || (ended.a === 1 && ended.b === 1);

/** A text with an answer that only missed a glossary word never fails, whatever came after that answer. */
export const usableIsKept = () => !usableFailed;

/** An answer that the checks reject is never saved. */
export const rejectedIsNeverSaved = () => !savedRejected;

/** No model is asked more often than the last round allows. */
export const roundsAreBounded = () => round >= 1 && round <= MAX_ROUNDS;
