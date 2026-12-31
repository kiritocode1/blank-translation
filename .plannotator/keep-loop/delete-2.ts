// Round 2 deletion pass: removes one part of keep.ts at a time (by a text replacement), runs the
// replay, prints the three numbers and restores the file. Usage: node .plannotator/keep-loop/delete-2.ts
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const file = 'packages/blank-translation/src/check/keep.ts';
const original = readFileSync(file, 'utf8');
const variants: [string, string, string][] = JSON.parse(readFileSync(process.argv[2] ?? '/tmp/variants.json', 'utf8'));
try {
  for (const [name, from, to] of variants) {
    if (!original.includes(from)) { console.log(`${name}: text not found`); continue; }
    writeFileSync(file, original.replace(from, to));
    const out = JSON.parse(execFileSync('node', ['benchmarks/src/replay.ts', '--with', 'benchmarks/keep/set-1', '--human', '100', '--data-cache', '/tmp/bt-data'], { encoding: 'utf8' }));
    console.log(`${name}: caught ${out.total.wrongCaught} flagged ${out.total.rightFlagged} human ${out.human.flaggedCount}`);
  }
} finally { writeFileSync(file, original); }
