// Round 2 timing: average time of checkKept per accepted answer over both development sets, 20 passes.
import { readFileSync } from 'node:fs';
import { checkKept } from '../../packages/blank-translation/src/check/keep.ts';
const rows: { source: string; target: string }[] = JSON.parse(readFileSync('/tmp/a.json', 'utf8'));
const report = () => {};
for (const r of rows) checkKept(r.source, r.target, report);
const passes = 20;
const start = performance.now();
for (let i = 0; i < passes; i++) for (const r of rows) checkKept(r.source, r.target, report);
const ms = (performance.now() - start) / (passes * rows.length);
console.log(`${rows.length} texts, ${passes} passes: ${ms.toFixed(4)} ms per text`);
