// How correct human translations score with LaBSE against their English source, per language and set.
// A meaning check whose bar sits above many of these would flag good but free translations.
// Usage (repo root): node .plannotator/meaning-check/human.ts > .plannotator/meaning-check/human.json
import { join } from 'node:path';
import { LANGUAGES } from '../../benchmarks/src/case.ts';
import { labse } from '../../benchmarks/src/meaning.ts';
import { loadReferences } from '../../benchmarks/src/references.ts';

const caches = join(process.env.HOME ?? '', 'Library/Caches/blank-translation');
const embed = await labse(join(caches, 'models'));
const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0);
const rows: { lang: string; set: string; chars: number; score: number }[] = [];
for (const lang of LANGUAGES) {
  for (const set of await loadReferences(lang, 100, join(caches, 'bench'))) {
    for (const { source, reference } of set.pairs) {
      const [s, r] = await embed([source, reference]);
      rows.push({ lang, set: set.name, chars: source.length, score: cos(s ?? [], r ?? []) });
    }
  }
  process.stderr.write(`${lang} done\n`);
}
console.log(JSON.stringify(rows));
