import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { inflateRawSync } from 'node:zlib';
import { nllbCode } from '../../packages/blank-translation/src/local.ts';
import type { Language } from './case.ts';

/** English sentences with a human translation, for chrF. */
export type ReferenceSet = {
  readonly name: 'flores' | 'dgt';
  readonly pairs: readonly { readonly source: string; readonly reference: string }[];
};

// FLORES-200 (CC-BY-SA 4.0): 1012 sentences of Wikinews, Wikijunior and Wikivoyage, translated by
// professionals into 200 languages. The devtest half is held out from NLLB's training.
const FLORES_URL = 'https://dl.fbaipublicfiles.com/nllb/flores200_dataset.tar.gz';
// DGT-TM: EU legislation in the official languages, through OPUS. © European Union, reused under
// Commission Decision 2011/833/EU. Only the EU languages of the benchmark have it.
const DGT_URL = 'https://object.pouta.csc.fi/OPUS-DGT/v2019/moses/';
const DGT_LANGUAGES: readonly Language[] = ['pl', 'de', 'fr', 'es'];

/** Both sets for a language, `sample` pairs each, downloaded into `dataDir` on first use. */
export async function loadReferences(
  language: Language,
  sample: number,
  dataDir: string,
): Promise<ReferenceSet[]> {
  const sets: ReferenceSet[] = [{ name: 'flores', pairs: await flores(language, sample, dataDir) }];
  if (DGT_LANGUAGES.includes(language)) {
    sets.push({ name: 'dgt', pairs: await dgt(language, sample, dataDir) });
  }
  return sets;
}

async function flores(language: Language, sample: number, dataDir: string) {
  const root = join(dataDir, 'flores200_dataset', 'devtest');
  const code = nllbCode(language);
  if (!code) throw new Error(`no FLORES code for ${language}`);
  const englishFile = join(root, 'eng_Latn.devtest');
  const targetFile = join(root, `${code}.devtest`);
  if (!existsSync(englishFile) || !existsSync(targetFile)) {
    const archive = join(dataDir, 'flores200_dataset.tar.gz');
    if (!existsSync(archive)) await download(FLORES_URL, archive);
    // Every system this runs on has tar: macOS, Linux, and Windows 10 and later. It unpacks into a
    // new folder that replaces the old one only when tar succeeds, so a failed run leaves no half file.
    const unpacked = await mkdtemp(join(dataDir, 'flores-'));
    try {
      await promisify(execFile)('tar', [
        '-xzf',
        archive,
        '-C',
        unpacked,
        // With "./", as in the archive. The tar of Linux does not find it otherwise.
        './flores200_dataset/devtest',
      ]);
      await rm(join(dataDir, 'flores200_dataset'), { recursive: true, force: true });
      await rename(join(unpacked, 'flores200_dataset'), join(dataDir, 'flores200_dataset'));
    } finally {
      await rm(unpacked, { recursive: true, force: true });
    }
  }
  const [english, target] = await Promise.all([lines(englishFile), lines(targetFile)]);
  return spread(
    english.map((source, i) => ({ source, reference: target[i] ?? '' })),
    sample,
  );
}

/**
 * DGT through OPUS pairs some English lines with an unrelated line, such as a sentence about court
 * security with "Artikel 48". A translation into Polish, German, French or Spanish is 0.6 to 1.8 times
 * as long as its English line; outside that, the pair is left out.
 */
const aligned = ({ source, reference }: { source: string; reference: string }) => {
  const ratio = reference.length / source.length;
  return ratio >= 0.6 && ratio <= 1.8;
};

