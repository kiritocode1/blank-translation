import { printMessage } from '../../packages/blank-translation/src/message.ts';
import {
  type Model,
  type ReadyModel,
  readModels,
} from '../../packages/blank-translation/src/model.ts';
import { translateMessages } from '../../packages/blank-translation/src/translate.ts';
import type { Language, Suite } from './case.ts';
import { type CheckResult, plain, runChecks } from './checks.ts';
import { chrF } from './chrf.ts';
import type { Sentence } from './meaning.ts';
import type { ReferenceSet } from './references.ts';

/**
 * What happened to one text. `left-out`: the model did not take it, so in an app it goes to the next
 * model in the list or waits for a person. `rejected`: the checker refused every answer.
 */
export type Status = 'accepted' | 'review' | 'rejected' | 'left-out' | 'error';

export type CaseResult = {
  readonly suite: string;
  readonly id: string;
  readonly source: string;
  readonly status: Status;
  readonly target?: string;
  readonly issues: readonly string[];
  readonly checks: readonly CheckResult[];
};

/** Time and work for one part of the run. CPU time counts every thread, so it can exceed the wall time. */
export type Usage = {
  readonly wallSeconds: number;
  readonly cpuSeconds: number;
  /** Characters of English the model translated. */
  readonly characters: number;
  readonly messages: number;
};

export type ReferenceResult = {
  readonly name: ReferenceSet['name'];
  readonly sentences: number;
  readonly chrF: number;
  /** Share of the sentences the checker accepted or sent to review. */
  readonly passed: number;
  readonly usage: Usage;
};

export type LanguageRun = {
  readonly language: Language;
  /** Loading the model and translating one short sentence. */
  readonly load: Usage;
  readonly suites: Usage;
  readonly cases: readonly CaseResult[];
  readonly references: readonly ReferenceResult[];
};

/** Runs every suite and reference set for one language through the library's own translate step. */
export async function runLanguage(options: {
  readonly language: Language;
  readonly model: Model;
  readonly suites: readonly Suite[];
  readonly references: readonly ReferenceSet[];
  /** Gets each reference set's sentences with the model's answers, for the meaning score. */
  readonly onSentences?: (name: ReferenceSet['name'], sentences: Sentence[]) => void;
}): Promise<LanguageRun> {
  const { language, suites } = options;
  const meter = metered(options.model);
  const to = language;

  const load = await measure(meter, () =>
    meter.model.ask(
      { from: 'en', to, messages: [{ id: 'warm-up', source: 'Hello, world.' }] },
      false,
    ),
  );

  const messages = suites.flatMap((suite) =>
    suite.cases.map((c) => ({
      id: `${suite.name}/${c.id}`,
      source: c.source,
      ...(c.context ? { context: c.context } : {}),
    })),
  );
  let results: Awaited<ReturnType<typeof translateMessages>> = [];
  const suiteUsage = await measure(meter, async () => {
    results = await translateMessages({ models: [meter.model], from: 'en', to, messages });
  });
  const byId = new Map(results.map((result) => [result.id, result]));
  const cases = suites.flatMap((suite) =>
    suite.cases.map((c): CaseResult => {
      const result = byId.get(`${suite.name}/${c.id}`);
      const base = { suite: suite.name, id: c.id, source: c.source };
      if (!result) return { ...base, status: 'error', issues: ['no result'], checks: [] };
      const issues = result.issues.map(
        (issue) => `${issue.severity} ${issue.code}: ${issue.detail}`,
      );
      if (result.status === 'failed') {
        const status: Status =
          result.reason === 'the model gave no answer'
            ? 'left-out'
            : result.reason === 'every answer was rejected'
              ? 'rejected'
              : 'error';
        const target = meter.answers.get(result.id);
        return {
          ...base,
          status,
          ...(target === undefined ? {} : { target }),
          issues: status === 'error' ? [result.reason, ...issues] : issues,
          checks: target === undefined ? [] : runChecks(c.checks ?? [], c.source, target, language),
        };
      }
      return {
        ...base,
        status: result.status,
        target: result.target,
        issues,
        checks: runChecks(c.checks ?? [], c.source, result.target, language),
      };
    }),
  );

  const references: ReferenceResult[] = [];
  for (const set of options.references) {
    const messages = set.pairs.map(({ source }, i) => ({
      id: `${set.name}-${i}`,
      source: asMessage(source),
    }));
    let done: Awaited<ReturnType<typeof translateMessages>> = [];
    const usage = await measure(meter, async () => {
      done = await translateMessages({ models: [meter.model], from: 'en', to, messages });
    });
    const hypotheses = messages.map(({ id }) => plain(meter.answers.get(id) ?? ''));
    options.onSentences?.(
      set.name,
      set.pairs.map(({ source, reference }, i) => ({
        source,
        reference,
        hypothesis: hypotheses[i] ?? '',
      })),
    );
    references.push({
      name: set.name,
      sentences: set.pairs.length,
      chrF: chrF(
        hypotheses,
        set.pairs.map(({ reference }) => reference),
      ),
      passed: done.filter((r) => r.status !== 'failed').length / Math.max(1, done.length),
      usage,
    });
  }
  return { language, load, suites: suiteUsage, cases, references };
}

type Meter = {
  readonly model: ReadyModel;
  /** The last answer for each id, also when the checker rejected it. */
  readonly answers: Map<string, string>;
  characters: number;
  messages: number;
};

/** Wraps a model to keep its raw answers and count the text it translated. */
function metered(model: Model): Meter {
  const [ready] = readModels(model);
  if (!ready) throw new Error('no model');
  const meter: Meter = {
    answers: new Map(),
    characters: 0,
    messages: 0,
    model: {
      ...ready,
      ask: async (request, hasFallback) => {
        const answers = await ready.ask(request, hasFallback);
        for (const message of request.messages) {
          const answer = answers[message.id];
          if (typeof answer !== 'string') continue;
          meter.answers.set(message.id, answer);
          meter.characters += plain(message.source).length;
          meter.messages++;
        }
        return answers;
      },
    },
  };
  return meter;
}

async function measure(meter: Meter, work: () => Promise<unknown>): Promise<Usage> {
  const characters = meter.characters;
  const messages = meter.messages;
  const cpu = process.cpuUsage();
  const start = performance.now();
  await work();
  const used = process.cpuUsage(cpu);
  return {
    wallSeconds: (performance.now() - start) / 1000,
    cpuSeconds: (used.user + used.system) / 1e6,
    characters: meter.characters - characters,
    messages: meter.messages - messages,
  };
}

/** Plain text as a message, quoted by the library's own printer, so it reads back as the same text. */
export function asMessage(text: string): string {
  return printMessage([{ type: 'text', value: text }]);
}
