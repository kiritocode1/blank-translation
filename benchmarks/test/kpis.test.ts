import { describe, expect, it } from 'vitest';
import { BARS, changeSeconds, type Rates, verdict } from '../src/kpis.ts';
import { fits, type MachineSummary, project, SPECS } from '../src/machines.ts';
import { denseLayer, type Embed, type MeaningResult, scoreMeaning } from '../src/meaning.ts';
import { type ResultFile, renderReport } from '../src/report.ts';
import type { CaseResult, LanguageRun, Usage } from '../src/runner.ts';

// Stands in for LaBSE: each text has a fixed unit vector, so similarities are exact.
const vectors: Record<string, number[]> = {
  hello: [1, 0],
  hallo: [0.9, Math.sqrt(1 - 0.81)],
  servus: [0.85, Math.sqrt(1 - 0.85 ** 2)],
  tschüss: [0.7, Math.sqrt(1 - 0.49)],
};
const seen: string[] = [];
const embed: Embed = async (texts) => {
  seen.push(...texts);
  return texts.map((t) => vectors[t] ?? [0, 1]);
};

describe('denseLayer', () => {
  it('applies tanh(W·x + b) row by row, then scales to length 1', () => {
    // Row 0 reads x[1], row 1 reads x[0] plus a bias.
    const layer = denseLayer([0, 1, 1, 0], [0, 0.5], 2);
    const [a = 0, b = 0] = layer([2, 1]);
    const raw = [Math.tanh(1), Math.tanh(2.5)];
    expect(a).toBeCloseTo((raw[0] ?? 0) / Math.hypot(...raw), 10);
    expect(b).toBeCloseTo((raw[1] ?? 0) / Math.hypot(...raw), 10);
  });
});

describe('scoreMeaning', () => {
  it('compares each translation with the human one of the same sentence', async () => {
    seen.length = 0;
    const result = await scoreMeaning(
      'flores',
      [
        { source: 'hello', reference: 'hallo', hypothesis: 'servus' }, // 0.85 against 0.9: kept
        { source: 'hello', reference: 'hallo', hypothesis: 'tschüss' }, // 0.7 against 0.9: lost
        { source: 'hello', reference: 'hallo', hypothesis: ' ' }, // no answer: 0, lost
      ],
      embed,
    );
    expect(result.sentences).toBe(3);
    expect(result.human).toBeCloseTo(0.9, 10);
    expect(result.model).toBeCloseTo((0.85 + 0.7 + 0) / 3, 10);
    expect(result.lost).toBe(2);
    // An empty answer is never embedded.
    expect(seen).not.toContain(' ');
  });
});

const usage = (characters: number, wallSeconds: number, cpuSeconds: number): Usage => ({
  wallSeconds,
  cpuSeconds,
  characters,
  messages: 1,
});

/** A run with `accepted` accepted cases, `wrong` of them with a failed check. */
function run(accepted: number, wrong: number): LanguageRun {
  const cases: CaseResult[] = Array.from({ length: accepted }, (_, i) => ({
    suite: 'business',
    id: `case-${i}`,
    source: 'x',
    status: 'accepted',
    target: 'y',
    issues: [],
    checks: [{ check: 'keep x', pass: i >= wrong }],
  }));
  return {
    language: 'de',
    load: usage(13, 2, 4),
    suites: usage(0, 0, 0),
    cases,
    references: [
      { name: 'flores', sentences: 50, chrF: 60, passed: 1, usage: usage(1000, 25, 90) },
    ],
  };
}

const meaning = (model: number, lost: number): MeaningResult[] => [
  { name: 'flores', sentences: 100, model, human: 0.9, lost, seconds: 1 },
];

const file = (extra: Partial<ResultFile>): ResultFile => ({
  engine: 'nllb',
  model: 'Xenova/nllb-200-distilled-600M',
  language: 'de',
  date: '2026-12-28',
  machine: 'Apple M2, 8 cores, 16 GB, Darwin 27.0.0, Node 24.19.0',
  sample: 50,
  peakMemoryMB: 4677,
  ...extra,
});

