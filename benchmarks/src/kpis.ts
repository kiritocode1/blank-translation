import type { ResultFile } from './report.ts';
import type { Usage } from './runner.ts';

/**
 * The bars a language must pass to ship without review. Set on 2026-12-28. The two meaning bars are
 * provisional: no human ratings set them, so they are checked against the first run's numbers.
 */
export const BARS = {
  /** Accepted texts with a failed check, as a share of accepted texts: under 2%. */
  wrong: 0.02,
  /** Mean meaning score of the model over that of the human translations: at least 0.97. */
  kept: 0.97,
  /** Reference sentences whose meaning was lost: under 5%. */
  lost: 0.05,
  /** From this share of lost sentences on, the engine cannot be used for the language. */
  unsupported: 0.2,
  /** The build step's default time limit in seconds, `timeLimit` in the library's build.ts. */
  build: 120,
} as const;

/** A typical change to an app: 20 new messages of 40 characters, in 10 languages. Assumed, not measured. */
export const CHANGE = { messages: 20, characters: 40, languages: 10 } as const;

/** Engines with one model for every language, which loads once per run. Opus-MT loads one per language. */
const ONE_MODEL = new Set(['nllb']);

export type Tier = 'ships alone' | 'needs review' | 'not supported';

export type Verdict = {
  readonly tier: Tier;
  readonly accepted: number;
  /** Accepted texts with a failed check. */
  readonly wrong: number;
  /** All reference sets together: the model's mean meaning score over the human translations'. */
  readonly kept?: number;
  /** Share of reference sentences whose meaning was lost. */
  readonly lost?: number;
  /** The bars the language misses, in words. Empty for "ships alone". */
  readonly misses: readonly string[];
};

/** The tier of one engine and language, and why. */
export function verdict(file: ResultFile): Verdict {
  if (!file.run) {
    return {
      tier: 'not supported',
      accepted: 0,
      wrong: 0,
      misses: [file.unavailable?.split(':')[0] ?? 'no result'],
    };
  }
  const accepted = file.run.cases.filter((c) => c.status === 'accepted');
  const wrong = accepted.filter((c) => c.checks.some((check) => !check.pass)).length;
  const misses: string[] = [];
  if (!accepted.length) misses.push('no text accepted');
  else if (wrong / accepted.length >= BARS.wrong) {
    misses.push(`${percent(wrong / accepted.length)} accepted but wrong`);
  }

  const meaning = file.meaning ?? [];
  const sentences = meaning.reduce((n, m) => n + m.sentences, 0);
  if (!sentences) {
    misses.push(
      file.meaningUnavailable
        ? `meaning not measured: ${file.meaningUnavailable}`
        : 'meaning not measured',
    );
    return { tier: 'needs review', accepted: accepted.length, wrong, misses };
  }
  const human = meaning.reduce((sum, m) => sum + m.human * m.sentences, 0);
  const model = meaning.reduce((sum, m) => sum + m.model * m.sentences, 0);
  const kept = human ? model / human : 0;
  const lost = meaning.reduce((n, m) => n + m.lost, 0) / sentences;
  if (kept < BARS.kept) misses.push(`meaning kept ${kept.toFixed(3)}`);
  if (lost >= BARS.lost) misses.push(`${percent(lost)} of meaning lost`);
  const tier: Tier =
    lost >= BARS.unsupported ? 'not supported' : misses.length ? 'needs review' : 'ships alone';
  return { tier, accepted: accepted.length, wrong, kept, lost, misses };
}

/** What one engine costs on one machine, from its languages' reference sentences. */
export type Rates = {
  /** Mean seconds to load the model and translate one short sentence. */
  readonly load: number;
  /** Mean wall seconds per 1,000 characters, after loading. */
  readonly wall: number;
  /** Mean CPU seconds per 1,000 characters, counting every thread. */
  readonly cpu: number;
  /** The largest peak memory of any language, in MB. */
  readonly peakMB: number;
  readonly languages: number;
};

/** The engine's rates over the files that measured any reference sentences. */
export function engineRates(files: readonly ResultFile[]): Rates | undefined {
  const measured = files.flatMap((file) => {
    const rate = file.run && perThousand(file.run.references.map((r) => r.usage));
    return file.run && rate ? [{ file, run: file.run, rate }] : [];
  });
  if (!measured.length) return undefined;
  const mean = (pick: (m: (typeof measured)[number]) => number) =>
    measured.reduce((sum, m) => sum + pick(m), 0) / measured.length;
  return {
    load: mean((m) => m.run.load.wallSeconds),
    wall: mean((m) => m.rate.wall),
    cpu: mean((m) => m.rate.cpu),
    peakMB: Math.max(...measured.map((m) => m.file.peakMemoryMB ?? 0)),
    languages: measured.length,
  };
}

/**
 * Wall seconds for the typical change. A local model translates one batch at a time across all
 * languages (model-client.ts), so the languages add up.
 */
export function changeSeconds(engine: string, rates: Rates): number {
  const loads = ONE_MODEL.has(engine) ? rates.load : rates.load * CHANGE.languages;
  const thousands = (CHANGE.messages * CHANGE.characters) / 1000;
  return loads + thousands * rates.wall * CHANGE.languages;
}

/** Wall and CPU seconds per 1,000 characters, or nothing when no characters were translated. */
export function perThousand(usages: readonly Usage[]): { wall: number; cpu: number } | undefined {
  const characters = usages.reduce((sum, u) => sum + u.characters, 0);
  if (!characters) return undefined;
  const wall = usages.reduce((sum, u) => sum + u.wallSeconds, 0);
  const cpu = usages.reduce((sum, u) => sum + u.cpuSeconds, 0);
  return { wall: (wall * 1000) / characters, cpu: (cpu * 1000) / characters };
}

export const percent = (share: number) => `${(100 * share).toFixed(share < 0.1 ? 1 : 0)}%`;
