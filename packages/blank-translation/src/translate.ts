import { checkTranslation, type Issue } from './check/check.ts';
import { type Terms, termsIn } from './check/terms.ts';
import type { Answers, ModelMessage, ReadyModel, SourceMessage } from './model.ts';
import { type Checked, type Ending, nextStep, type Reply } from './next-step.ts';
import { isShortLabel } from './split.ts';

export type TranslateResult =
  | {
      readonly id: string;
      readonly status: 'accepted' | 'review';
      readonly target: string;
      readonly issues: readonly Issue[];
      readonly attempts: number;
    }
  | {
      readonly id: string;
      readonly status: 'failed';
      readonly reason: string;
      readonly issues: readonly Issue[];
      readonly attempts: number;
    };

export type TranslateOptions = {
  /** Tried in order: a text that one leaves out or gets wrong goes to the next. */
  readonly models: readonly ReadyModel[];
  /** True when a model that this run does not call takes what these leave out, as after a build. */
  readonly laterModel?: boolean;
  readonly from: string;
  readonly to: string;
  readonly messages: readonly SourceMessage[];
  readonly instructions?: string;
  /** The glossary for `to`. A translation without a required word gets another try, then waits for review. */
  readonly terms?: Terms;
  /**
   * Called after each batch, so that finished work can be saved before the next one. For a local model it is
   * called with every text of the last quarter of a second.
   */
  readonly onBatch?: (results: readonly TranslateResult[]) => void | Promise<void>;
  /** Checks each accepted translation's meaning. One that fails waits for review with `meaning-lost`. */
  readonly meaning?: MeaningCheck;
};

/**
 * Says for each translation whether it kept its source's meaning: `undefined` when it did, otherwise
 * why not. `labseMeaning()` from `blank-translation/local` is one.
 */
export type MeaningCheck = (
  translations: readonly {
    readonly source: string;
    readonly target: string;
    readonly to: string;
  }[],
) => Promise<readonly (string | undefined)[]>;

const BATCH_SIZE = 20;
const PARALLEL = 3;
/** In milliseconds. A stop loses at most this much work of a local model. */
const SAVE_EVERY = 250;

/** Translates messages and checks every answer. A rejected answer goes back to the model with its issues. */
export async function translateMessages(options: TranslateOptions): Promise<TranslateResult[]> {
  const results: TranslateResult[] = [];
  // Find a source text that can never pass before paying for it.
  const messages = options.messages.filter(({ id, source }) => {
    try {
      checkTranslation({
        source,
        target: source,
        locale: options.from,
        sourceLocale: options.from,
      });
      return true;
    } catch (error) {
      results.push({ id, status: 'failed', reason: describeError(error), issues: [], attempts: 0 });
      return false;
    }
  });

  const batches: SourceMessage[][] = [];
  // A sentence translator on this computer works one sentence at a time, so a batch gains nothing, and a
  // stop would lose every finished text in it.
  const alone = options.models.every((m) => m.runsOn === 'computer' && m.reads === 'sentences');
  const size = alone ? 1 : BATCH_SIZE;
  for (let i = 0; i < messages.length; i += size) batches.push(messages.slice(i, i + size));

  const save = alone ? grouped(options.onBatch) : options.onBatch;
  const worker = async () => {
    for (let batch = batches.shift(); batch; batch = batches.shift()) {
      const done = await translateBatch(batch, options);
      results.push(...done);
      await save?.(done, !batches.length);
    }
  };
  await Promise.all(Array.from({ length: alone ? 1 : PARALLEL }, worker));
  const order = new Map(options.messages.map((message, index) => [message.id, index]));
  return results.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

/**
 * Collects the texts of a quarter of a second into one save, because a small model on this computer translates
 * a text faster than a large locale file is written. A timer saves them, so a finished text never waits for a
 * slow one after it. A save that fails rejects the next call.
 */
function grouped(onBatch: TranslateOptions['onBatch']) {
  let unsaved: TranslateResult[] = [];
  let saving: Promise<void> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    const batch = unsaved;
    unsaved = [];
    saving = saving.then(() => onBatch?.(batch));
    saving.catch(() => {});
  };
  return (done: readonly TranslateResult[], last: boolean): Promise<void> => {
    unsaved.push(...done);
    if (last) flush();
    else timer ??= setTimeout(flush, SAVE_EVERY);
    return saving;
  };
}

