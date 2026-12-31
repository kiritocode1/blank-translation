// Scores every translated answer in a results folder with the checker as it is now, whatever status
// was saved. `replay.ts` skips answers not saved as accepted, which is only fair when the answers were
// saved with no keep rule live. The held-out-2 answers were saved with one.
// Usage: node score-all.ts <resultsDir> <suites.ts>
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { CaseResult, Language, Suite } from '../../benchmarks/src/case.ts';
import { replayStatus } from '../../benchmarks/src/replay.ts';

const [resultsDir, suitesPath] = process.argv.slice(2);
if (!resultsDir || !suitesPath) throw new Error('usage: node score-all.ts <resultsDir> <suites.ts>');
const { SUITES } = (await import(resolve(suitesPath))) as { SUITES: readonly Suite[] };
const contexts = new Map(SUITES.flatMap((s) => s.cases.map((c) => [`${s.name}/${c.id}`, c.context])));

let wrong = 0;
let wrongCaught = 0;
let right = 0;
let rightFlagged = 0;
const missed: Record<string, number> = {};
const flagged: string[] = [];
for (const engine of (await readdir(resultsDir)).sort()) {
  for (const file of (await readdir(join(resultsDir, engine))).sort()) {
    const saved = JSON.parse(await readFile(join(resultsDir, engine, file), 'utf8'));
    if (!saved.run) continue;
    const language: Language = saved.language;
    for (const c of saved.run.cases as CaseResult[]) {
      if (c.target === undefined) continue;
      const id = `${c.suite}/${c.id}`;
      const { status, issues } = replayStatus({ source: c.source, target: c.target }, language, contexts.get(id));
      if (c.checks.some((check) => !check.pass)) {
        wrong++;
        if (status !== 'accepted') wrongCaught++;
        else missed[id] = (missed[id] ?? 0) + 1;
      } else {
        right++;
        if (status !== 'accepted') {
          rightFlagged++;
          flagged.push(`${engine} ${language} ${id} | ${c.target} | ${issues.map((i) => `${i.code}: ${i.detail}`).join('; ')}`);
        }
      }
    }
  }
}
const accepted = wrong - wrongCaught + right - rightFlagged;
console.log(
  JSON.stringify({
    wrongCaught,
    wrong,
    rightFlagged,
    right,
    acceptedButWrong: accepted ? (wrong - wrongCaught) / accepted : 0,
    missed: Object.fromEntries(Object.entries(missed).sort((a, b) => b[1] - a[1])),
    flagged,
  }),
);
