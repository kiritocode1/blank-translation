// Round 2 scratch: dump the human translation pairs replay checks, read from a scratch copy in
// /tmp/bt-data (downloaded fresh, not the shared cache). Usage: node .plannotator/keep-loop/human-2.ts
import { LANGUAGES } from '../../benchmarks/src/case.ts';
import { loadReferences } from '../../benchmarks/src/references.ts';
const out = [];
for (const language of LANGUAGES)
  for (const set of await loadReferences(language, 100, '/tmp/bt-data'))
    for (const [i, p] of set.pairs.entries()) out.push({ language, id: `${set.name}/${i}`, ...p });
console.log(JSON.stringify(out));
