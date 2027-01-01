import { generateText, jsonSchema, type LanguageModel, NoObjectGeneratedError, Output } from 'ai';
import type { MessageTranslator } from './model.ts';
import { ANSWER_SCHEMA, type Answer, batchPrompt, isAnswer, systemPrompt } from './prompt.ts';

const schema = jsonSchema<Answer>(ANSWER_SCHEMA, {
  // Not every provider makes its model follow the schema, and the AI SDK does not check it by itself.
  validate: (value) =>
    isAnswer(value)
      ? { success: true, value }
      : { success: false, error: new Error('expected { translations: [{ id, text }] }') },
});

/** Uses any AI SDK model: `aiSdk('anthropic/claude-haiku-5-5')`, or a model from a provider package. */
export function aiSdk(model: LanguageModel): MessageTranslator {
  return async (request) => {
    const { prompt, read } = batchPrompt(request);
    const answer = await generateText({
      model,
      output: Output.object({ schema }),
      // Stops the request when the command is interrupted or gives up on it.
      ...(request.signal ? { abortSignal: request.signal } : {}),
      instructions: systemPrompt(request.instructions),
      prompt,
    })
      .then(({ output }) => output)
      .catch((error: unknown) => {
        // No answers, so the texts are asked for again. A reply that was cut off would only be cut off again.
        if (NoObjectGeneratedError.isInstance(error) && error.finishReason === 'stop') return null;
        throw error;
      });
    return answer ? read(answer) : {};
  };
}
