// Round 3 scoring: runs the replay over the three development sets and the human translations, prints
// caught and flagged per set, and lists the texts that changed against a saved earlier run.
// Usage: node .plannotator/keep-loop/score-3.ts [previous.json] [--save out.json]
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

type Detail = { set?: string; engine: string; language: string; id: string; why: string };
type Total = { wrongCaught: number; wrong: number; rightFlagged: number; right: number };
type Out = {
  total: Total;
  sets: Record<string, { total: Total }>;
  missed: Detail[];
  flagged: Detail[];
  human: { flaggedCount: number; pairs: number; flagged: Detail[] };
};

const args = process.argv.slice(2);
const saveAt = args.indexOf('--save');
const save = saveAt === -1 ? undefined : args[saveAt + 1];
const previous = args.find((a, i) => !a.startsWith('--') && i !== saveAt + 1);

const raw = execFileSync(
  'node',
  [
    'benchmarks/src/replay.ts',
    '--with',
    'benchmarks/keep/set-1',
    '--with',
    'benchmarks/keep/set-2',
    '--human',
    '100',
    '--details',
  ],
  { encoding: 'utf8', maxBuffer: 1 << 28 },
);
const now: Out = JSON.parse(raw);
if (save) writeFileSync(save, raw);

for (const [name, { total: t }] of Object.entries(now.sets))
  console.log(`${name}: ${t.wrongCaught}/${t.wrong} caught, ${t.rightFlagged}/${t.right} flagged`);
const t = now.total;
console.log(`total: ${t.wrongCaught}/${t.wrong} caught, ${t.rightFlagged}/${t.right} flagged`);
console.log(`human: ${now.human.flaggedCount}/${now.human.pairs}`);

if (previous) {
  const before: Out = JSON.parse(readFileSync(previous, 'utf8'));
  const key = (d: Detail) => `${d.set ?? 'human'} ${d.engine} ${d.language} ${d.id}`;
  const diff = (label: string, a: Detail[], b: Detail[]) => {
    const old = new Set(a.map(key));
    const fresh = new Set(b.map(key));
    for (const d of b) if (!old.has(key(d))) console.log(`+ ${label} ${key(d)} | ${d.why}`);
    for (const d of a) if (!fresh.has(key(d))) console.log(`- ${label} ${key(d)} | ${d.why}`);
  };
  diff('missed', before.missed, now.missed);
  diff('flagged', before.flagged, now.flagged);
  diff('human', before.human.flagged, now.human.flagged);
}
