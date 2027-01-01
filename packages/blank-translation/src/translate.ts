import { checkTranslation, type Issue } from './check/check.ts';
import { type Terms, termsIn } from './check/terms.ts';
import { isShortLabel } from './split.ts';

export type SourceMessage = {
  readonly id: string;
  /** The text in message format, such as `Hi <x0>{name}</x0>`. */
  readonly source: string;
  /** Where the text appears or what it means. Helps with short words such as "Open". */
  readonly context?: string;
};

export type ModelMessage = SourceMessage & {
  /** Set when the model's last answer was rejected. */
  readonly rejected?: { readonly target: string; readonly issues: readonly Issue[] };
};

export type ModelRequest = {
  readonly from: string;
  readonly to: string;
  readonly messages: readonly ModelMessage[];
  /** Your own style rules, from the setup file. */
  readonly instructions?: string;
  /** Glossary words for these texts: each source word with the words allowed in the target language. */
  readonly terms?: Readonly<Record<string, readonly string[]>>;
  /** Aborted when the command stops or gives up on this call. Pass it to your HTTP client. */
  readonly signal?: AbortSignal;
  /**
   * True when a later model takes what this one leaves out. A small model can then leave out the
   * texts it would likely get wrong, such as a two-word label that needs its context.
   */
  readonly hasFallback?: boolean;
};

/** Translates a batch and returns the text for each `id`. Leave out an id that could not be translated. */
export type Model = {
  (request: ModelRequest): Promise<Readonly<Record<string, string>>>;
  /** Runs on this computer. The command sends it one batch at a time, without a time limit. */
  readonly local?: boolean;
  /** False for a model that cannot read `context`. A label of one or two words it translates waits for review. */
  readonly usesContext?: boolean;
};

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
  /** One model, or several tried in order: a text that one leaves out or gets wrong goes to the next. */
  readonly model: Model | readonly Model[];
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
const MAX_ATTEMPTS = 3;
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
  const alone = [options.model].flat().every((m) => m.local && m.usesContext === false);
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

async function translateBatch(
  batch: readonly SourceMessage[],
  options: TranslateOptions,
): Promise<TranslateResult[]> {
  const models: readonly Model[] = Array.isArray(options.model) ? options.model : [options.model];
  const results: TranslateResult[] = [];
  const attempts = new Map<string, number>();
  let open: ModelMessage[] = [...batch];
  for (const [index, model] of models.entries()) {
    if (!open.length) break;
    open = await askModel(open, model, index < models.length - 1, options, results, attempts);
  }
  // Left for the later model, which this run does not call.
  for (const { id, rejected } of open) {
    results.push({
      id,
      status: 'failed',
      reason: rejected ? 'every answer was rejected' : 'the model gave no answer',
      issues: rejected?.issues ?? [],
      attempts: attempts.get(id) ?? 1,
    });
  }
  if (options.meaning) await checkMeaning(results, batch, options.meaning, options.to);
  return results;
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
 * Asks one model until every text is saved or failed. With a model after it, a text that this one
 * leaves out, gets rejected three times, or loses to an error is returned for the next model.
 *
 * An answer without a glossary word is rejected while another try or another model is left. It is
 * still a translation, so when none is left it is saved for review instead of failing.
 */
async function askModel(
  start: readonly ModelMessage[],
  model: Model,
  hasNext: boolean,
  { from, to, instructions, terms, laterModel = false }: TranslateOptions,
  results: TranslateResult[],
  attempts: Map<string, number>,
): Promise<ModelMessage[]> {
  const hasFallback = hasNext || laterModel;
  const left: ModelMessage[] = [];
  const fail = (message: ModelMessage, reason: string, issues: readonly Issue[]) => {
    const { id, rejected } = message;
    // Only an answer held back for a missing glossary word has no rejecting issue.
    if (!laterModel && rejected?.issues.every((issue) => issue.severity === 'review')) {
      const { target, issues: held } = rejected;
      results.push({ id, status: 'review', target, issues: held, attempts: tries(id) });
    } else results.push({ id, status: 'failed', reason, issues, attempts: tries(id) });
  };
  const tries = (id: string) => attempts.get(id) ?? 1;
  let open = [...start];
  for (let round = 1; open.length > 0; round++) {
    const last = round === MAX_ATTEMPTS;
    for (const { id } of open) attempts.set(id, (attempts.get(id) ?? 0) + 1);
    let answers: Readonly<Record<string, string>>;
    try {
      const request = {
        from,
        to,
        messages: open,
        ...(instructions ? { instructions } : {}),
        ...glossary(open, terms),
        ...(hasFallback ? { hasFallback } : {}),
      };
      // A model function can return anything, so the type is only a promise.
      answers = (await model(request)) ?? {};
    } catch (error) {
      // The model helper has its own retries. One failed batch must not lose the others.
      // With no next model in this run, the error is the reason to show.
      if (hasNext) return [...left, ...open];
      const reason = `the model call failed: ${describeError(error)}`;
      for (const message of open) fail(message, reason, message.rejected?.issues ?? []);
      break;
    }
    const again: ModelMessage[] = [];
    for (const message of open) {
      const { id, source, context, rejected } = message;
      const target = Object.hasOwn(answers, id) ? answers[id] : undefined;
      if (typeof target !== 'string') {
        // A model that leaves a text out once will leave it out again. The next one may not.
        if (hasFallback) left.push(message);
        else if (last && rejected) fail(message, 'every answer was rejected', rejected.issues);
        else if (last) fail(message, 'the model gave no answer', []);
        else again.push(message);
        continue;
      }
      const { verdict, issues } = checkTranslation({
        source,
        target,
        locale: to,
        sourceLocale: from,
        ...(context ? { context } : {}),
        ...(terms ? { terms } : {}),
      });
      const retry = issues.some((issue) => issue.code === 'term-missing') && (!last || hasFallback);
      if (verdict !== 'reject' && !retry) {
        // "Search messages" became "search shipments" in Polish: a correct sentence with the wrong sense.
        const guessed = model.usesContext === false && isShortLabel(source);
        const all: Issue[] = guessed
          ? [
              ...issues,
              {
                severity: 'review',
                code: 'no-context',
                detail: 'a short label translated without its context',
              },
            ]
          : [...issues];
        const status = verdict === 'accept' && !guessed ? 'accepted' : 'review';
        results.push({ id, status, target, issues: all, attempts: tries(id) });
      } else if (!last) again.push({ ...message, rejected: { target, issues } });
      else if (hasFallback) left.push({ ...message, rejected: { target, issues } });
      else fail(message, 'every answer was rejected', issues);
    }
    open = again;
  }
  return left;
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
