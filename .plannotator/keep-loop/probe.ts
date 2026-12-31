// Probe for the keep-loop plan: replays saved benchmark answers through one naive "keep" rule.
// Run from the repo root: node .plannotator/keep-loop/probe.ts
import { readdirSync, readFileSync } from 'node:fs';
import { plain } from '../../benchmarks/src/checks.ts';

type Case = {
  suite: string;
  id: string;
  source: string;
  status: string;
  target?: string;
  checks: { check: string; pass: boolean }[];
};

/** Words in the source that a naive rule says must reach the translation unchanged. */
function mustKeep(source: string): string[] {
  const text = plain(source);
  const found = new Set<string>();
  for (const [, quoted] of text.matchAll(/"([^"]+)"/g)) if (quoted) found.add(quoted);
  for (const [token] of text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}._@/+-]*[\p{L}\p{N}_]/gu)) {
    const codeLike = /[._@/+]/.test(token) && /\p{L}/u.test(token);
    const mixedCase = /\p{Ll}\p{Lu}/u.test(token);
    if (codeLike || mixedCase) found.add(token);
  }
  // Capitalised runs that do not start a sentence, such as "Apple Pay" or "Notion".
  for (const match of text.matchAll(/(?<![.!?]\s|^)\b\p{Lu}[\p{L}]+(?:\s\p{Lu}[\p{L}]+)*/gu)) {
    found.add(match[0]);
  }
  return [...found];
}

const tally = { wrongCaught: 0, wrong: 0, rightFlagged: 0, right: 0 };
const flaggedRight = new Map<string, number>();
for (const engine of ['nllb', 'opus-mt']) {
  const dir = `benchmarks/results/${engine}`;
  for (const file of readdirSync(dir)) {
    const run = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')).run;
    if (!run) continue;
    for (const c of run.cases as Case[]) {
      if (c.status !== 'accepted' || c.target === undefined) continue;
      const target = c.target.normalize('NFC');
      const lost = mustKeep(c.source).filter((word) => !target.includes(word));
      const wrong = c.checks.some((check) => !check.pass);
      if (wrong) {
        tally.wrong++;
        if (lost.length) tally.wrongCaught++;
      } else {
        tally.right++;
        if (lost.length) {
          tally.rightFlagged++;
          for (const word of lost) flaggedRight.set(word, (flaggedRight.get(word) ?? 0) + 1);
        }
      }
    }
  }
}

console.log(
  `accepted but wrong caught: ${tally.wrongCaught} of ${tally.wrong}\n` +
    `correct translations sent to review: ${tally.rightFlagged} of ${tally.right}`,
);
console.log('words that sent a correct translation to review:');
for (const [word, n] of [...flaggedRight].sort((a, b) => b[1] - a[1]).slice(0, 15))
  console.log(`  ${n}  ${word}`);
