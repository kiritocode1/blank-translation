import { existsSync } from 'node:fs';
import { totalmem } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { BlankTranslationError } from './errors.ts';
import { firefoxPair, loadFirefoxModel } from './firefox.ts';
import { isShortLabel, type Split, splitMessage } from './split.ts';
import { defaultCacheDir, importTransformers, type Transformers } from './transformers.ts';
import type { Model } from './translate.ts';

export { type LabseMeaningOptions, labseMeaning } from './meaning.ts';

/** Translates plain sentences and returns one translation for each, in the same order. */
export type SentenceTranslator = (
  sentences: readonly string[],
  request: { readonly from: string; readonly to: string; readonly signal?: AbortSignal },
) => Promise<readonly string[]>;

export type SentenceModelOptions = {
  /** Runs on this computer, so the command sends one batch at a time without a time limit. */
  readonly local?: boolean;
};

/**
 * Makes a `Model` from a translator that only knows plain sentences, such as NLLB or a translation API.
 * Each message is split into plain sentences and put back together, so the translator never sees
 * `{count, plural, ...}`.
 *
 * It leaves out what a sentence translator would get wrong, for a later model in the list to take:
 * an element inside the text, an answer that was rejected before, and, when a later model exists,
 * a label of one or two words, whose meaning depends on its context.
 */
export function sentenceModel(
  translate: SentenceTranslator,
  { local = false }: SentenceModelOptions = {},
): Model {
  const model = async ({
    from,
    to,
    messages,
    signal,
    hasFallback,
  }: Parameters<Model>[0]): Promise<Record<string, string>> => {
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
    const translated = await translate(unique, { from, to, ...(signal ? { signal } : {}) });
    if (translated.length !== unique.length) {
      throw new Error(`the translator gave ${translated.length} sentences for ${unique.length}`);
    }
    const byText = new Map(unique.map((text, index) => [text, translated[index] ?? '']));
    const answers: Record<string, string> = {};
    for (const { id, split } of plans) {
      answers[id] = split.join(split.sentences.map((text) => byText.get(text) ?? ''));
    }
    return answers;
  };
  // A sentence translator never sees the context, so a short label it translates waits for review.
  return Object.assign(model, { local, usesContext: false });
}

export type LocalModelOptions = {
  /**
   * - `firefox` (default): the models that Firefox translates pages with, from and to English. About 20 to 60 MB
   *   per language, under MPL 2.0, and no other package. The fastest by far.
   * - `nllb`: NLLB-200 distilled 600M, one model of about 900 MB for 200 languages. Its licence, CC-BY-NC 4.0,
   *   does not allow commercial use. Needs `@huggingface/transformers`.
   * - `opus-mt`: about 100 MB per language pair, under CC-BY 4.0. Needs `@huggingface/transformers`.
   */
  readonly engine?: 'firefox' | 'nllb' | 'opus-mt';
  /** Folder for the downloaded models. Default: `blank-translation/models` in your cache folder. */
  readonly cacheDir?: string;
  /**
   * Where the `firefox` models come from: the address of your own copy, with the same paths as Mozilla's
   * storage. Mozilla runs that storage for Firefox and can change it, so a team can keep a copy.
   */
  readonly host?: string;
  /** NLLB codes for languages missing from the built-in list, such as `{ fy: 'fry_Latn' }`. */
  readonly languages?: Readonly<Record<string, string>>;
  /** Receives the licence notice and download messages. Default: printed to stderr. */
  readonly onNotice?: (message: string) => void;
};

type Pipeline = (
  texts: string[],
  options?: Record<string, unknown>,
) => Promise<{ translation_text: string }[]>;

const NLLB_MODEL = 'Xenova/nllb-200-distilled-600M';
const NLLB_LICENCE =
  'NLLB-200 is licensed CC-BY-NC 4.0: its translations may not be used commercially. ' +
  'For a commercial app, use localModel() or a hosted model.';

/**
 * ONNX Runtime turns the 8-bit vocabulary table of these models into 32-bit numbers again for every word it
 * writes, which takes most of the time. With `disable_quant_qdq` it does so once, when the model loads.
 * The answers stay the same. NLLB then needs about 2 GB more memory at its peak.
 * `allow_spinning` stops idle threads from using the CPU while they wait.
 *
 * ONNX Runtime does this only for tables up to 1 GiB. NLLB's is 2% smaller, so a larger model gains nothing.
 */
