import { Deferred, type Duration, Effect, Runtime, Schedule, Schema, Semaphore } from 'effect';
import type { Model, ModelRequest } from '../translate.ts';

/** The model cannot work at all, such as a missing or rejected API key. Stops the whole run once. */
export class ModelFatal extends Schema.TaggedError<ModelFatal>()('ModelFatal', {
  message: Schema.String,
}) {
  // A setup problem, like a wrong config file.
  override readonly [Runtime.errorExitCode] = 2;
}

/** A rate limit, a server error or a timeout. Worth another try after a pause. */
export class ModelRetryable extends Schema.TaggedError<ModelRetryable>()('ModelRetryable', {
  message: Schema.String,
}) {}

/** Anything else. Fails this batch and leaves the other batches alone. */
export class ModelFailed extends Schema.TaggedError<ModelFailed>()('ModelFailed', {
  message: Schema.String,
}) {}

type ErrorFields = {
  readonly name?: unknown;
  readonly message?: unknown;
  readonly statusCode?: unknown;
  /** The same in the SDKs of Anthropic and OpenAI. */
  readonly status?: unknown;
  readonly isRetryable?: unknown;
  readonly type?: unknown;
  readonly lastError?: unknown;
  readonly cause?: unknown;
};

/** The error that says what happened. Some errors keep the real one in `cause`. */
function unwrap(error: unknown): ErrorFields {
  let current = (error ?? {}) as ErrorFields;
  for (let depth = 0; depth < 4; depth++) {
    const inner = current.cause as ErrorFields | undefined;
    const known = current.statusCode ?? current.status;
    if (!inner || typeof inner !== 'object' || known !== undefined) break;
    current = inner;
  }
  return current;
}

/** Errors that no retry can fix: every other call would fail the same way. */
const FATAL_NAMES = new Set([
  // Thrown on purpose, such as a missing package for local translation.
  'BlankTranslationError',
  'GatewayAuthenticationError',
  'GatewayForbiddenError',
  'GatewayAccessPolicyDeniedError',
  'GatewayModelNotFoundError',
  'AI_LoadAPIKeyError',
  'AI_NoSuchModelError',
]);
const RETRYABLE_NAMES = new Set([
  'GatewayRateLimitError',
  'GatewayInternalServerError',
  'GatewayFailedDependencyError',
  'GatewayResponseError',
]);