async function dgt(language: Language, sample: number, dataDir: string) {
  const file = join(dataDir, `dgt-${language}.json`);
  if (existsSync(file)) {
    const saved: { source: string; reference: string }[] = JSON.parse(await readFile(file, 'utf8'));
    // A file saved before the length check still holds pairs of unrelated lines.
    return spread(saved.filter(aligned), sample);
  }
  // The archives are 300 MB or more. The first 1.5 MB of each text holds thousands of sentences.
  const pair = ['en', language].sort().join('-');
  const url = `${DGT_URL}${pair}.txt.zip`;
  const entries = await zipEntries(url);
  const read = async (lang: string) => {
    const entry = entries.find((e) => e.name === `DGT.${pair}.${lang}`);
    if (!entry?.deflated)
      throw new Error(`DGT.${pair}.${lang} is missing or not deflated in ${url}`);
    return readStart(url, entry.offset, 1_500_000);
  };
  const [english, target] = await Promise.all([read('en'), read(language)]);
  // The last line of each part is cut off.
  const count = Math.min(english.length, target.length) - 1;
  const candidates: { source: string; reference: string }[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < count; i++) {
    const source = english[i]?.trim() ?? '';
    const reference = target[i]?.trim() ?? '';
    // Whole sentences of running text: no headings, lists of names or article numbers.
    if (source.length < 60 || source.length > 260 || source.split(' ').length < 8) continue;
    if (
      !/[a-z]/.test(source) ||
      !/[.;:]$/.test(source) ||
      source === reference ||
      seen.has(source) ||
      !aligned({ source, reference })
    ) {
      continue;
    }
    seen.add(source);
    candidates.push({ source, reference });
  }
  // Saved once, so later runs need no network and use the same sentences.
  const saved = spread(candidates, 1000);
  await mkdir(dataDir, { recursive: true });
  // A cut-off file would pass the check above and fail to parse on every later run.
  await writeFile(`${file}.part`, JSON.stringify(saved, null, 1));
  await rename(`${file}.part`, file);
  return spread(saved, sample);
}

/** `count` items spread evenly over the list, so a sample covers many documents. */
function spread<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  const step = items.length / count;
  return Array.from({ length: count }, (_, i) => items[Math.floor(i * step)] as T);
}

async function lines(file: string): Promise<string[]> {
  return (await readFile(file, 'utf8')).split('\n').filter(Boolean);
}

async function download(url: string, file: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  await mkdir(join(file, '..'), { recursive: true });
  await writeFile(`${file}.part`, Buffer.from(await response.arrayBuffer()));
  await rename(`${file}.part`, file);
}

async function range(url: string, start: number, end: number | null): Promise<Buffer> {
  const response = await fetch(url, {
    headers: { Range: end === null ? `bytes=-${start}` : `bytes=${start}-${end}` },
  });
  if (response.status !== 206)
    throw new Error(`${url} answered ${response.status} to a range request`);
  return Buffer.from(await response.arrayBuffer());
}

type ZipEntry = { name: string; offset: number; deflated: boolean };

/** The files of a remote zip archive, read from its directory at the end. */
async function zipEntries(url: string): Promise<ZipEntry[]> {
  const tail = await range(url, 65_536, null);
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end === -1) throw new Error(`${url} is not a zip archive`);
  const size = tail.readUInt32LE(end + 12);
  const start = tail.readUInt32LE(end + 16);
  if (start === 0xffffffff)
    throw new Error(`${url} is a zip64 archive, which this reader does not handle`);
  const directory = await range(url, start, start + size - 1);
  const entries: ZipEntry[] = [];
  for (let at = 0; at + 46 <= directory.length && directory.readUInt32LE(at) === 0x02014b50; ) {
    const nameLength = directory.readUInt16LE(at + 28);
    const skip = nameLength + directory.readUInt16LE(at + 30) + directory.readUInt16LE(at + 32);
    entries.push({
      name: directory.toString('utf8', at + 46, at + 46 + nameLength),
      offset: directory.readUInt32LE(at + 42),
      deflated: directory.readUInt16LE(at + 10) === 8,
    });
    at += 46 + skip;
  }
  return entries;
}

/** The first lines of a deflated file in a remote zip, from `bytes` of its compressed data. */
async function readStart(url: string, offset: number, bytes: number): Promise<string[]> {
  const data = await range(url, offset, offset + bytes);
  const header = 30 + data.readUInt16LE(26) + data.readUInt16LE(28);
  // A cut stream: inflate what is complete and stop at the cut.
  const text = inflateRawSync(data.subarray(header), { finishFlush: 2 }).toString('utf8');
  return text.split('\n');
}
