// Scores a folder of translated meaning pairs with LaBSE once, and caches the scores in
// <folder>/scores.json, so setting bars and counting catches takes no model.
// For each pair: the source against the translation of the source (right) and against the
// translation of the twin (wrong), and whether the checker would accept each. A pair whose two
// translations are the same is left out: the model lost the change, so the "wrong" text is right.
// Usage (repo root): node benchmarks/meaning/score.ts <folder>
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { checkTranslation } from '../../packages/blank-translation/src/check/check.ts';
import { defaultCacheDir } from '../../packages/blank-translation/src/transformers.ts';
import { labse } from '../src/meaning.ts';

export type PairScore = {
  readonly engine: string;
  readonly language: string;
  readonly id: string;
  readonly kind: string;
  readonly right: number;
  readonly wrong: number;
  /** Whether the checker, without the meaning check, would accept each translation. */
  readonly rightAccepted: boolean;
  readonly wrongAccepted: boolean;
};

type Saved = {
  engine: string;
  language: string;
  pairs?: {
    id: string;
    kind: string;
    source: string;
    right: string | null;
    wrong: string | null;
  }[];
};

const folder = process.argv[2];
if (!folder) throw new Error('usage: node benchmarks/meaning/score.ts <folder>');
const results = resolve(folder, 'results');
const embed = await labse(defaultCacheDir());
const cos = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0);
const accepted = (source: string, target: string, locale: string) =>
  checkTranslation({ source, target, locale, sourceLocale: 'en' }).verdict === 'accept';

const scores: PairScore[] = [];
for (const engine of (await readdir(results)).sort()) {
  for (const file of (await readdir(join(results, engine))).sort()) {
    const saved: Saved = JSON.parse(await readFile(join(results, engine, file), 'utf8'));
    for (const p of saved.pairs ?? []) {
      if (!p.right || !p.wrong || p.right.trim() === p.wrong.trim()) continue;
      const [s = [], r = [], w = []] = await embed([p.source, p.right, p.wrong]);
      scores.push({
        engine,
        language: saved.language,
        id: p.id,
        kind: p.kind,
        right: cos(s, r),
        wrong: cos(s, w),
        rightAccepted: accepted(p.source, p.right, saved.language),
        wrongAccepted: accepted(p.source, p.wrong, saved.language),
      });
    }
    process.stderr.write(`${engine} ${saved.language}\n`);
  }
}
await writeFile(resolve(folder, 'scores.json'), JSON.stringify(scores));
process.stderr.write(`${scores.length} pairs scored\n`);