/** Gives every text to the models in order, until `nextStep` ends it. */
async function translateBatch(
  batch: readonly SourceMessage[],
  options: TranslateOptions,
): Promise<TranslateResult[]> {
  const { models, laterModel, meaning, to } = options;
  const results: TranslateResult[] = [];
  let open: readonly Open[] = batch.map((message) => ({ message, attempts: 0 }));
  for (const [index, model] of models.entries()) {
    const after = index < models.length - 1 ? 'model' : laterModel ? 'later-run' : 'nobody';
    const passed: Open[] = [];
    for (let round = 1; open.length; round++) {
      const messages = open.map(({ message }) => message);
      const replyTo = await askModel(model, messages, after !== 'nobody', options);
      const again: Open[] = [];
      for (const { message, attempts: before, usable: kept } of open) {
        const { rejected: last, ...text } = message;
        const attempts = before + 1;
        const step = nextStep(replyTo(message), { round, after, rejected: last, usable: kept });
        if (step.go === 'end') {
          results.push({ id: text.id, ...withGuess(step.ending, message, model), attempts });
          continue;
        }
        const { rejected, usable } = step;
        const next = { message: rejected ? { ...text, rejected } : text, attempts, usable };
        (step.go === 'again' ? again : passed).push(next);
      }
      open = again;
    }
    open = passed;
  }
  if (meaning) await checkMeaning(results, batch, meaning, to);
  return results;
}

/** A text that no model has finished yet. */
type Open = {
  readonly message: ModelMessage;
  readonly attempts: number;
  readonly usable?: Checked | undefined;
};

/** Asks one model for all these texts in one call, and checks each answer. A failed call is a reply too. */
async function askModel(
  model: ReadyModel,
  messages: readonly ModelMessage[],
  hasFallback: boolean,
  { from, to, instructions, terms }: TranslateOptions,
): Promise<(message: ModelMessage) => Reply> {
  let answers: Answers;
  try {
    const request = {
      from,
      to,
      messages,
      ...(instructions ? { instructions } : {}),
      ...glossary(messages, terms),
    };
    // A model function can return anything, so the type is only a promise.
    answers = (await model.ask(request, hasFallback)) ?? {};
  } catch (error) {
    // One failed batch must not lose the others.
    const reply = { error: describeError(error) };
    return () => reply;
  }
  return ({ id, source, context }) => {
    const target = Object.hasOwn(answers, id) ? answers[id] : undefined;
    if (typeof target !== 'string') return 'none';
    const { issues } = checkTranslation({
      source,
      target,
      locale: to,
      sourceLocale: from,
      ...(context ? { context } : {}),
      ...(terms ? { terms } : {}),
    });
    return { target, issues };
  };
}

/**
 * Sends each accepted translation that fails the meaning check to review. A check that throws, such
 * as a failed download, sends all of them to review with its reason: the translations are kept.
 */
async function checkMeaning(
  results: TranslateResult[],
  batch: readonly SourceMessage[],
  meaning: MeaningCheck,
  to: string,
): Promise<void> {
  const sources = new Map(batch.map(({ id, source }) => [id, source]));
  const accepted = results.flatMap((result, index) =>
    result.status === 'accepted' ? [{ result, index, source: sources.get(result.id) ?? '' }] : [],
  );
  if (!accepted.length) return;
  let verdicts: readonly (string | undefined)[];
  try {
    verdicts = await meaning(
      accepted.map(({ result, source }) => ({ source, target: result.target, to })),
    );
  } catch (error) {
    verdicts = accepted.map(() => `the meaning check failed: ${describeError(error)}`);
  }
  for (const [i, { result, index }] of accepted.entries()) {
    const detail = verdicts[i];
    if (!detail) continue;
    const issue: Issue = { severity: 'review', code: 'meaning-lost', detail };
    results[index] = { ...result, status: 'review', issues: [...result.issues, issue] };
  }
}

/**
 * Sends a short label from a model that never sees its context to review. "Search messages" became
 * "search shipments" in Polish: a correct sentence with the wrong sense.
 */
function withGuess(ending: Ending, { source, rejected }: ModelMessage, model: ReadyModel): Ending {
  const guessed = model.reads === 'sentences' && isShortLabel(source);
  // With `rejected`, this is an earlier answer that already waits for review with its own reason.
  if (ending.status === 'failed' || !guessed || rejected) return ending;
  const issue: Issue = {
    severity: 'review',
    code: 'no-context',
    detail: 'a short label translated without its context',
  };
  return { ...ending, status: 'review', issues: [...ending.issues, issue] };
}

/** The glossary words that the texts of this request contain, for the model to use. */
function glossary(
  messages: readonly ModelMessage[],
  terms: Terms | undefined,
): { terms?: Readonly<Record<string, readonly string[]>> } {
  if (!terms) return {};
  const used = Object.fromEntries(messages.flatMap(({ source }) => termsIn(source, terms)));
  return Object.keys(used).length ? { terms: used } : {};
}

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
