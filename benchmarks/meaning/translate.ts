// Translates a folder of meaning pairs with one local engine: each pair's source and twin, into every
// benchmark language. Writes <folder>/results/<engine>/<language>.json and skips languages already
// written, so a stopped run picks up where it left off.
// Usage (repo root): node benchmarks/meaning/translate.ts <folder with pairs.ts> <nllb|opus-mt>
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { localModel } from '../../packages/blank-translation/src/local.ts';
import { readModels } from '../../packages/blank-translation/src/model.ts';
import { LANGUAGES } from '../src/case.ts';

type Pair = {
  readonly id: string;
  readonly kind: string;
  readonly source: string;
  readonly twin: string;
};

const [folder, engine] = process.argv.slice(2);
if (!folder || (engine !== 'nllb' && engine !== 'opus-mt')) {
  throw new Error('usage: node benchmarks/meaning/translate.ts <folder> <nllb|opus-mt>');
}
const { PAIRS } = (await import(pathToFileURL(resolve(folder, 'pairs.ts')).href)) as {
  PAIRS: readonly Pair[];
};
const out = resolve(folder, 'results', engine);
await mkdir(out, { recursive: true });
const [model] = readModels(
  localModel({ engine, onNotice: (m) => process.stderr.write(`${engine}: ${m}\n`) }),
);
const texts = PAIRS.flatMap((p) => [
  { id: `${p.id}:source`, source: p.source },
  { id: `${p.id}:twin`, source: p.twin },
]);
for (const language of LANGUAGES) {
  const file = join(out, `${language}.json`);
  if (existsSync(file)) continue;
  const start = Date.now();
  try {
    // Batches of 20, as translateMessages sends them: NLLB stalled for hours on all 216 at once.
    const answers: Record<string, string> = {};
    for (let i = 0; i < texts.length; i += 20) {
      Object.assign(
        answers,
        await model?.ask({ from: 'en', to: language, messages: texts.slice(i, i + 20) }, false),
      );
    }
    const pairs = PAIRS.map((p) => ({
      id: p.id,
      kind: p.kind,
      source: p.source,
      right: answers[`${p.id}:source`] ?? null,
      wrong: answers[`${p.id}:twin`] ?? null,
    }));
    await writeFile(file, JSON.stringify({ engine, language, pairs }, null, 1));
    process.stderr.write(`${engine} ${language}: ${Math.round((Date.now() - start) / 1000)} s\n`);
  } catch (error) {
    const reason = error instanceof Error ? error.message.split('\n')[0] : String(error);
    await writeFile(file, JSON.stringify({ engine, language, unavailable: reason }));
    process.stderr.write(`${engine} ${language}: unavailable: ${reason}\n`);
  }
}