const UNPACK_ONCE = {
  extra: { session: { disable_quant_qdq: '1', intra_op: { allow_spinning: '0' } } },
};

/**
 * True on a computer with 16 GB of memory or more, where NLLB's peak of about 6.4 GB fits. Linux reports a
 * little less than what is built in, so the bar is 15. In a container, its own limit counts.
 */
export function hasRoomToUnpack(
  total = totalmem(),
  limit = process.constrainedMemory?.() ?? 0,
): boolean {
  return Math.min(total, limit || total) >= 15e9;
}

/** Translates one sentence. Found once per call of the model, so it can load what the languages need. */
type TranslateSentence = (sentence: string) => string | Promise<string>;
type Engine = (languages: { from: string; to: string }) => () => Promise<TranslateSentence>;

/**
 * Translates on this computer, with no API key and no cost.
 * Put a hosted model after it to take what it cannot do: `model: [localModel(), claudeCode()]`.
 */
export function localModel(options: LocalModelOptions = {}): Model {
  const notice = options.onNotice ?? ((message: string) => process.stderr.write(`${message}\n`));
  const told = new Set<string>();
  const tell = (message: string) => {
    if (told.has(message)) return;
    told.add(message);
    notice(message);
  };
  const settings = { ...options, cacheDir: options.cacheDir ?? defaultCacheDir(), tell };
  const { engine = 'firefox' } = options;
  const find = engine === 'firefox' ? firefoxEngine(settings) : onnxEngine(engine, settings);

  let queue: Promise<unknown> = Promise.resolve();
  const translate: SentenceTranslator = (sentences, { from, to, signal }) => {
    const load = find({ from, to });
    // One model at a time: a second one in parallel would only share the same CPU.
    const run = queue.then(async () => {
      const translateSentence = await load();
      // Plural forms of one text share most of their sentences.
      const done = new Map<string, string>();
      const translateOne = async (sentence: string): Promise<string> => {
        const known = done.get(sentence);
        if (known !== undefined) return known;
        // An engine can keep this thread busy. Ctrl+C and the time limit get their turn here.
        await setImmediate();
        signal?.throwIfAborted();
        const answer = await translateSentence(sentence);
        done.set(sentence, answer);
        return answer;
      };
      const out: string[] = [];
      for (const text of sentences) out.push(await bySentence(text, from, translateOne));
      return out;
    });
    queue = run.catch(() => undefined);
    return run;
  };
  return sentenceModel(translate, { local: true });
}

type EngineSettings = LocalModelOptions & {
  readonly cacheDir: string;
  readonly tell: (message: string) => void;
};

/** The command translates four languages at a time. A model that it is done with gives its memory back. */
const FIREFOX_LOADED = 4;

function firefoxEngine({ cacheDir, host, tell }: EngineSettings): Engine {
  const models = new Map<string, Promise<TranslateSentence>>();
  return ({ from, to }) => {
    const pair = firefoxPair(from, to);
    if (!pair) {
      throw new Error(
        `Firefox has no model from ${from} to ${to}. It translates only from or to English. Use localModel({ engine: 'nllb' }) for this language, or a hosted model.`,
      );
    }
    return () => {
      const model =
        models.get(pair) ??
        loadFirefoxModel(pair, {
          cacheDir,
          ...(host ? { host } : {}),
          onDownload: (megabytes, folder) =>
            tell(
              `Downloading the ${pair} model, ${megabytes} MB, to ${folder}. This happens once.`,
            ),
        }).catch((error: unknown) => {
          // A failed download is tried again on the next call, not remembered.
          models.delete(pair);
          throw new Error(`the Firefox model ${pair} could not be loaded: ${describe(error)}`);
        });
      // The last one used is at the end, so the first one is the one to drop.
      models.delete(pair);
      models.set(pair, model);
      for (const old of models.keys()) {
        if (models.size <= FIREFOX_LOADED) break;
        models.delete(old);
      }
      return model;
    };
  };
}

