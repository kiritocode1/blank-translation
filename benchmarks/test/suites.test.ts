import { describe, expect, it } from 'vitest';
import { checkTranslation } from '../../packages/blank-translation/src/check/check.ts';
import { sentenceModel } from '../../packages/blank-translation/test/sentences.ts';
import { plain } from '../src/checks.ts';
import { chrF } from '../src/chrf.ts';
import { type ResultFile, renderReport } from '../src/report.ts';
import { asMessage, runLanguage } from '../src/runner.ts';
import { SUITES } from '../suites/index.ts';

const cases = SUITES.flatMap((suite) => suite.cases.map((c) => ({ suite: suite.name, ...c })));

describe('suites', () => {
  it('have unique names and ids', () => {
    expect(new Set(SUITES.map((s) => s.name)).size).toBe(SUITES.length);
    for (const suite of SUITES) {
      expect(new Set(suite.cases.map((c) => c.id)).size, suite.name).toBe(suite.cases.length);
    }
  });

  it.each(cases.map((c) => [`${c.suite}/${c.id}`, c] as const))('%s is a valid message', (_, c) => {
    // Throws for a malformed source. The source copied back is not a translation, but it is well formed.
    expect(() =>
      checkTranslation({ source: c.source, target: c.source, locale: 'de' }),
    ).not.toThrow();
  });

  it.each(cases.map((c) => [`${c.suite}/${c.id}`, c] as const))(
    '%s checks what its source has',
    (_, c) => {
      for (const check of c.checks ?? []) {
        if (check.kind === 'keep') expect(c.source).toContain(check.text);
        if (check.kind === 'digits') expect(plain(c.source)).toMatch(/\d/);
      }
    },
  );
});

describe('a run', () => {
  // Stands in for a model: "translates" each sentence by wrapping it, so the checker sees a changed text.
  const model = sentenceModel(async (sentences) => sentences.map((s) => `«${s}»`), 'computer');

  it('gives every case a result and renders a report', async () => {
    const answers: Record<string, string[]> = {};
    const run = await runLanguage({
      onSentences: (name, sentences) => {
        answers[name] = sentences.map((s) => s.hypothesis);
      },
      language: 'de',
      model,
      suites: SUITES,
      references: [
        {
          name: 'flores',
          pairs: [
            { source: 'The {cat} sat.', reference: '«The {cat} sat.»' },
            { source: "It's 30 km.", reference: 'Es sind 30 km.' },
          ],
        },
      ],
    });
    expect(run.cases).toHaveLength(cases.length);
    expect(run.cases.filter((c) => c.status === 'error')).toEqual([]);
    // Words inside tags make the sentence translator leave the text out.
    expect(run.cases.find((c) => c.id === 'consent-checkbox')?.status).toBe('left-out');
    // The wrapped source keeps every number and every kept text.
    expect(
      run.cases
        .flatMap((c) => c.checks)
        .filter((c) => c.check.startsWith('keep') || c.check.startsWith('digits'))
        .every((c) => c.pass),
    ).toBe(true);

    const [flores] = run.references;
    expect(flores?.sentences).toBe(2);
    // The braces were escaped for the model, and chrF reads the answers back as plain text.
    const references = ['«The {cat} sat.»', 'Es sind 30 km.'];
    expect(flores?.chrF).toBeCloseTo(chrF(['«The {cat} sat.»', "«It's 30 km.»"], references), 10);
    expect(flores?.usage.characters).toBe('The {cat} sat.'.length + "It's 30 km.".length);
    // The meaning step gets the answers as plain text, in the order of the reference sentences.
    expect(answers).toEqual({ flores: ['«The {cat} sat.»', "«It's 30 km.»"] });

    const file: ResultFile = {
      engine: 'stand-in',
      model: 'test/stand-in-de',
      language: 'de',
      date: '2026-12-27',
      machine: 'test machine',
      sample: 2,
      run,
    };
    const { run: _run, ...base } = file;
    const missing: ResultFile = { ...base, language: 'ko', unavailable: 'no model' };
    const report = renderReport([file, missing]);
    expect(report).toContain('## stand-in');
    expect(report).toContain('| ko | no model |');
    expect(report).toContain('### Cost');
    expect(report).toContain('### Checks passed by suite');

    // Without reference sentences there is no rate, so the projection says so instead of 0 s.
    const unmeasured = renderReport([{ ...file, sample: 0, run: { ...run, references: [] } }]);
    expect(unmeasured).toContain('no rate to project');
    expect(unmeasured).not.toContain('| 300 |');
  });
});

describe('asMessage', () => {
  it('makes plain text a message that reads back the same', () => {
    for (const text of ["It's {not} a <x0>tag</x0>, x < y, or #", '{}', '{{', "'{'"]) {
      expect(plain(asMessage(text))).toBe(text);
    }
  });
});
