import type { Embed } from '../../packages/blank-translation/src/meaning.ts';
import type { ReferenceSet } from './references.ts';

// The library's LaBSE loader, so the benchmark scores meaning the way the meaning check does.
export {
  denseLayer,
  EMBEDDER,
  type Embed,
  labse,
} from '../../packages/blank-translation/src/meaning.ts';

/**
 * One reference sentence with the model's last answer. Written only to the data cache, never to the
 * results: FLORES and DGT may be used but not redistributed here.
 */
export type Sentence = {
  readonly source: string;
  readonly reference: string;
  readonly hypothesis: string;
};

/**
 * A sentence counts as lost when the model's translation scores this much below the human one. In the
 * probe behind the KPIs, against the right translation: "Guten Abend" for "Good morning" scored 0.23
 * below, a dropped second sentence 0.23, "przesyłek" (shipments) for "wiadomości" (messages) 0.12.
 * It misses "storniert" (cancelled) for "versandt" (shipped) at 0.09, and the wrong legal term
 * "kündigen" for "widerrufen" at 0.015; the checks and the glossary cover such words.
 */
export const LOST_MARGIN = 0.1;

/** How much of the meaning one reference set kept, against the human translation of each sentence. */
export type MeaningResult = {
  readonly name: ReferenceSet['name'];
  readonly sentences: number;
  /** Mean similarity of each English sentence to the model's translation. */
  readonly model: number;
  /** Mean similarity of each English sentence to the human translation. */
  readonly human: number;
  /** Sentences whose translation scored more than LOST_MARGIN below the human one. */
  readonly lost: number;
  /** Time to embed the set, after the embedder is loaded. */
  readonly seconds: number;
};

/**
 * Scores one set. An empty answer scores 0, so a sentence the model left out counts as lost. LaBSE's
 * scores differ between languages and sentences, so only the comparison with the human translation of
 * the same sentence means anything; a score on its own does not judge a text.
 */
export async function scoreMeaning(
  name: ReferenceSet['name'],
  sentences: readonly Sentence[],
  embed: Embed,
): Promise<MeaningResult> {
  const start = performance.now();
  const answered = sentences.filter((s) => s.hypothesis.trim());
  const sources = await embed(sentences.map((s) => s.source));
  const references = await embed(sentences.map((s) => s.reference));
  const hypotheses = await embed(answered.map((s) => s.hypothesis));
  const byHypothesis = new Map(answered.map((s, i) => [s, hypotheses[i]]));
  let model = 0;
  let human = 0;
  let lost = 0;
  sentences.forEach((sentence, i) => {
    const source = sources[i] ?? [];
    const hypothesis = byHypothesis.get(sentence);
    const m = hypothesis ? dot(source, hypothesis) : 0;
    const h = dot(source, references[i] ?? []);
    model += m;
    human += h;
    if (m < h - LOST_MARGIN) lost++;
  });
  const count = Math.max(1, sentences.length);
  return {
    name,
    sentences: sentences.length,
    model: model / count,
    human: human / count,
    lost,
    seconds: (performance.now() - start) / 1000,
  };
}

const dot = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);
