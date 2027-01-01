// Takes the models that Mozilla released and writes src/firefox-models.ts:
//   node engine/update-models.mjs <folder>
// It downloads every model into the folder, about 2.6 GB, under the names that the package asks for, and
// checks it against Mozilla's list. Then publish the folder, before the package that needs it:
//   gh release create <release> <folder>/*.gz -R kiritocode1/blank-translation-models
// Run `pnpm bench --engine firefox` too: a new model can translate worse than the one before.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const MOZILLA =
  'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data';
const NAMES = {
  model: 'model',
  lexicalShortlist: 'shortlist',
  vocab: 'source',
  srcVocab: 'source',
  trgVocab: 'target',
};
const [folder] = process.argv.slice(2);
if (!folder) throw new Error('Usage: node engine/update-models.mjs <folder>');

const { models, generated } = await (await fetch(`${MOZILLA}/db/models.json`)).json();
const release = `models-${generated.slice(0, 10)}`;
const jobs = Object.entries(models).flatMap(([pair, list]) => {
  // Some languages have a larger model for computers and a smaller one for phones.
  const model =
    list.find((m) => m.releaseStatus === 'Release') ??
    list.find((m) => m.releaseStatus === 'Release Desktop');
  if (!model) return [];
  return Object.entries(model.files).flatMap(([name, { path, uncompressedHash }]) =>
    NAMES[name] ? [{ pair, part: NAMES[name], path, uncompressedHash }] : [],
  );
});

async function take({ pair, part, path, uncompressedHash }) {
  const name = join(folder, `${pair}.${part}.gz`);
  // A run that stopped goes on with the files it has.
  let content = existsSync(name) ? await readFile(name) : undefined;
  if (!content) {
    const response = await fetch(`${MOZILLA}/${path}`);
    if (!response.ok) throw new Error(`${path} answered ${response.status}`);
    content = Buffer.from(await response.arrayBuffer());
  }
  const sha256 = createHash('sha256').update(gunzipSync(content)).digest('hex');
  if (uncompressedHash && uncompressedHash !== sha256) {
    throw new Error(`${name} does not match the SHA-256 in Mozilla's list`);
  }
  await writeFile(`${name}.part`, content);
  await rename(`${name}.part`, name);
  found[pair] ??= {};
  found[pair][part] = { sha256, download: content.length };
}

const found = {};
await mkdir(folder, { recursive: true });
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await take(job);
  }),
);

const PARTS = ['model', 'shortlist', 'source', 'target'];
const rows = Object.keys(found)
  .sort()
  .map((pair) => {
    const files = PARTS.flatMap((part) => (found[pair][part] ? [[part, found[pair][part]]] : []));
    return `  '${pair}': ${JSON.stringify(Object.fromEntries(files))},`;
  });
await writeFile(
  join(import.meta.dirname, '../src/firefox-models.ts'),
  `// Written by engine/update-models.mjs. Do not edit it.

/** The release that holds the files, named after the day of Mozilla's list. */
export const FIREFOX_RELEASE = '${release}';

/** One file of a model. \`sha256\` is of the unpacked file, and \`download\` is the packed size in bytes. */
export type FirefoxFile = { readonly sha256: string; readonly download: number };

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
console.log(`${release}: ${rows.length} models in ${folder}`);
