import { describe, expect, test } from 'vitest';
import { type Checked, MAX_ROUNDS, nextStep, type Reply, type Turn } from '../src/next-step.ts';

const good: Checked = { target: 'gut', issues: [] };
const doubtful: Checked = {
  target: 'na ja',
  issues: [{ severity: 'review', code: 'unchanged', detail: 'same' }],
};
const noWord: Checked = {
  target: 'ohne Wort',
  issues: [{ severity: 'review', code: 'term-missing', detail: 'word' }],
};
const wrong: Checked = {
  target: 'falsch',
  issues: [{ severity: 'reject', code: 'variable-lost', detail: 'name' }],
};
const failed = (reason: string, issues = wrong.issues) => ({
  go: 'end',
  ending: { status: 'failed', reason, issues },
});
const saved = (status: string, answer: Checked) => ({ go: 'end', ending: { status, ...answer } });
const noAnswer = failed('the model gave no answer', []);
const LAST = MAX_ROUNDS;

describe('the first answer', () => {
  test.each<[string, Reply, Turn['after'], number, unknown]>([
    ['good', good, 'nobody', 1, saved('accepted', good)],
    ['good, with another model', good, 'model', 1, saved('accepted', good)],
    ['doubtful is not asked again', doubtful, 'model', 1, saved('review', doubtful)],
    ['wrong', wrong, 'nobody', 1, { go: 'again', rejected: wrong }],
    ['wrong, last round', wrong, 'nobody', LAST, failed('every answer was rejected')],
    ['wrong, last round, a model left', wrong, 'model', LAST, { go: 'pass', rejected: wrong }],
    [
      'wrong, last round, a later run',
      wrong,
      'later-run',
      LAST,
      failed('every answer was rejected'),
    ],
    ['without its word', noWord, 'nobody', 1, { go: 'again', rejected: noWord, usable: noWord }],
    ['without its word, last round', noWord, 'nobody', LAST, saved('review', noWord)],
    [
      'without its word, a model left',
      noWord,
      'model',
      LAST,
      { go: 'pass', rejected: noWord, usable: noWord },
    ],
    [
      'without its word, a later run',
      noWord,
      'later-run',
      LAST,
      failed('every answer was rejected', noWord.issues),
    ],
    ['none', 'none', 'nobody', 1, { go: 'again' }],
    ['none, last round', 'none', 'nobody', LAST, noAnswer],
    ['none, a model left', 'none', 'model', 1, { go: 'pass' }],
    ['none, a later run', 'none', 'later-run', 1, noAnswer],
    ['an error', { error: 'busy' }, 'nobody', 1, failed('the model call failed: busy', [])],
    ['an error, a model left', { error: 'busy' }, 'model', 1, { go: 'pass' }],
  ])('%s', (_, reply, after, round, step) => {
    expect(nextStep(reply, { round, after })).toEqual(step);
  });
});

describe('after an answer that was rejected', () => {
  test.each<[string, Reply, Turn['after'], number, unknown]>([
    ['none, last round', 'none', 'nobody', LAST, failed('every answer was rejected')],
    ['none', 'none', 'nobody', 1, { go: 'again', rejected: wrong }],
    [
      'an error keeps the issues',
      { error: 'busy' },
      'nobody',
      2,
      failed('the model call failed: busy'),
    ],
    [
      'an error passes the answer on',
      { error: 'busy' },
      'model',
      2,
      { go: 'pass', rejected: wrong },
    ],
  ])('%s', (_, reply, after, round, step) => {
    expect(nextStep(reply, { round, after, rejected: wrong })).toEqual(step);
  });
});

describe('with a usable answer from before', () => {
  const turn = { rejected: wrong, usable: noWord };
  test.each<[string, Reply]>([
    ['a wrong one', wrong],
    ['none', 'none'],
    ['an error', { error: 'busy' }],
  ])('%s at the end saves the usable one, only when nobody is left', (_, reply) => {
    const at = (after: Turn['after']) => nextStep(reply, { ...turn, round: LAST, after });
    expect(at('nobody')).toEqual(saved('review', noWord));
    expect(at('later-run')).toMatchObject({ ending: { status: 'failed' } });
    expect(at('model')).toMatchObject({ go: 'pass', usable: noWord });
  });
});
