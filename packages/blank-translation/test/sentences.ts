import {
  type Answers,
  type Model,
  type ModelRequest,
  readModels,
  type SentenceModel,
  type SentenceTranslator,
} from '../src/model.ts';

/** A model for tests that knows only plain sentences. */
export const sentenceModel = (
  translate: SentenceTranslator,
  runsOn: SentenceModel['runsOn'] = 'service',
): SentenceModel => ({ reads: 'sentences', runsOn, translate });

/** Calls a model the way the library does. */
export const ask = (model: Model, request: ModelRequest, hasFallback = false): Promise<Answers> => {
  const [ready] = readModels(model);
  return ready ? ready.ask(request, hasFallback) : Promise.resolve({});
};
