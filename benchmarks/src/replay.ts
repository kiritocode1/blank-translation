import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { checkTranslation, type Issue } from '../../packages/blank-translation/src/check/check.ts';
import { isShortLabel } from '../../packages/blank-translation/src/split.ts';
import { LANGUAGES, type Language, type Suite } from './case.ts';
import { runChecks } from './checks.ts';
import { loadReferences } from './references.ts';
import { asMessage, type CaseResult } from './runner.ts';

const USAGE = `Usage: pnpm --filter benchmarks replay [options]

Runs today's checker on the answers saved in a benchmark run, without a model, and prints a score as
JSON. Use it after a change to the checker to see how many accepted but wrong texts it now sends to
review, and how many correct ones. Every saved translation is scored again, whatever status the run
gave it, so a run saved with an older checker scores the same as one saved with none.

  --results <dir>      Saved results, with one folder per engine. Default: benchmarks/results.
  --suites <file>      Module that exports SUITES, for each case's context. Default: benchmarks/suites.
  --with <dir>         Also score another set: <dir>/suites.ts and <dir>/results. May be repeated.
                       "total" then adds up every set, and "sets" has each one.
  --human <n>          Also check n human translations per language from FLORES-200 and DGT. Any
                       name-lost issue on one is a false alarm. Downloads them on first use.
  --data-cache <dir>   Folder for FLORES-200 and DGT. Default: the one pnpm bench uses.
  --details            List every missed and every falsely flagged text.
  -h, --help           Show this text.`;

/** Translated texts of a run, split by whether a benchmark check failed, and what the checker does now. */
export type Score = {
  /** Texts with a failed check that the checker now sends to review or rejects. */
  wrongCaught: number;
  wrong: number;
  /** Texts with every check passed that the checker now sends to review or rejects. */
  rightFlagged: number;
  right: number;
  /** Accepted but wrong after the change: wrong texts still accepted over all texts still accepted. */
  acceptedButWrong: number;
};

type Detail = { engine: string; language: string; id: string; target: string; why: string };

/**
 * What `translateMessages` would save for this answer: the checker's verdict, with a short label sent
 * to review because the local models translate it without its context.
 */
export function replayStatus(
  c: Pick<CaseResult, 'source'> & { target: string },
  language: Language,
  context: string | undefined,
): { status: 'accepted' | 'review' | 'rejected'; issues: readonly Issue[] } {
  const { verdict, issues } = checkTranslation({
    source: c.source,
    target: c.target,
    locale: language,
    sourceLocale: 'en',
    ...(context ? { context } : {}),
  });
  if (verdict === 'reject') return { status: 'rejected', issues };
  return {
    status: verdict === 'accept' && !isShortLabel(c.source) ? 'accepted' : 'review',
    issues,
  };
}

const empty = (): Omit<Score, 'acceptedButWrong'> => ({
  wrongCaught: 0,
  wrong: 0,
  rightFlagged: 0,
  right: 0,
});

const finish = (s: Omit<Score, 'acceptedButWrong'>): Score => {
  const still = s.wrong + s.right - s.wrongCaught - s.rightFlagged;
  return { ...s, acceptedButWrong: still ? (s.wrong - s.wrongCaught) / still : 0 };
};

const describe = (issues: readonly Issue[]) =>
  issues.map((issue) => `${issue.code}: ${issue.detail}`).join('; ');

