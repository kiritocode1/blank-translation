// Probe for the keep-loop plan: does today's checker, run on the saved answers, give the saved status?
// Run from the repo root: node .plannotator/keep-loop/replay-check.ts
import { readdirSync, readFileSync } from 'node:fs';
import { SUITES as suites } from '../../benchmarks/suites/index.ts';
import { checkTranslation } from '../../packages/blank-translation/src/check/check.ts';

const contexts = new Map(
  suites.flatMap((suite) => suite.cases.map((c) => [`${suite.name}/${c.id}`, c.context])),
);
const expected: Record<string, string> = { accepted: 'accept', review: 'review', rejected: 'reject' };
const counts = new Map<string, number>();
const mismatches: string[] = [];
for (const engine of ['nllb', 'opus-mt']) {
  const dir = `benchmarks/results/${engine}`;
  for (const file of readdirSync(dir)) {
    const result = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8'));
    if (!result.run) continue;
    for (const c of result.run.cases) {
      const want = expected[c.status];
      if (!want || c.target === undefined) continue;
      const context = contexts.get(`${c.suite}/${c.id}`);
      const { verdict, issues } = checkTranslation({
        source: c.source,
        target: c.target,
        locale: result.language,
        sourceLocale: 'en',
        ...(context ? { context } : {}),
      });
      const key = `${c.status} -> ${verdict}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (verdict !== want)
        mismatches.push(
          `${engine} ${result.language} ${c.suite}/${c.id}: saved ${c.status}, now ${verdict} ${issues.map((i) => i.code).join(',')}`,
        );
    }
  }
}
for (const [key, n] of counts) console.log(`${n}\t${key}`);
console.log(mismatches.filter((m) => !m.includes(" labels/")).slice(0, 25).join('\n'));
