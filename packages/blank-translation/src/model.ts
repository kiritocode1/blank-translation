import type { Issue } from './check/check.ts';
import { isShortLabel, type Split, splitMessage } from './split.ts';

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
};

/** The text for each `id`. */
export type Answers = Readonly<Record<string, string>>;

/** Translates a batch of messages. Leave out an id that could not be translated. */
export type MessageTranslator = (request: ModelRequest) => Promise<Answers>;

/** Translates plain sentences and returns one translation for each, in the same order. */
export type SentenceTranslator = (
  sentences: readonly string[],
  request: { readonly from: string; readonly to: string; readonly signal?: AbortSignal },
) => Promise<readonly string[]>;

/**
 * - `service`: answers over the network, such as a hosted model. It gets a time limit, retries and parallel
 *   calls, and a build never calls it.
 * - `computer`: runs on this computer. It gets one call at a time without a time limit, and a build uses it.
 */
type RunsOn = 'service' | 'computer';

/** Follows instructions: it reads the message format, the context and the glossary. */
export type MessageModel = {
  readonly reads: 'messages';
  readonly runsOn: RunsOn;
  readonly translate: MessageTranslator;
};

/**
 * Knows only plain sentences, such as NLLB or a translation API. Each message is split into sentences, one for
 * each plural form and select case, and put back together, so it never sees `{count, plural, ...}`.
 *
 * It does not get what it would do wrong: an element inside the text, an answer that was rejected before and,
 * when a later model can take it, a label of one or two words, whose meaning depends on its context. Without a
 * later model, such a label waits for review.
 */
export type SentenceModel = {
  readonly reads: 'sentences';
  readonly runsOn: RunsOn;
  readonly translate: SentenceTranslator;
};

/** What translates your texts. A plain function is a `MessageModel` that runs on a service. */
export type Model = MessageTranslator | MessageModel | SentenceModel;

/** Every kind of model in the one shape that the rest of the code works with. */
export type ReadyModel = Pick<MessageModel | SentenceModel, 'reads' | 'runsOn'> & {
  /** `hasFallback`: a later model takes what this one leaves out. */
  readonly ask: (request: ModelRequest, hasFallback: boolean) => Promise<Answers>;
};

/** One model or a list, as the setup file has it. */
export const readModels = (model: Model | readonly Model[]): readonly ReadyModel[] =>
  [model].flat().map((one: Model): ReadyModel => {
    if (typeof one === 'function')
      return {
        reads: 'messages',
        runsOn: 'service',
        ask: async (request) => answersOf(await one(request)),
      };
    const { reads, runsOn } = one;
    return one.reads === 'messages'
      ? { reads, runsOn, ask: async (request) => answersOf(await one.translate(request)) }
      : { reads, runsOn, ask: (...asked) => askSentences(one.translate, ...asked) };
  });

/** A model function is your own code, so its type is only a promise. Nothing at all is no answer. */
function answersOf(value: unknown): Answers {
  if (value === undefined || value === null) return {};
  if (typeof value === 'object' && !Array.isArray(value)) return value as Answers;
  const got = Array.isArray(value) ? 'a list' : `a ${typeof value}`;
  throw new Error(`the model returned ${got}, not an object with the text for each id`);
}

/** Says why a value from the setup file is not a model, or nothing when it is one. */
export function modelProblem(value: unknown): string | undefined {
  if (typeof value === 'function') {
    // Before 0.7 a function carried these fields. Ignored, a model on this computer would count as a service.
    return 'local' in value || 'usesContext' in value
      ? "a model function no longer has the fields local and usesContext. Write { reads: 'sentences', runsOn: 'computer', translate }, with reads: 'messages' for a model that reads the message format"
      : undefined;
  }
  const { reads, runsOn, translate } = (value ?? {}) as Partial<Record<string, unknown>>;
  if (typeof translate !== 'function')
    return 'model must be a function, a model such as localModel(), or a list of them';
  if (reads !== 'messages' && reads !== 'sentences')
    return "a model with \"translate\" needs reads: 'messages' or reads: 'sentences'";
  if (runsOn !== 'service' && runsOn !== 'computer')
    return "a model with \"translate\" needs runsOn: 'service' or runsOn: 'computer'";
  return undefined;
}

const isTexts = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((one) => typeof one === 'string');

async function askSentences(
  translate: SentenceTranslator,
  { from, to, messages, signal }: ModelRequest,
  hasFallback: boolean,
): Promise<Answers> {
  const plans: { id: string; split: Split & { kind: 'sentences' } }[] = [];
  for (const message of messages) {
    // The same sentences would give the same answer again.
    if (message.rejected) continue;
    if (hasFallback && isShortLabel(message.source)) continue;
    let split: Split;
    try {
      split = splitMessage(message.source, { from, to });
    } catch {
      continue;
    }
    if (split.kind === 'sentences') plans.push({ id: message.id, split });
  }
  const unique = [...new Set(plans.flatMap(({ split }) => split.sentences))];
  if (!unique.length) return {};
  const translated: unknown = await translate(unique, { from, to, ...(signal ? { signal } : {}) });
  if (!isTexts(translated))
    throw new Error('the translator must return a list with one text for each sentence');
  if (translated.length !== unique.length) {
    throw new Error(`the translator gave ${translated.length} sentences for ${unique.length}`);
  }
  const byText = new Map(unique.map((text, index) => [text, translated[index] ?? '']));
  const answers: Record<string, string> = {};
  for (const { id, split } of plans) {
    answers[id] = split.join(split.sentences.map((text) => byText.get(text) ?? ''));
  }
  return answers;
}
