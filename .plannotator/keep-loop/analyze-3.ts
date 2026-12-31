// Round 3 scratch analysis: for the three development sets, list each accepted text with its source,
// failed benchmark checks and the name-lost issues the current rule reports. Development data only.
// Usage: node .plannotator/keep-loop/analyze-3.ts > /tmp/a3.json
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Suite } from '../../benchmarks/src/case.ts';
import { replayStatus } from '../../benchmarks/src/replay.ts';

const sets = [
  { name: 'dev', results: 'benchmarks/results', suites: '../../benchmarks/suites/index.ts' },
  {
    name: 'set-1',
    results: 'benchmarks/keep/set-1/results',
    suites: '../../benchmarks/keep/set-1/suites.ts',
  },
  {
    name: 'set-2',
    results: 'benchmarks/keep/set-2/results',
    suites: '../../benchmarks/keep/set-2/suites.ts',
  },
];
const rows = [];
for (const set of sets) {
  const { SUITES } = (await import(set.suites)) as { SUITES: Suite[] };
  const contexts = new Map(
    SUITES.flatMap((s) => s.cases.map((c) => [`${s.name}/${c.id}`, c.context])),
  );
  for (const engine of await readdir(set.results)) {
    if (engine === 'machines' || engine.includes('.')) continue;
    for (const file of await readdir(join(set.results, engine))) {
      if (!file.endsWith('.json')) continue;
      const saved = JSON.parse(await readFile(join(set.results, engine, file), 'utf8'));
      if (!saved.run) continue;
      for (const c of saved.run.cases) {
        if (c.target === undefined) continue;
        const { status, issues } = replayStatus(
          c,
          saved.language,
          contexts.get(`${c.suite}/${c.id}`),
        );
        const failed = c.checks
          .filter((k: { pass: boolean }) => !k.pass)
          .map((k: { check: string; detail?: string }) => `${k.check}${k.detail ? ` ${k.detail}` : ''}`);
        rows.push({
          set: set.name,
          engine,
          language: saved.language,
          id: `${c.suite}/${c.id}`,
          source: typeof c.source === 'string' ? c.source : JSON.stringify(c.source),
          target: c.target,
          wrong: failed.length > 0,
          failed,
          status,
          lost: issues.filter((i) => i.code === 'name-lost').map((i) => i.detail),
        });
      }
    }
  }
}
console.log(JSON.stringify(rows, null, 1));
