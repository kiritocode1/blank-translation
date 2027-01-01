import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { FIREFOX_MODELS, FIREFOX_RELEASE, type FirefoxFile } from './firefox-models.ts';

/** Our copy of Mozilla's models. Its files never change: a newer list of models gets a release of its own. */
const HOST = `https://github.com/kiritocode1/blank-translation-models/releases/download/${FIREFOX_RELEASE}`;

/** A loaded model for one language pair. Takes one sentence at a time. */
export type FirefoxModel = (sentence: string) => string;

/** Mozilla's name for a locale, such as `zh_hant` for "zh-TW". */
function nameOf(locale: string): string | undefined {
  const tag = new Intl.Locale(locale).maximize();
  const language = tag.language === 'fil' ? 'tl' : tag.language;
  if (language === 'zh') return tag.script === 'Hant' ? 'zh_hant' : 'zh';
  // A model writes one script. The Serbian one is Cyrillic, so "sr-Latn" has none.
  return tag.script === new Intl.Locale(language).maximize().script ? language : undefined;
}

/** The pair to load, such as `en-de`, or nothing when Mozilla has no model for it. */
export function firefoxPair(from: string, to: string): string | undefined {
  const pair = `${nameOf(from)}-${nameOf(to)}`;
  return Object.hasOwn(FIREFOX_MODELS, pair) ? pair : undefined;
}

/** Downloads the model once, checks it and loads it into an engine of its own. */
export async function loadFirefoxModel(
  pair: string,
  options: {
    readonly cacheDir: string;
    readonly host?: string;
    readonly onDownload: (megabytes: number, folder: string) => void;
  },
): Promise<FirefoxModel> {
  const files = FIREFOX_MODELS[pair];
  if (!files) throw new Error(`there is no Firefox model "${pair}"`);
  const folder = join(options.cacheDir, 'firefox', pair);
  // The start of the checksum is in the name, so a newer model never mixes with an older one.
  const pathOf = (part: string, { sha256 }: FirefoxFile) =>
    join(folder, `${part}-${sha256.slice(0, 8)}`);
  const missing = Object.entries(files).filter(([part, file]) => !existsSync(pathOf(part, file)));
  if (missing.length) {
    const size = missing.reduce((sum, [, file]) => sum + file.download, 0);
    options.onDownload(Math.ceil(size / 1e6), folder);
    await mkdir(folder, { recursive: true });
    const host = (options.host ?? HOST).replace(/\/$/, '');
    await Promise.all(
      missing.map(([part, file]) =>
        download(`${host}/${pair}.${part}.gz`, file, pathOf(part, file)),
      ),
    );
  }
  const read = (part: string, file: FirefoxFile) => readFile(pathOf(part, file));
  const [engine, model, source, target, shortlist] = await Promise.all([
    startEngine(),
    read('model', files.model),
    read('source', files.source),
    files.target && read('target', files.target),
    read('shortlist', files.shortlist),
  ]);
  return loadInto(engine, [model, source, target ?? source, shortlist]);
}

async function download(url: string, file: FirefoxFile, path: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const content = await promisify(gunzip)(Buffer.from(await response.arrayBuffer()));
  const found = createHash('sha256').update(content).digest('hex');
  if (found !== file.sha256) {
    throw new Error(`${url} is not the file this version expects: its SHA-256 is ${found}`);
  }
  // In one step, so that a stopped download never looks like a whole file.
  const temporary = `${path}.${randomUUID()}.part`;
  await writeFile(temporary, content);
  await rename(temporary, path);
}

/** What `engine/src/lib.rs` exports. Every address is a place in `memory`. */
type Engine = {
  readonly memory: { readonly buffer: ArrayBuffer };
  alloc(size: number): number;
  dealloc(address: number, size: number): void;
  load(...blocks: number[]): number;
  translate(model: number, text: number, size: number): number;
  answer(model: number): number;
};

let compiled: Promise<WebAssembly.Module> | undefined;

async function startEngine(): Promise<Engine> {
  compiled ??= readFile(new URL('./firefox.wasm', import.meta.url)).then((code) =>
    WebAssembly.compile(code),
  );
  const { exports } = await WebAssembly.instantiate(await compiled);
  return exports as unknown as Engine;
}

function loadInto(engine: Engine, files: readonly Uint8Array[]): FirefoxModel {
  const put = (bytes: Uint8Array): [address: number, size: number] => {
    const address = engine.alloc(bytes.length);
    // Made new each time, because growing the memory replaces the buffer.
    new Uint8Array(engine.memory.buffer).set(bytes, address);
    return [address, bytes.length];
  };
  const blocks = files.map(put);
  const model = engine.load(...blocks.flat());
  for (const block of blocks) engine.dealloc(...block);
  if (!model) throw new Error('the files are not a model that this version can read');
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  return (sentence) => {
    const text = put(encoder.encode(sentence));
    const size = engine.translate(model, ...text);
    const answer = new Uint8Array(engine.memory.buffer, engine.answer(model), size);
    const translated = decoder.decode(answer);
    engine.dealloc(...text);
    return translated;
  };
}
