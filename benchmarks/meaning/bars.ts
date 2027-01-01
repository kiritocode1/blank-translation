// Sets and tests the meaning check's bars from cached scores, with no model.
//   fit <folder>   For each language, the highest bar that flags at most 5% of the right translations
//                  the checker accepts and at most 5% of the human translations. Prints the bars and
//                  what they catch on <folder>.
//   test <folder>  Scores <folder> with the bars the library ships (`barFor`), and the human guard.
// Only translations the checker accepts count: the meaning check runs on those alone.
// Usage (repo root): node benchmarks/meaning/bars.ts fit benchmarks/meaning/set-1
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { barFor } from '../../packages/blank-translation/src/meaning.ts';
import type { HumanScore } from './human.ts';
import type { PairScore } from './score.ts';

const BUDGET = 0.05;
const [mode, folder] = process.argv.slice(2);
if ((mode !== 'fit' && mode !== 'test') || !folder) {
  throw new Error('usage: node benchmarks/meaning/bars.ts <fit|test> <folder>');
}
const pairs: PairScore[] = JSON.parse(await readFile(resolve(folder, 'scores.json'), 'utf8'));
const humans: HumanScore[] = JSON.parse(
  await readFile(new URL('./human-scores.json', import.meta.url), 'utf8'),
).filter((h: HumanScore) => h.set !== 'dgt' || (h.ratio >= 0.6 && h.ratio <= 1.8));

/** The score under which `share` of the values fall. */
const quantile = (values: readonly number[], share: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * share)] ?? 0;
};
const round = (x: number) => Math.floor(x * 100) / 100;

const languages = [...new Set(pairs.map((p) => p.language))].sort();
const bars: Record<string, number> = {};
const total = { caught: 0, wrong: 0, flagged: 0, right: 0, humanFlagged: 0, human: 0 };
const byKind: Record<string, { caught: number; wrong: number }> = {};
const rows: string[] = [];
for (const language of languages) {
  const here = pairs.filter((p) => p.language === language);
  const rights = here.filter((p) => p.rightAccepted).map((p) => p.right);
  const people = humans.filter((h) => h.language === language).map((h) => h.score);
  const bar =
    mode === 'fit'
      ? round(Math.min(quantile(rights, BUDGET), quantile(people, BUDGET)))
      : barFor(language);
  bars[language] = bar;
  const wrongs = here.filter((p) => p.wrongAccepted);
  const caught = wrongs.filter((p) => p.wrong < bar);
  for (const p of wrongs) {
    byKind[p.kind] ??= { caught: 0, wrong: 0 };
    const kind = byKind[p.kind];
    if (kind) {
      kind.wrong++;
      if (p.wrong < bar) kind.caught++;
    }
  }
  const flagged = rights.filter((s) => s < bar).length;
  const humanFlagged = people.filter((s) => s < bar).length;
  total.caught += caught.length;
  total.wrong += wrongs.length;
  total.flagged += flagged;
  total.right += rights.length;
  total.humanFlagged += humanFlagged;
  total.human += people.length;
  rows.push(
    `| ${language} | ${bar.toFixed(2)} | ${caught.length} of ${wrongs.length} | ${flagged} of ${rights.length} | ${humanFlagged} of ${people.length} |`,
  );
}
console.log(mode === 'fit' ? 'Bars fitted on this folder:' : 'Bars the library ships:');
console.log(JSON.stringify(bars));
console.log(
  '\n| Language | Bar | Wrong caught | Right flagged | Human flagged |\n| --- | --- | --- | --- | --- |',
);
console.log(rows.join('\n'));
console.log(
  `| all | | ${total.caught} of ${total.wrong} | ${total.flagged} of ${total.right} | ${total.humanFlagged} of ${total.human} |`,
);
console.log('\n| Change | Caught |\n| --- | --- |');
for (const [kind, { caught, wrong }] of Object.entries(byKind).sort()) {
  console.log(`| ${kind} | ${caught} of ${wrong} |`);
}
