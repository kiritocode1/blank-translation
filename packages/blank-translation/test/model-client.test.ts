import { describe, expect, it } from '@effect/vitest';
import { Deferred, Effect, Exit, Fiber } from 'effect';
import { TestClock } from 'effect/testing';
import { classify, makeModelClient } from '../src/cli/model-client.ts';
import type { Model, ModelRequest } from '../src/model.ts';
import { readModels } from '../src/model.ts';

const request: ModelRequest = { from: 'en', to: 'de', messages: [{ id: 'a', source: 'Hi' }] };
const named = (name: string, message = name) => Object.assign(new Error(message), { name });
const options = { permits: 2, timeout: '30 seconds', retries: 2 } as const;

describe('classify', () => {
  it.each([
    // generateText rethrows a gateway error as a plain Error. Its name is all that is left.
    ['a gateway error with only its name', named('GatewayAuthenticationError'), 'ModelFatal'],
    ['an unknown model', named('GatewayModelNotFoundError'), 'ModelFatal'],
    ['a missing key', named('AI_LoadAPIKeyError'), 'ModelFatal'],
    ['status 401', Object.assign(new Error('no'), { statusCode: 401 }), 'ModelFatal'],
    ['a rate limit', Object.assign(new Error('slow down'), { statusCode: 429 }), 'ModelRetryable'],
    // The SDKs of Anthropic and OpenAI call it `status`.
    ['status 401 of an SDK', Object.assign(new Error('no'), { status: 401 }), 'ModelFatal'],
    ['status 404, a wrong model', Object.assign(new Error('no'), { status: 404 }), 'ModelFatal'],
    ['status 529 of an SDK', Object.assign(new Error('busy'), { status: 529 }), 'ModelRetryable'],
    ['isRetryable', Object.assign(new Error('try again'), { isRetryable: true }), 'ModelRetryable'],
    ['a gateway server error', named('GatewayInternalServerError'), 'ModelRetryable'],
    ['anything else', new Error('socket hang up'), 'ModelFailed'],
    ['a thrown string', 'boom', 'ModelFailed'],
  ])('%s', (_, error, tag) => {
    expect(classify(error)._tag).toBe(tag);
  });

  it('does not retry what the AI SDK already retried, unless the last error was fatal', () => {
    const retried = (lastError: unknown) =>
      Object.assign(new Error('Failed after 3 attempts'), { name: 'AI_RetryError', lastError });
    expect(classify(retried(Object.assign(new Error('x'), { statusCode: 429 })))._tag).toBe(
      'ModelFailed',
    );
    expect(classify(retried(named('GatewayAuthenticationError')))._tag).toBe('ModelFatal');
  });

  it('removes terminal colors from the message', () => {
    const error = named(
      'GatewayAuthenticationError',
      '\u001b[1m\u001b[31mUnauthenticated\u001b[0m',
    );
    expect(classify(error).message).toBe('Unauthenticated');
  });
});

