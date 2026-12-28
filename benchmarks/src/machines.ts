import { engineRates, type Rates } from './kpis.ts';
import type { ResultFile } from './report.ts';

/**
 * One machine's measured rates per engine. `pnpm bench` writes it as `machine.json` next to the report.
 * A summary from another machine, such as the manual GitHub Actions run, goes in `results/machines/`
 * to appear in the machine table. It holds no sentences, only numbers.
 */
export type MachineSummary = {
  readonly name: string;
  readonly machine: string;
  readonly date: string;
  readonly cores: number;
  readonly memoryGB: number;
  readonly engines: Readonly<Record<string, Rates>>;
};

/** A machine with no measurement. Its rates are projected from a measured machine. */
export type MachineSpec = {
  readonly name: string;
  readonly cores: number;
  readonly memoryGB: number;
  readonly source: string;
};

export const SPECS: readonly MachineSpec[] = [
  { name: 'Laptop, 4 cores, 8 GB', cores: 4, memoryGB: 8, source: 'assumed low-end laptop' },
  {
    name: 'GitHub Actions ubuntu-latest',
    cores: 4,
    memoryGB: 16,
    source:
      'https://docs.github.com/en/actions/reference/runners/github-hosted-runners (public repositories, read 2026-12-28)',
  },
  {
    name: 'Vercel Basic build (Hobby)',
    cores: 2,
    memoryGB: 8,
    source: 'https://vercel.com/docs/builds/managing-builds (read 2026-12-28)',
  },
  {
    name: 'Vercel Standard build',
    cores: 4,
    memoryGB: 8,
    source: 'https://vercel.com/docs/builds/managing-builds (read 2026-12-28)',
  },
];

/** The summary of the machine that wrote these files, or nothing when none measured a rate. */
export function summarize(files: readonly ResultFile[], name?: string): MachineSummary | undefined {
  const [first] = files;
  if (!first) return undefined;
  const engines: Record<string, Rates> = {};
  for (const engine of new Set(files.map((f) => f.engine))) {
    const rates = engineRates(files.filter((f) => f.engine === engine));
    if (rates) engines[engine] = rates;
  }
  if (!Object.keys(engines).length) return undefined;
  const size = /(\d+) cores, (\d+) GB/.exec(first.machine);
  return {
    name: name ?? first.machine.split(',')[0] ?? first.machine,
    machine: first.machine,
    date: [...files.map((f) => f.date)].sort().at(-1) ?? first.date,
    cores: Number(size?.[1] ?? 0),
    memoryGB: Number(size?.[2] ?? 0),
    engines,
  };
}

/**
 * Rates on `spec`, assuming each core is as fast as on the measured machine. The measured machine kept
 * `cpu / wall` cores busy on average; a machine with fewer cores keeps all of its own busy.
 */
export function project(rates: Rates, spec: MachineSpec): Rates {
  const busy = rates.cpu / rates.wall;
  const slower = busy / Math.min(spec.cores, busy);
  return { ...rates, load: rates.load * slower, wall: rates.wall * slower };
}

/** The model fits when its peak takes at most half the memory: the bundler and an editor run too. */
export const fits = (rates: Rates, memoryGB: number) => rates.peakMB <= (memoryGB * 1024) / 2;
