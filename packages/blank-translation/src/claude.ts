import { BlankTranslationError } from './errors.ts';
import { ANSWER_SCHEMA, batchPrompt, parseAnswer, systemPrompt } from './prompt.ts';
import type { Model } from './translate.ts';

/**
 * A short name, which means the newest model of that size, or the full name of any Claude model. Haiku is the
 * default: it is the fastest and the cheapest, and every answer is checked.
 */
export type ClaudeModel = 'haiku' | 'sonnet' | 'opus' | (string & {});

/** How much Claude thinks before it answers. More is slower and costs more. */
export type ClaudeEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

const NEWEST = new Map([
  ['haiku', 'claude-haiku-5-5'],
  ['sonnet', 'claude-sonnet-5-6'],
  ['opus', 'claude-opus-5-6'],
]);

export type ClaudeApiOptions = {
  /** Default: what the model uses by itself. Older models, such as Claude Haiku 4.5, do not accept it. */
  readonly effort?: ClaudeEffort;
};

/** Room for the longest batch and the model's thinking. Only what is used costs money. */
const MAX_TOKENS = 32_000;

/**
 * Uses the Claude API with your key: `claudeApi()`, or `claudeApi('sonnet')`. Needs `@anthropic-ai/sdk`, and
 * ANTHROPIC_API_KEY in `.env.local`.
 */
export function claudeApi(model: ClaudeModel = 'haiku', { effort }: ClaudeApiOptions = {}): Model {
  let client: ReturnType<typeof connect> | undefined;
  return async (request) => {
    client ??= connect();
    const { messages } = await client;
    const { prompt, read } = batchPrompt(request);
    const reply = await messages
      .stream(
        {
          model: NEWEST.get(model) ?? model,
          max_tokens: MAX_TOKENS,
          // The same for every batch, so after the first one Claude reads it from its cache.
          system: [
            {
              type: 'text',
              text: systemPrompt(request.instructions),
              cache_control: { type: 'ephemeral' },
            },
          ],
          messages: [{ role: 'user', content: prompt }],
          output_config: {
            format: { type: 'json_schema', schema: ANSWER_SCHEMA },
            ...(effort ? { effort } : {}),
          },
        },
        request.signal ? { signal: request.signal } : {},
      )
      .finalMessage()
      .catch((error: unknown) => {
        // The SDK found no key and no sign-in, so it sent nothing.
        if (error instanceof Error && error.name === 'CredentialsError') {
          throw new BlankTranslationError(
            'model-unavailable',
            'claudeApi() found no key. Put ANTHROPIC_API_KEY in .env.local.',
          );
        }
        throw error;
      });
    // Asking again would end the same way. The next model of the list can still try.
    if (reply.stop_reason === 'refusal') throw new Error('Claude declined to translate this batch');
    if (reply.stop_reason === 'max_tokens') throw new Error('the answer of Claude was cut off');
    const text = reply.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
    const answer = parseAnswer(text);
    return answer ? read(answer) : {};
  };
}

async function connect() {
  const sdk = await import('@anthropic-ai/sdk').catch(() => {
    throw new BlankTranslationError(
      'missing-dependency',
      'claudeApi() needs @anthropic-ai/sdk. Install it: npm install -D @anthropic-ai/sdk',
    );
  });
  // The command tries a failed call again by itself. Retries here would multiply with those.
  return new sdk.default({ maxRetries: 0 });
}