/** Scores every engine's saved answers in `resultsDir`, and all of them together. */
export async function replayResults(resultsDir: string, suites: readonly Suite[]) {
  const cases = new Map(
    suites.flatMap((suite) => suite.cases.map((c) => [`${suite.name}/${c.id}`, c])),
  );
  const engines: Record<string, Score> = {};
  const total = empty();
  const missed: Detail[] = [];
  const flagged: Detail[] = [];
  for (const engine of (await readdir(resultsDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && entry.name !== 'machines')
    .map((entry) => entry.name)
    .sort()) {
    const score = empty();
    for (const file of (await readdir(join(resultsDir, engine))).sort()) {
      if (!file.endsWith('.json')) continue;
      const saved = JSON.parse(await readFile(join(resultsDir, engine, file), 'utf8'));
      if (!saved.run) continue;
      const language: Language = saved.language;
      for (const c of saved.run.cases as CaseResult[]) {
        if (c.target === undefined) continue;
        const definition = cases.get(`${c.suite}/${c.id}`);
        const { status, issues } = replayStatus(
          { source: c.source, target: c.target },
          language,
          definition?.context,
        );
        // Today's checks, not the saved results, so a fix to a check counts without a new run.
        const checks = definition
          ? runChecks(definition.checks ?? [], c.source, c.target, language)
          : c.checks;
        const failed = checks.filter((check) => !check.pass);
        const detail = { engine, language, id: `${c.suite}/${c.id}`, target: c.target };
        if (failed.length) {
          score.wrong++;
          if (status !== 'accepted') score.wrongCaught++;
          else missed.push({ ...detail, why: failed.map((check) => check.check).join('; ') });
        } else {
          score.right++;
          if (status !== 'accepted') {
            score.rightFlagged++;
            flagged.push({ ...detail, why: describe(issues) });
          }
        }
      }
    }
    engines[engine] = finish(score);
    for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += score[key];
  }
  return { total: finish(total), engines, missed, flagged };
}

/** How many human translations get a `name-lost` issue. A person wrote each, so each is a false alarm. */
export async function replayHuman(sample: number, dataDir: string) {
  let pairs = 0;
  const flagged: Detail[] = [];
  for (const language of LANGUAGES) {
    for (const set of await loadReferences(language, sample, dataDir)) {
      for (const [i, { source, reference }] of set.pairs.entries()) {
        pairs++;
        const { issues } = checkTranslation({
          source: asMessage(source),
          target: asMessage(reference),
          locale: language,
          sourceLocale: 'en',
        });
        const lost = issues.filter((issue) => issue.code === 'name-lost');
        if (lost.length) {
          const id = `${set.name}/${i}`;
          flagged.push({ engine: 'human', language, id, target: reference, why: describe(lost) });
        }
      }
    }
  }
  return { pairs, flaggedCount: flagged.length, flaggedShare: flagged.length / pairs, flagged };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      results: { type: 'string' },
      suites: { type: 'string' },
      with: { type: 'string', multiple: true },
      human: { type: 'string' },
      'data-cache': { type: 'string' },
      details: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const resultsDir = values.results
    ? resolve(values.results)
    : fileURLToPath(new URL('../results/', import.meta.url));
  const suitesFile = values.suites
    ? pathToFileURL(resolve(values.suites)).href
    : new URL('../suites/index.ts', import.meta.url).href;
  const sets = [
    { name: values.results ?? 'benchmarks/results', resultsDir, suitesFile },
    ...(values.with ?? []).map((dir) => ({
      name: dir,
      resultsDir: resolve(dir, 'results'),
      suitesFile: pathToFileURL(resolve(dir, 'suites.ts')).href,
    })),
  ];
  const scored = [];
  for (const set of sets) {
    const { SUITES } = (await import(set.suitesFile)) as { SUITES?: readonly Suite[] };
    if (!SUITES) throw new Error(`${set.suitesFile} does not export SUITES`);
    scored.push({ name: set.name, ...(await replayResults(set.resultsDir, SUITES)) });
  }
  const [first] = scored;
  if (!first) throw new Error('nothing to score');
  const out: Record<string, unknown> =
    scored.length === 1
      ? { total: first.total, engines: first.engines }
      : {
          total: finish(
            scored.reduce(
              (sum, { total: t }) => ({
                wrongCaught: sum.wrongCaught + t.wrongCaught,
                wrong: sum.wrong + t.wrong,
                rightFlagged: sum.rightFlagged + t.rightFlagged,
                right: sum.right + t.right,
              }),
              empty(),
            ),
          ),
          sets: Object.fromEntries(
            scored.map((s) => [s.name, { total: s.total, engines: s.engines }]),
          ),
        };
  if (values.details)
    Object.assign(out, {
      missed: scored.flatMap((s) => s.missed.map((d) => ({ set: s.name, ...d }))),
      flagged: scored.flatMap((s) => s.flagged.map((d) => ({ set: s.name, ...d }))),
    });
  if (values.human !== undefined) {
    const sample = Number(values.human);
    if (!Number.isInteger(sample) || sample < 1)
      throw new Error(`--human must be a whole number above 0, not "${values.human}"`);
    const dataDir = values['data-cache'] ?? defaultDataCache();
    const human = await replayHuman(sample, dataDir);
    out.human = values.details
      ? human
      : { pairs: human.pairs, flaggedCount: human.flaggedCount, flaggedShare: human.flaggedShare };
  }
  console.log(JSON.stringify(out, null, 2));
}

/** The data cache of `pnpm bench`. */
function defaultDataCache(): string {
  const base =
    process.env.XDG_CACHE_HOME ??
    (process.platform === 'win32'
      ? (process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'))
      : process.platform === 'darwin'
        ? join(homedir(), 'Library', 'Caches')
        : join(homedir(), '.cache'));
  return join(base, 'blank-translation', 'bench');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
