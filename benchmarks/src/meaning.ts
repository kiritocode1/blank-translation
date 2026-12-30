import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ReferenceSet } from './references.ts';

/**
 * One reference sentence with the model's last answer. Written only to the data cache, never to the
 * results: FLORES and DGT may be used but not redistributed here.
 */
export type Sentence = {
  readonly source: string;
  readonly reference: string;
  readonly hypothesis: string;
};

/** Turns texts into vectors of length 1, so a dot product is the cosine similarity. */
export type Embed = (texts: readonly string[]) => Promise<number[][]>;

/**
 * The sentence embedding model, 8-bit (472 MB), from sentence-transformers/LaBSE (Apache-2.0). LaBSE
 * maps a sentence and its translation close together.
 */
export const EMBEDDER = 'Xenova/LaBSE';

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

/**
 * LaBSE through transformers.js, downloaded into `cacheDir` on first use. The ONNX conversion holds
 * only the encoder, so its last layer comes from the original model and runs here.
 */
export async function labse(cacheDir: string): Promise<Embed> {
  const { env, pipeline } = await import('@huggingface/transformers');
  env.cacheDir = cacheDir;
  const extract = await pipeline('feature-extraction', EMBEDDER, { dtype: 'q8' });
  const last = await loadDense(
    join(cacheDir, 'sentence-transformers', 'LaBSE', '2_Dense.safetensors'),
  );
  // One text per call: in a batch, padding and 8-bit weights moved a pair's score by 0.03.
  return async (texts) => {
    const vectors: number[][] = [];
    for (const text of texts) {
      const output = await extract(text, { pooling: 'cls', normalize: false });
      vectors.push(last((output.tolist() as number[][])[0] ?? []));
    }
    return vectors;
  };
}

/** LaBSE's last layer (2.4 MB): 768 to 768 with tanh. Without it, meaning changes score closer to right. */
const DENSE_URL =
  'https://huggingface.co/sentence-transformers/LaBSE/resolve/main/2_Dense/model.safetensors';
const SIZE = 768;

async function loadDense(file: string): Promise<(x: readonly number[]) => number[]> {
  if (!existsSync(file)) {
    const response = await fetch(DENSE_URL);
    if (!response.ok) throw new Error(`${DENSE_URL} answered ${response.status}`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(`${file}.part`, Buffer.from(await response.arrayBuffer()));
    await rename(`${file}.part`, file);
  }
  // safetensors: an 8-byte header length, a JSON header, then the raw tensors.
  const raw = await readFile(file);
  const length = Number(raw.readBigUInt64LE(0));
  const header: Record<string, { dtype: string; data_offsets: [number, number] }> = JSON.parse(
    raw.toString('utf8', 8, 8 + length),
  );
  const tensor = (name: string, values: number) => {
    const entry = header[name];
    const [start, end] = entry?.data_offsets ?? [0, 0];
    if (entry?.dtype !== 'F32' || end - start !== values * 4) {
      throw new Error(
        `${file} has no ${values} F32 values for ${name}. Delete it to download it again.`,
      );
    }
    const at = raw.byteOffset + 8 + length;
    return new Float32Array(raw.buffer.slice(at + start, at + end));
  };
  return denseLayer(tensor('linear.weight', SIZE * SIZE), tensor('linear.bias', SIZE), SIZE);
}

/** tanh(weight · x + bias), scaled to length 1. `weight` is row-major, one row per output. */
export function denseLayer(
  weight: ArrayLike<number>,
  bias: ArrayLike<number>,
  size: number,
): (x: readonly number[]) => number[] {
  return (x) => {
    const y = Array.from({ length: size }, (_, row) => {
      let sum = bias[row] ?? 0;
      for (let i = 0; i < size; i++) sum += (weight[row * size + i] ?? 0) * (x[i] ?? 0);
      return Math.tanh(sum);
    });
    const norm = Math.hypot(...y) || 1;
    return y.map((v) => v / norm);
  };
}

const dot = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);