// biome-ignore lint/suspicious/noControlCharactersInRegex: removing terminal colors is the purpose
const COLOR = /\u001b\[[0-9;]*m/g;

/**
 * Sorts a thrown model error by what to do next. Reads what AI SDK errors carry, without importing `ai`,
 * which is optional: the error `name`, which is all that is left of a gateway error once `generateText`
 * rethrows it, and `statusCode`, `isRetryable` and the gateway's `type` when they are there.
 */
export function classify(error: unknown): ModelFatal | ModelRetryable | ModelFailed {
  const outer = (error ?? {}) as ErrorFields;
  // The AI SDK already retried this call, `maxRetries` times. Another round would stack the retries.
  if (outer.name === 'AI_RetryError') {
    const last = classify(outer.lastError ?? new Error(String(outer.message)));
    return last._tag === 'ModelFatal' ? last : new ModelFailed({ message: last.message });
  }
  const e = unwrap(error);
  const text = typeof e.message === 'string' ? e.message : String(error);
  // The gateway colors its message for a terminal. A log file or CI shows the codes as text.
  const message = text.replace(COLOR, '').trim();
  const name = typeof e.name === 'string' ? e.name : '';
  const code = e.statusCode ?? e.status;
  const status = typeof code === 'number' ? code : undefined;
  if (
    FATAL_NAMES.has(name) ||
    status === 401 ||
    status === 403 ||
    status === 404 ||
    e.type === 'authentication_error'
  ) {
    return new ModelFatal({ message });
  }
  if (
    RETRYABLE_NAMES.has(name) ||
    e.isRetryable === true ||
    e.type === 'rate_limit_exceeded' ||
    status === 408 ||
    status === 429 ||
    (status !== undefined && status >= 500)
  ) {
    return new ModelRetryable({ message });
  }
  return new ModelFailed({ message });
}

export type ModelClientOptions = {
  /** Model calls at the same time, over every language together. */
  readonly permits: number;
  /** How long one call may take before it is stopped and tried again. Null: no limit. */
  readonly timeout: Duration.Input | null;
  /** Extra tries after a rate limit, a server error or a timeout. */
  readonly retries: number;
};

// A model on this computer: one batch at a time, since parallel calls only share the same CPU. No time
// limit: the first call downloads the model, which can take longer than any limit we could pick, and a
// stopped call would hand its texts to the hosted model. Ctrl+C still stops it through the signal.
// A retry would give the same answer.
const LOCAL: ModelClientOptions = { permits: 1, timeout: null, retries: 0 };

/**
 * Wraps the user's plain async `Model`, or each model of a list. Returns the same plain shape, so the
 * translation loop in translate.ts stays plain code that also runs in Workers, and `fatal`, which
 * completes on the first error that no retry can fix.
 *
 * A fatal error stops its model and the ones after it. The models before it go on, so a local model still
 * does its part when the hosted one has no key.
 */
export const makeModelClient = Effect.fn('makeModelClient')(function* (
  model: Model | readonly Model[],
  options: ModelClientOptions,
) {
  const models: readonly Model[] = Array.isArray(model) ? model : [model];
  const fatal = yield* Deferred.make<never, ModelFatal>();
  // One per model. Completing it interrupts the calls of that model that are still running.
  const stops = yield* Effect.forEach(models, () => Deferred.make<never, ModelFatal>());

  const lane = Effect.fnUntraced(function* (one: Model, index: number) {
    const stopped = stops[index] ?? fatal;
    const settings = one.local ? LOCAL : options;
    const permits = yield* Semaphore.make(settings.permits);
    const limit = settings.timeout;
    const call = (request: ModelRequest) => {
      const attempt = Effect.tryPromise({
        try: (signal) => one({ ...request, signal }),
        catch: classify,
      });
      const limited =
        limit === null
          ? attempt
          : attempt.pipe(
              Effect.timeout(limit),
              Effect.catchTag('TimeoutError', () =>
                Effect.fail(new ModelRetryable({ message: 'the model did not answer in time' })),
              ),
            );
      return limited.pipe(
        Effect.retry({
          while: (error) => error._tag === 'ModelRetryable',
          schedule: Schedule.jittered(Schedule.exponential('1 second')),
          times: settings.retries,
        }),
        Effect.catchTag('ModelRetryable', (error) =>
          Effect.fail(new ModelFailed({ message: error.message })),
        ),
      );
    };
    return (request: ModelRequest) =>
      Effect.gen(function* () {
        // After a fatal error, a waiting batch does not call the model at all.
        if (yield* Deferred.isDone(stopped)) return yield* Deferred.await(stopped);
        return yield* Effect.raceFirst(call(request), Deferred.await(stopped));
      }).pipe(
        Semaphore.withPermit(permits),
        Effect.tapError((error) =>
          error._tag === 'ModelFatal'
            ? Effect.forEach([...stops.slice(index), fatal], (one) => Deferred.fail(one, error), {
                discard: true,
              })
            : Effect.void,
        ),
      );
  });
  const lanes = yield* Effect.forEach(models, lane);

  /** The first model's calls, as an Effect. */
  const translate = (request: ModelRequest) => (lanes[0] ?? (() => Effect.succeed({})))(request);

  /** The plain models for translate.ts. `signal` ends every call when the command is interrupted. */
  const asModel = (signal: AbortSignal): Model | Model[] => {
    const plain = lanes.map(
      // The copy keeps what the user's model says about itself: translate.ts reads `usesContext`.
      (run, index): Model =>
        Object.assign(async (request: ModelRequest) => {
          // runPromise starts a call before it looks at the signal. After Ctrl+C, each batch that is left
          // would still reach a model that costs money.
          signal.throwIfAborted();
          return Effect.runPromise(run(request), { signal });
        }, models[index]),
    );
    return plain.length === 1 && plain[0] ? plain[0] : plain;
  };

  /** True while the first model can work, also after a later one had a fatal error. */
  const goesOn = Effect.map(Deferred.isDone(stops[0] ?? fatal), (stopped) => !stopped);

  return { asModel, fatal, goesOn, translate };
});
