// Probe: can a local method tell a wrong-meaning translation from a right one, one text at a time?
// Each English sentence has a changed twin (negation dropped, opposite action, other time word,
// clause dropped, roles swapped). NLLB translates both; the twin's translation, paired with the
// original English, is a known wrong translation. Every translation is also translated back to English.
// Usage (repo root): node .plannotator/meaning-check/probe.ts > .plannotator/meaning-check/probe.json
import { join } from 'node:path';
import { labse } from '../../benchmarks/src/meaning.ts';
import { localModel } from '../../packages/blank-translation/src/local.ts';

const PAIRS: [kind: string, right: string, wrong: string][] = [
  ['negation', 'Your card was not charged.', 'Your card was charged.'],
  ['negation', 'This action cannot be undone.', 'This action can be undone.'],
  ['negation', 'We will not share your email with anyone.', 'We will share your email with anyone.'],
  ['negation', 'The file is not available offline.', 'The file is available offline.'],
  ['negation', 'Do not close this window while the upload runs.', 'Close this window while the upload runs.'],
  ['opposite', 'Your order has shipped.', 'Your order has been cancelled.'],
  ['opposite', 'Your invitation was accepted.', 'Your invitation was declined.'],
  ['opposite', 'Two-step sign-in is now turned on.', 'Two-step sign-in is now turned off.'],
  ['opposite', 'The price will increase next month.', 'The price will decrease next month.'],
  ['opposite', 'Your changes were saved.', 'Your changes were deleted.'],
  ['time', 'Good morning, Priya.', 'Good evening, Priya.'],
  ['time', 'Your trial ends in one week.', 'Your trial ends in one month.'],
  ['time', 'Pay before the delivery arrives.', 'Pay after the delivery arrives.'],
  ['time', 'This is your first login from this device.', 'This is your last login from this device.'],
  ['time', 'The sale starts tomorrow.', 'The sale ended yesterday.'],
  ['dropped', 'Delete this folder? Everything inside it will be lost.', 'Delete this folder?'],
  ['dropped', 'Your password was changed, and all other devices were signed out.', 'Your password was changed.'],
  ['dropped', 'Refunds take five days and go back to the original card.', 'Refunds take five days.'],
  ['dropped', 'Check your spam folder if the email does not arrive.', 'Check your spam folder.'],
  ['dropped', 'Only admins can invite people or change the plan.', 'Only admins can invite people.'],
  ['roles', 'You invited Marco to the project.', 'Marco invited you to the project.'],
  ['roles', 'The seller refunded the buyer.', 'The buyer refunded the seller.'],
  ['roles', 'Lena sent you a payment.', 'You sent Lena a payment.'],
  ['roles', 'Your manager approved the request.', 'You approved the manager’s request.'],
];
const LANGUAGES = ['de', 'ja', 'hi'];

const cache = join(process.env.HOME ?? '', 'Library/Caches/blank-translation/models');
const model = localModel({ engine: 'nllb', cacheDir: cache, onNotice: () => {} });
const translate = async (texts: string[], from: string, to: string) => {
  const out = await model({ from, to, messages: texts.map((source, i) => ({ id: String(i), source })) });
  return texts.map((_, i) => out[String(i)] ?? '');
};
const embed = await labse(cache);
const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0);

const STOP = new Set('a an the is was were be been will to of in on and or your you this it its from with by for at has have do does'.split(' '));
const content = (t: string) => new Set(t.toLowerCase().match(/\p{L}+/gu)?.filter((w) => !STOP.has(w)) ?? []);

type Row = { lang: string; kind: string; label: 'right' | 'wrong'; source: string; target: string; back: string; srcTgt: number; srcBack: number; missing: number };
const rows: Row[] = [];
for (const lang of LANGUAGES) {
  const rights = await translate(PAIRS.map((p) => p[1]), 'en', lang);
  const wrongs = await translate(PAIRS.map((p) => p[2]), 'en', lang);
  const targets = [...rights, ...wrongs];
  const backs = await translate(targets, lang, 'en');
  for (const [i, target] of targets.entries()) {
    const pair = PAIRS[i % PAIRS.length];
    if (!pair) continue;
    const [kind, source] = pair;
    const back = backs[i] ?? '';
    const [s, t, b] = await embed([source, target, back]);
    const words = content(source);
    const backWords = content(back);
    const missing = [...words].filter((w) => !backWords.has(w)).length / Math.max(1, words.size);
    rows.push({ lang, kind, label: i < PAIRS.length ? 'right' : 'wrong', source, target, back, srcTgt: cos(s ?? [], t ?? []), srcBack: cos(s ?? [], b ?? []), missing });
  }
  process.stderr.write(`${lang} done\n`);
}
console.log(JSON.stringify(rows, null, 1));
