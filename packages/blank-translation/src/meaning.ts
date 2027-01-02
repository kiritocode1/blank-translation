import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { type MessageNode, parseMessage } from './message.ts';
import { parseJson } from './prompt.ts';
import { isShortLabel } from './split.ts';
import { defaultCacheDir, importTransformers } from './transformers.ts';
import type { MeaningCheck } from './translate.ts';

/** Turns texts into vectors of length 1, so a dot product is the cosine similarity. */
export type Embed = (texts: readonly string[]) => Promise<number[][]>;

/**
 * The sentence embedding model, 8-bit (472 MB), from sentence-transformers/LaBSE (Apache-2.0). LaBSE
 * maps a sentence and its translation close together in any of its 109 languages.
 */
export const EMBEDDER = 'Xenova/LaBSE';

/**
 * The score under which a translation has lost meaning, by language. LaBSE scores some languages
 * lower than others for right translations, so each language has its own bar: the highest that
 * flags at most 5% of NLLB's and Opus-MT's right translations of 108 interface texts, and at most 5%
 * of FLORES-200 and DGT human translations. `benchmarks/meaning/bars.ts fit` sets them.
 */
// biome-ignore format: a table reads better in rows
const BARS: Readonly<Record<string, number>> = {
  ar: 0.68, de: 0.74, es: 0.75, fr: 0.79, hi: 0.72, ja: 0.63, ko: 0.7, pl: 0.73, ru: 0.77, zh: 0.67,
};
/** A language without its own bar gets the lowest one, so an unmeasured language is flagged less. */
const DEFAULT_BAR = 0.63;

export type LabseMeaningOptions = {
  /** Folder for the downloaded model. Default: `blank-translation/models` in your cache folder. */
  readonly cacheDir?: string;
  /** Receives download messages. Default: printed to stderr. */
  readonly onNotice?: (message: string) => void;
};

/**
 * A meaning check with LaBSE, on this computer: `translateMessages({ meaning: labseMeaning() })`, or
 * `meaning` in your setup file. It compares each accepted translation with its source, and a low score
 * sends the translation to review. It sees a dropped sentence, a changed time and often a lost "not";
 * it does not see who did what to whom. Needs `@huggingface/transformers` and downloads 472 MB once.
 *
 * It skips a short label of one or two words and a message with plural or select cases.
 */
export function labseMeaning(options: LabseMeaningOptions = {}): MeaningCheck {
  const cacheDir = options.cacheDir ?? defaultCacheDir();
  const notice = options.onNotice ?? ((message: string) => process.stderr.write(`${message}\n`));
  let loaded: Promise<Embed> | undefined;
  return async (inputs) => {
    const texts = inputs.map(({ source, target }) =>
      isShortLabel(source) ? undefined : pair(plainText(source), plainText(target)),
    );
    if (texts.every((text) => text === undefined)) return inputs.map(() => undefined);
    if (!loaded) {
      loaded = labse(cacheDir, notice);
      // A failed download is tried again on the next call, not remembered.
      loaded.catch(() => {
        loaded = undefined;
      });
    }
    const embed = await loaded;
    const verdicts: (string | undefined)[] = [];
    for (const [i, { to }] of inputs.entries()) {
      const text = texts[i];
      if (!text) {
        verdicts.push(undefined);
        continue;
      }
      const [source = [], target = []] = await embed(text);
      const score = dot(source, target);
      const bar = barFor(to);
      verdicts.push(
        score < bar
          ? `LaBSE scored ${score.toFixed(2)}, under the bar of ${bar} for ${to}`
          : undefined,
      );
    }
    return verdicts;
  };
}

const pair = (source: string | undefined, target: string | undefined) =>
  source && target ? [source, target] : undefined;

/** The bar for a locale, then for its language, then the default. The benchmark scores with it too. */
export function barFor(locale: string): number {
  let language = locale;
  try {
    language = new Intl.Locale(locale).language;
  } catch {}
  return BARS[locale] ?? BARS[language] ?? DEFAULT_BAR;
}

/**
 * The words of a message, as a reader sees them: tags are dropped and `{name}` stays, so source and
 * translation match. `undefined` for a message with choices, whose cases are different texts, and for
 * one that does not parse.
 */
export function plainText(message: string): string | undefined {
  let nodes: MessageNode[];
  try {
    nodes = parseMessage(message);
  } catch {
    return undefined;
  }
  const flat = (list: readonly MessageNode[]): string | undefined => {
    let out = '';
    for (const node of list) {
      if (node.type === 'choice') return undefined;
      if (node.type === 'text') out += node.value;
      else if (node.type === 'variable') out += `{${node.name}}`;
      else if (node.type === 'count') out += '#';
      else {
        const inner = flat(node.children);
        if (inner === undefined) return undefined;
        out += inner;
      }
    }
    return out;
  };
  return flat(nodes)?.replace(/\s+/g, ' ').trim() || undefined;
}

/**
 * LaBSE through transformers.js, downloaded into `cacheDir` on first use. The ONNX conversion holds
 * only the encoder, so its last layer comes from the original model and runs here.
 */
export async function labse(cacheDir: string, notice?: (message: string) => void): Promise<Embed> {
  const { pipeline } = await importTransformers();
  const cached = existsSync(join(cacheDir, EMBEDDER));
  let told = false;
  const extract = await pipeline('feature-extraction', EMBEDDER, {
    // Per load, not the global env.cacheDir, which a local model loading at the same time also sets.
    cache_dir: cacheDir,
    dtype: 'q8',
    device: 'cpu',
    progress_callback: (event: { status?: string }) => {
      if (event.status === 'download' && !cached && !told) {
        told = true;
        notice?.(`Downloading ${EMBEDDER} to ${cacheDir}. This happens once.`);
      }
    },
  });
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

/** What a safetensors file says about each tensor in it. Another file has none, so each tensor is looked for. */
type Header = Readonly<
  Record<string, { readonly dtype?: unknown; readonly data_offsets?: readonly [number, number] }>
>;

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
  const length = raw.length < 8 ? 0 : Number(raw.readBigUInt64LE(0));
  const header = parseJson(raw.toString('utf8', 8, 8 + length)) as Header | undefined;
  const tensor = (name: string, values: number) => {
    const entry = header?.[name];
    const [start, end] = entry?.data_offsets ?? [0, 0];
    if (entry?.dtype !== 'F32' || end - start !== values * 4 || raw.length < 8 + length + end) {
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