/** NLLB and Opus-MT, which ONNX Runtime runs through `@huggingface/transformers`. */
function onnxEngine(engine: 'nllb' | 'opus-mt', settings: EngineSettings): Engine {
  const { cacheDir, tell, languages = {} } = settings;
  const pipelines = new Map<string, Promise<Pipeline>>();
  let library: Promise<Transformers> | undefined;

  const load = (name: string): Promise<Pipeline> => {
    let found = pipelines.get(name);
    if (!found) {
      library ??= importTransformers();
      // Transformers reports a download also for a file it reads from the cache.
      const cached = existsSync(join(cacheDir, name));
      found = library.then(async ({ env, pipeline }) => {
        env.cacheDir = cacheDir;
        const loaded = await pipeline('translation', name, {
          dtype: 'q8',
          device: 'cpu',
          ...(hasRoomToUnpack() ? { session_options: UNPACK_ONCE } : {}),
          progress_callback: (event: { status?: string }) => {
            if (event.status === 'download' && !cached) {
              tell(`Downloading ${name} to ${cacheDir}. This happens once.`);
            }
          },
        });
        return loaded as unknown as Pipeline;
      });
      // A failed download is tried again on the next call, not remembered.
      found.catch(() => pipelines.delete(name));
      pipelines.set(name, found);
    }
    return found;
  };

  return ({ from, to }) => {
    let name: string;
    let codes: Record<string, unknown> = {};
    if (engine === 'nllb') {
      tell(NLLB_LICENCE);
      const source = nllbCode(from, languages);
      const target = nllbCode(to, languages);
      if (!source || !target) {
        const missing = source ? to : from;
        throw new Error(
          `NLLB has no code for "${missing}". Add one: localModel({ languages: { '${missing}': 'xxx_Latn' } })`,
        );
      }
      name = NLLB_MODEL;
      codes = { src_lang: source, tgt_lang: target };
    } else {
      const [source, target] = [from, to].map((locale) => new Intl.Locale(locale).language);
      // Opus-MT's Japanese models ("jap") learned from Bible translations. On app and legal text
      // the benchmark scored chrF 5.9, against 28.7 for NLLB.
      if (source === 'ja' || target === 'ja') {
        throw new Error(
          'Opus-MT has no usable Japanese model: its "jap" models were trained on the Bible. ' +
            'For Japanese, use localModel() or a hosted model.',
        );
      }
      name = `Xenova/opus-mt-${source}-${target}`;
    }
    return async () => {
      const translator = await load(name).catch((error: unknown) => {
        if (error instanceof BlankTranslationError) throw error;
        throw new Error(
          engine === 'opus-mt'
            ? `Opus-MT has no model from ${from} to ${to}, or it could not be downloaded: ${describe(error)}`
            : `the NLLB model could not be loaded: ${describe(error)}`,
        );
      });
      // One sentence per call. transformers.js ends a batch only when all its sentences end at the same
      // word, so the others go on with words from other languages. Batches that end correctly still
      // changed about a fifth of NLLB's answers in tests.
      return async (sentence) => {
        // A loop stops here instead of running for minutes. App text is short.
        const limit = Math.min(512, 32 + sentence.length * 2);
        const [result] = await translator([sentence], { ...codes, max_new_tokens: limit });
        return result?.translation_text ?? '';
      };
    };
  };
}

/**
 * Translates text one sentence at a time. Given two sentences in one call, NLLB and Opus-MT often
 * translate only the first, and the checks cannot see that a sentence is missing.
 */
export async function bySentence(
  text: string,
  locale: string,
  translateOne: (sentence: string) => Promise<string>,
): Promise<string> {
  let out = '';
  for (const { sentence, space } of sentencesOf(text, locale)) {
    const answer = (await translateOne(sentence)).trim();
    // Japanese and Chinese put no space after "。", but a line break stays. From Japanese to English,
    // the source has no space between its sentences, and "First.Second." needs one.
    const closed = /[。！？]$/.test(answer);
    out += answer + (closed && !space.includes('\n') ? '' : space || (closed ? '' : ' '));
  }
  return out.trimEnd();
}