describe('the model client', () => {
  it.effect('retries a rate limit with backoff on the test clock, then answers', () =>
    Effect.gen(function* () {
      let calls = 0;
      const model: Model = async () => {
        calls++;
        if (calls <= 2) throw Object.assign(new Error('slow down'), { statusCode: 429 });
        return { a: 'Hallo' };
      };
      const client = yield* makeModelClient(readModels(model), options);
      const fiber = yield* Effect.forkChild(client.translate(request));
      // The backoff waits seconds. On the test clock, no real time passes.
      yield* TestClock.adjust('1 minute');
      expect(yield* Fiber.join(fiber)).toEqual({ a: 'Hallo' });
      expect(calls).toBe(3);
    }),
  );

  it.effect('gives up after the retries and fails only this call', () =>
    Effect.gen(function* () {
      const model: Model = async () => {
        throw Object.assign(new Error('overloaded'), { statusCode: 503 });
      };
      const client = yield* makeModelClient(readModels(model), options);
      const fiber = yield* Effect.forkChild(Effect.exit(client.translate(request)));
      yield* TestClock.adjust('1 minute');
      const exit = yield* Fiber.join(fiber);
      expect(Exit.isFailure(exit) && String(exit.cause)).toContain('overloaded');
      expect(yield* Deferred.isDone(client.fatal)).toBe(false);
    }),
  );

  it.effect('aborts a call that does not answer in time, then tries again', () =>
    Effect.gen(function* () {
      const aborted: boolean[] = [];
      const model: Model = ({ signal }) =>
        new Promise((_, reject) => {
          signal?.addEventListener('abort', () => {
            aborted.push(true);
            reject(new Error('aborted'));
          });
        });
      const client = yield* makeModelClient(readModels(model), { ...options, retries: 1 });
      const fiber = yield* Effect.forkChild(Effect.exit(client.translate(request)));
      yield* TestClock.adjust('5 minutes');
      const exit = yield* Fiber.join(fiber);
      expect(Exit.isFailure(exit) && String(exit.cause)).toContain('did not answer in time');
      // The first call and the retry were both stopped, not left running and billing.
      expect(aborted).toEqual([true, true]);
    }),
  );

  it.effect('a local model has no time limit: a first download may take hours', () =>
    Effect.gen(function* () {
      let finish: (value: Record<string, string>) => void = () => {};
      const local: Model = {
        reads: 'messages',
        runsOn: 'computer',
        translate: () =>
          new Promise<Record<string, string>>((resolve) => {
            finish = resolve;
          }),
      };
      const client = yield* makeModelClient(readModels(local), options);
      const fiber = yield* Effect.forkChild(Effect.exit(client.translate(request)));
      // Far past any limit a hosted model gets.
      yield* TestClock.adjust('6 hours');
      finish({ a: 'Hallo' });
      const exit = yield* Fiber.join(fiber);
      expect(Exit.isSuccess(exit) && exit.value).toEqual({ a: 'Hallo' });
    }),
  );

  it.live('after the command is stopped, no model is called', () =>
    Effect.gen(function* () {
      let calls = 0;
      const model: Model = async () => {
        calls++;
        return {};
      };
      const client = yield* makeModelClient(readModels(model), options);
      const [guarded] = client.models(AbortSignal.abort());
      const exit = yield* Effect.exit(
        Effect.tryPromise(() => guarded?.ask(request, false) ?? Promise.resolve({})),
      );
      expect(Exit.isFailure(exit)).toBe(true);
      expect(calls).toBe(0);
    }),
  );

  // Live: the fake model waits with a real timer.
  it.live('never runs more calls at once than its permits, over every language', () =>
    Effect.gen(function* () {
      let running = 0;
      let peak = 0;
      const model: Model = async (r) => {
        running++;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
        return { a: r.to };
      };
      const client = yield* makeModelClient(readModels(model), options);
      const languages = ['de', 'pl', 'ja', 'fr', 'it', 'es'];
      yield* Effect.forEach(languages, (to) => client.translate({ ...request, to }), {
        concurrency: 'unbounded',
      });
      expect(peak).toBe(2);
    }),
  );

  it.effect('a fatal error stops the run once: waiting calls never reach the model', () =>
    Effect.gen(function* () {
      let calls = 0;
      const model: Model = async () => {
        calls++;
        throw named('GatewayAuthenticationError', 'Unauthenticated');
      };
      const client = yield* makeModelClient(readModels(model), { ...options, permits: 1 });
      const exits = yield* Effect.forEach(
        ['de', 'pl', 'ja'],
        (to) => Effect.exit(client.translate({ ...request, to })),
        { concurrency: 'unbounded' },
      );
      expect(calls).toBe(1);
      expect(exits.every(Exit.isFailure)).toBe(true);
      const fatal = yield* Effect.flip(Deferred.await(client.fatal));
      expect(fatal.message).toBe('Unauthenticated');
    }),
  );
});