describe('verdict', () => {
  it('ships a language that passes every bar', () => {
    const v = verdict(file({ run: run(100, 1), meaning: meaning(0.89, 4) }));
    expect(v).toMatchObject({ tier: 'ships alone', wrong: 1, accepted: 100, misses: [] });
    expect(v.kept).toBeCloseTo(0.89 / 0.9, 10);
    expect(v.lost).toBe(0.04);
  });

  it('sends a language to review at the bars, not only above them', () => {
    const v = verdict(file({ run: run(50, 1), meaning: meaning(0.9 * BARS.kept - 0.001, 5) }));
    expect(v.tier).toBe('needs review');
    expect(v.misses).toEqual([
      '2.0% accepted but wrong',
      'meaning kept 0.969',
      '5.0% of meaning lost',
    ]);
  });

  it('never ships a language whose meaning was not measured', () => {
    const v = verdict(file({ run: run(100, 0), meaningUnavailable: 'download failed' }));
    expect(v.tier).toBe('needs review');
    expect(v.misses).toEqual(['meaning not measured: download failed']);
  });

  it('does not support a language that lost the meaning of a fifth of its sentences', () => {
    expect(verdict(file({ run: run(100, 0), meaning: meaning(0.85, 20) })).tier).toBe(
      'not supported',
    );
    expect(verdict(file({ unavailable: 'Opus-MT has no model: 404' }))).toMatchObject({
      tier: 'not supported',
      misses: ['Opus-MT has no model'],
    });
  });
});

describe('speed and machines', () => {
  const rates: Rates = { load: 2, wall: 25, cpu: 90, peakMB: 4677, languages: 10 };

  it('loads NLLB once for a change, and Opus-MT once per language', () => {
    // 20 messages of 40 characters in 10 languages: 8 thousand characters.
    expect(changeSeconds('nllb', rates)).toBeCloseTo(2 + 8 * 25, 10);
    expect(changeSeconds('opus-mt', { ...rates, load: 1, wall: 2.5 })).toBeCloseTo(
      10 + 8 * 2.5,
      10,
    );
  });

  it('projects a machine with fewer cores, and counts half its memory', () => {
    const [laptop, , basic] = SPECS;
    if (!laptop || !basic) throw new Error('missing spec');
    // The measured machine kept 3.6 cores busy. Four cores keep the same pace; two take 1.8 times as long.
    expect(project(rates, laptop).wall).toBeCloseTo(25, 10);
    expect(project(rates, basic)).toMatchObject({ wall: 45, load: 3.6 });
    expect(fits(rates, 8)).toBe(false);
    expect(fits(rates, 16)).toBe(true);
  });

  it('puts the scorecard and the machine table first, with another machine measured', () => {
    const github: MachineSummary = {
      name: 'GitHub Actions ubuntu-latest',
      machine: 'AMD EPYC, 4 cores, 16 GB, Linux',
      date: '2026-12-29',
      cores: 4,
      memoryGB: 16,
      engines: { nllb: { ...rates, wall: 40 } },
    };
    const report = renderReport(
      [
        file({ run: run(100, 1), meaning: meaning(0.89, 4) }),
        file({ language: 'ko', unavailable: 'no model' }),
      ],
      [github],
    );
    expect(report.indexOf('## Scorecard')).toBeLessThan(report.indexOf('## nllb'));
    expect(report).toContain('| de | ships alone | 1 of 100 | 0.989 | 4.0% (4/100) |  |');
    expect(report).toContain('| ko | not supported |');
    // Measured machines come first, and a measured machine replaces its projection.
    expect(report).toMatch(
      /\| Apple M2 \| measured 2026-12-28 \| yes \(4\.6 of 16 GB\) \| too slow, 202 s \|/,
    );
    expect(report).toContain('| GitHub Actions ubuntu-latest | measured 2026-12-29 |');
    expect(report).not.toContain('GitHub Actions ubuntu-latest | projected');
    expect(report).toContain(
      '| Vercel Basic build (Hobby) | projected from Apple M2 | no (4.6 of 8 GB) |',
    );
    expect(report).toContain('### What a first full translation costs');
    expect(report).toContain('| Claude Haiku 5.5 |');
  });
});