// ICU ends a sentence after "Dr." or "No. 5", so a part that ends with one of these goes on.
const ABBREVIATION =
  /(?:^|[\s(])(?:\p{Lu}|Mr|Mrs|Ms|Dr|Prof|St|No|Nr|Inc|Ltd|Co|Corp|vs|approx|(?:\p{L}\.)+\p{L})\.$/u;

/** The sentences of a text, each with the space that follows it. */
function sentencesOf(text: string, locale: string): { sentence: string; space: string }[] {
  const parts: { sentence: string; space: string }[] = [];
  let carry = '';
  for (const { segment } of new Intl.Segmenter(locale, { granularity: 'sentence' }).segment(text)) {
    const whole = carry + segment;
    const sentence = whole.trimEnd();
    if (ABBREVIATION.test(sentence)) {
      carry = whole;
      continue;
    }
    carry = '';
    if (sentence.trim())
      parts.push({ sentence: sentence.trim(), space: whole.slice(sentence.length) });
  }
  if (carry.trim()) parts.push({ sentence: carry.trim(), space: '' });
  return parts;
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

// FLORES-200 codes that NLLB uses, by BCP 47 language. Each code ends with its script.
// biome-ignore format: a table reads better in rows
const NLLB: Readonly<Record<string, string>> = {
  af: 'afr_Latn', am: 'amh_Ethi', ar: 'arb_Arab', as: 'asm_Beng', az: 'azj_Latn', be: 'bel_Cyrl',
  bg: 'bul_Cyrl', bn: 'ben_Beng', bs: 'bos_Latn', ca: 'cat_Latn', cs: 'ces_Latn', cy: 'cym_Latn',
  da: 'dan_Latn', de: 'deu_Latn', el: 'ell_Grek', en: 'eng_Latn', eo: 'epo_Latn', es: 'spa_Latn',
  et: 'est_Latn', eu: 'eus_Latn', fa: 'pes_Arab', fi: 'fin_Latn', fil: 'tgl_Latn', fr: 'fra_Latn',
  ga: 'gle_Latn', gl: 'glg_Latn', gu: 'guj_Gujr', ha: 'hau_Latn', he: 'heb_Hebr', hi: 'hin_Deva',
  hr: 'hrv_Latn', hu: 'hun_Latn', hy: 'hye_Armn', id: 'ind_Latn', ig: 'ibo_Latn', is: 'isl_Latn',
  it: 'ita_Latn', ja: 'jpn_Jpan', jv: 'jav_Latn', ka: 'kat_Geor', kk: 'kaz_Cyrl', km: 'khm_Khmr',
  kn: 'kan_Knda', ko: 'kor_Hang', ky: 'kir_Cyrl', lo: 'lao_Laoo', lt: 'lit_Latn', lv: 'lvs_Latn',
  mk: 'mkd_Cyrl', ml: 'mal_Mlym', mn: 'khk_Cyrl', mr: 'mar_Deva', ms: 'zsm_Latn', mt: 'mlt_Latn',
  my: 'mya_Mymr', nb: 'nob_Latn', ne: 'npi_Deva', nl: 'nld_Latn', nn: 'nno_Latn', no: 'nob_Latn',
  pa: 'pan_Guru', pl: 'pol_Latn', ps: 'pbt_Arab', pt: 'por_Latn', ro: 'ron_Latn', ru: 'rus_Cyrl',
  si: 'sin_Sinh', sk: 'slk_Latn', sl: 'slv_Latn', so: 'som_Latn', sq: 'als_Latn', sr: 'srp_Cyrl',
  sv: 'swe_Latn', sw: 'swh_Latn', ta: 'tam_Taml', te: 'tel_Telu', tg: 'tgk_Cyrl', th: 'tha_Thai',
  tl: 'tgl_Latn', tr: 'tur_Latn', uk: 'ukr_Cyrl', ur: 'urd_Arab', uz: 'uzn_Latn', vi: 'vie_Latn',
  xh: 'xho_Latn', yo: 'yor_Latn', zh: 'zho_Hans', 'zh-Hant': 'zho_Hant', zu: 'zul_Latn',
};
// Intl names the scripts of Japanese and Korean as mixtures. NLLB names them by their main script.
const SAME_SCRIPT: Readonly<Record<string, string>> = { Kore: 'Hang' };

/** The NLLB code for a locale, only when its script matches: "sr-Latn" has none, because NLLB's Serbian is Cyrillic. */
export function nllbCode(
  locale: string,
  extra: Readonly<Record<string, string>> = {},
): string | undefined {
  let tag: Intl.Locale;
  try {
    tag = new Intl.Locale(locale);
  } catch {
    return undefined;
  }
  if (extra[locale]) return extra[locale];
  const full = tag.maximize();
  const script = full.script ? (SAME_SCRIPT[full.script] ?? full.script) : undefined;
  const code = NLLB[`${tag.language}-${full.script}`] ?? NLLB[tag.language];
  if (!code || (script && !code.endsWith(`_${script}`))) return undefined;
  return code;
}
