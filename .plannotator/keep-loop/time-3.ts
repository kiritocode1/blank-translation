// Round 3 timing: average time of checkKept per saved answer over the three development sets, 20
// passes, for the current rule and for the one at a given commit (default: the end of round 2).
// Usage: node .plannotator/keep-loop/analyze-3.ts > /tmp/a3.json && node .plannotator/keep-loop/time-3.ts [commit]
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

type Check = (source: string, target: string, report: () => void) => void;
const rows: { source: string; target: string }[] = JSON.parse(readFileSync('/tmp/a3.json', 'utf8'));
const commit = process.argv[2] ?? '1aba626';
const root = new URL('../../', import.meta.url);
const checkPath = new URL('packages/blank-translation/src/check/check.ts', root).pathname;
const old = execFileSync('git', ['show', `${commit}:packages/blank-translation/src/check/keep.ts`], {
  encoding: 'utf8',
}).replace("'./check.ts'", `'${checkPath}'`);
writeFileSync('/tmp/keep-timed.ts', old);

const time = (checkKept: Check) => {
  const report = () => {};
  for (const r of rows) checkKept(r.source, r.target, report);
  const passes = 20;
  const start = performance.now();
  for (let i = 0; i < passes; i++) for (const r of rows) checkKept(r.source, r.target, report);
  return (performance.now() - start) / (passes * rows.length);
};
const current = await import(new URL('packages/blank-translation/src/check/keep.ts', root).href);
const before = await import(pathToFileURL('/tmp/keep-timed.ts').href);
for (let round = 0; round < 2; round++) {
  console.log(`${rows.length} texts, 20 passes, ${commit}: ${time(before.checkKept).toFixed(4)} ms per text`);
  console.log(`${rows.length} texts, 20 passes, now: ${time(current.checkKept).toFixed(4)} ms per text`);
}
