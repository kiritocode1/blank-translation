// Checks add, set and decide from src/cli/entries.ts, the real functions, with tla-ts: `npx tla models/review.tla.ts`.
// One text of one locale file. `translate` adds drafts, `review` approves or rejects what it read a while ago, and
// a person edits the file or saves in the editor at any moment. The lock keeps the commands apart, but not the
// person. The checker tries every order and proves that the app never shows a text that nobody approved as it is,
// and that nothing a person wrote is replaced or deleted by a command.

import { add, decide, type Entries, set } from '../src/cli/entries.ts';

type Target = 'draft' | 'better' | 'mine';
type State = 'accepted' | 'review';
const KEY = 'a';
const entry = (target: Target, state: State) => ({ source: 'Save', target, state });

/** The file, and what each command remembers from it. */
let file: Entries = {};
/** What `review` read and shows, until it decides. Null: no review is running. */
let shown: Entries | null = null;
/** The target that a person agreed to, by approving it or by writing it. */
let agreed: Target | null = null;
/** True while the newest version of the entry is a person's. */
let mine = false;
/** Set when a command replaced or deleted a person's version. */
let lostMine = false;
/** Set when an approval or a rejection changed a text that the person did not see. */
let wrongAnswer = false;

const now = () => file[KEY];

/** `translate` saves an answer. The checks accept a good one, and a doubtful one waits. */
export const translated = (target: 'draft' | 'better', state: State) => {
  const before = now();
  [, file] = add({ [KEY]: entry(target, state) })(file);
  // An answer that passed the checks is shown without a person.
  if (!before && state === 'accepted') agreed = target;
  if (before && now() !== before) lostMine ||= mine;
};

/** `review` reads the file and checks what waits. */
export const startReview = () => {
  if (shown === null && now()?.state === 'review') shown = file;
};

/** The person answers what `review` showed. The file can hold something else by now. */
const answer = (approved: boolean) => {
  const seen = shown?.[KEY];
  if (!seen) return;
  const before = now();
  const plan = { [KEY]: seen };
  [, file] = approved ? decide(plan, {})(file) : decide({}, plan)(file);
  shown = null;
  const isWhatTheySaw = before?.target === seen.target && before?.state === seen.state;
  const changed = now()?.target !== before?.target || now()?.state !== before?.state;
  // Their answer was about another text than the one that it changed.
  if (changed && !isWhatTheySaw) wrongAnswer = true;
  if (changed && !isWhatTheySaw && mine) lostMine = true;
  if (!changed) return;
  agreed = approved ? (seen.target as Target) : null;
  if (!approved) mine = false;
};
export const approve = () => answer(true);
export const reject = () => answer(false);

/** The person writes their own text, in the file or in the editor. */
export const write = (state: State) => {
  [, file] = set({ [KEY]: entry('mine', state) })(file);
  mine = true;
  agreed = state === 'accepted' ? 'mine' : null;
};

/** The app shows only accepted entries, and each one as somebody agreed to it. */
export const onlyAgreedIsShown = () => now()?.state !== 'accepted' || now()?.target === agreed;

/** No command replaces or deletes what a person wrote, unless the person rejects it. */
export const mineStays = () => !lostMine;

/** An answer in `review` changes only the text that the person saw. */
export const answersFitTheText = () => !wrongAnswer;
