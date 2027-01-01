// Writes src/firefox-models.ts, the list of models that Mozilla released: `node engine/update-models.mjs`.
// It downloads every model once, about 3 GB, to record the SHA-256 of each file. Nothing is kept.
// Run `pnpm bench --engine firefox` after it: a new model can translate worse than the one before.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';

const HOST = 'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data';
const NAMES = {
  model: 'model',
  lexicalShortlist: 'shortlist',
  vocab: 'source',
  srcVocab: 'source',
  trgVocab: 'target',
};

const { models, generated } = await (await fetch(`${HOST}/db/models.json`)).json();
const jobs = Object.entries(models).flatMap(([pair, list]) => {
  // Some languages have a larger model for computers and a smaller one for phones.
  const model =
    list.find((m) => m.releaseStatus === 'Release') ??
    list.find((m) => m.releaseStatus === 'Release Desktop');
  return model ? [{ pair, files: model.files }] : [];
});

async function measure(path) {
  const response = await fetch(`${HOST}/${path}`);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  const hash = createHash('sha256');
  let download = 0;
  const packed = Readable.fromWeb(response.body).on('data', (part) => {
    download += part.length;
  });
  for await (const part of packed.pipe(createGunzip())) hash.update(part);
  return { path, sha256: hash.digest('hex'), download };
}

const found = {};
const worker = async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const files = {};
    for (const [name, { path, uncompressedHash }] of Object.entries(job.files)) {
      if (!NAMES[name]) continue;
      const file = await measure(path);
      if (uncompressedHash && uncompressedHash !== file.sha256) {
        throw new Error(`${path} does not match the SHA-256 in Mozilla's list`);
      }
      files[NAMES[name]] = file;
    }
    found[job.pair] = files;
  }
};
await Promise.all(Array.from({ length: 8 }, worker));
write(found, generated);

export function write(pairs, date) {
  const rows = Object.keys(pairs)
    .sort()
    .map((pair) => `  '${pair}': ${JSON.stringify(pairs[pair])},`);
  writeFileSync(
    join(import.meta.dirname, '../src/firefox-models.ts'),
    `// Written by engine/update-models.mjs from Mozilla's list of ${date.slice(0, 10)}. Do not edit it.

/** One file of a model. \`sha256\` is of the unpacked file, and \`download\` is the packed size in bytes. */
export type FirefoxFile = {
  readonly path: string;
  readonly sha256: string;
  readonly download: number;
};

/** \`target\` is missing when both languages share one list of words. */
export type FirefoxFiles = {
  readonly model: FirefoxFile;
  readonly shortlist: FirefoxFile;
  readonly source: FirefoxFile;
  readonly target?: FirefoxFile;
};

// biome-ignore format: a table reads better in rows
export const FIREFOX_MODELS: Readonly<Record<string, FirefoxFiles>> = {
${rows.join('\n')}
};
`,
  );
}
