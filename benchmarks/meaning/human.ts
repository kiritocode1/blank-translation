// Scores FLORES-200 and DGT human translations with LaBSE against their English source, and saves
// only the scores (the sentences may not be redistributed) in benchmarks/meaning/human-scores.json.
// A person wrote each translation, so a meaning check that flags one raises a false alarm.
// DGT through OPUS has some lines paired with the wrong sentence; a length ratio outside 0.6 to 1.8
// marks most of them, and `bars.ts` leaves those out.
// Usage (repo root): node benchmarks/meaning/human.ts [sample per language, default 100]
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { defaultCacheDir } from '../../packages/blank-translation/src/transformers.ts';
import { LANGUAGES } from '../src/case.ts';
import { labse } from '../src/meaning.ts';
import { loadReferences } from '../src/references.ts';

export type HumanScore = {
  readonly language: string;
  readonly set: 'flores' | 'dgt';
  readonly score: number;
  /** Length of the translation over the length of the source. */
  readonly ratio: number;
};

const sample = Number(process.argv[2] ?? 100);
const models = defaultCacheDir();
const data = join(models, '..', 'bench');
const embed = await labse(models);
const cos = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0);
const scores: HumanScore[] = [];
for (const language of LANGUAGES) {
  for (const set of await loadReferences(language, sample, data)) {
    for (const { source, reference } of set.pairs) {
      const [s = [], r = []] = await embed([source, reference]);
      scores.push({
        language,
        set: set.name,
        score: cos(s, r),
        ratio: reference.length / source.length,
      });
    }
  }
  process.stderr.write(`${language}\n`);
}
await writeFile(
  new URL('./human-scores.json', import.meta.url),
  JSON.stringify(scores.map((s) => ({ ...s, score: Math.round(s.score * 1e4) / 1e4 }))),
);
