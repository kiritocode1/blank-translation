# Loop 1: teach the checker which words must stay unchanged

## Goal

- **Problem.** The checker accepts translations that change a product name, a command or a file name. Accepted but wrong is 15.8% for NLLB (77 of 487) and 22.8% for Opus-MT (71 of 311). The bar is 2%.
- **Result.** A new rule in the checker finds the words in an English text that must reach the reader unchanged, and sends a translation that changed one to review. A coding agent writes that rule in a loop: edit, score, keep the change only if the score improves.
- **Proof.** On held-out texts the agent never saw, accepted but wrong goes down, and correct translations sent to review stay within budget.

### What Loop 1 can and cannot reach

I counted the 148 accepted-but-wrong texts in the committed results. 114 of them lost a word that had to stay unchanged. The other 34 lack a legal term (31), or lost a number or used a known wrong word (3). Those are the glossary's job, not this rule's.

So even a perfect rule ends at **3.5% for NLLB (15 of 425)** and **7.3% for Opus-MT (19 of 259)**. Loop 1 alone does not reach 2%. Reaching it also needs the benchmark to run with a glossary for the legal terms, which is a separate change (see "Not in this plan").

### The hard part, measured

I tried one simple rule on the saved results (`.plannotator/keep-loop/probe.ts`). It keeps quoted text, code-like tokens (`docs.acme.dev`, `report_2026.pdf`, `sk_live_`) and capitalised words that do not start a sentence.

| | Count |
| --- | --- |
| Accepted but wrong it catches | 103 of 148 |
| Correct translations it sends to review | 157 of 650 (24%) |

Correct translations were flagged for "Agreement" (31), "Terms" (30), "Germany" (27), "Berlin" (23), "VAT" (23), "Privacy Policy" (13) and "Dubai" (13). A translator should translate those. So the rule has to tell "Notion" and "Stripe" apart from "Berlin" and "Terms of Service", and this is what the loop is for. It also shows the trap. If the agent sees this list, it can delete "Berlin" by name and look perfect. That is why the held-out texts below exist.

## How it works

```mermaid
flowchart LR
  A[Saved answers<br/>benchmarks/results] --> R[Replay<br/>runs checkTranslation<br/>on each answer]
  K[keep.ts<br/>the rule the agent edits] --> R
  R --> S[Score<br/>wrong caught<br/>correct flagged]
  S --> G{Better and<br/>within budget?}
  G -- yes --> C[Commit]
  G -- no --> D[Revert]
```

**One round of the loop.** The agent changes `keep.ts` and runs the replay, which takes under a second. It keeps the change only if more accepted-but-wrong texts are caught and the false-alarm budget still holds. Then it logs the result. No model runs during the loop, because the replay re-checks answers the models already gave.

**Why the replay can be trusted.** I ran today's checker on every saved answer (`.plannotator/keep-loop/replay-check.ts`). It gives the saved result for all 798 accepted texts and all 68 rejected ones. The only differences are 146 texts in the short labels suite. For those, `translateMessages` adds a review flag outside the checker, and the replay will copy that step. The new rule reports at review level. The translate step does not retry a text that only needs review, so the replay predicts what a real run would save.

### Three sets of data

| Set | What it is | Who sees it |
| --- | --- | --- |
| Development | The saved answers for the 8 current suites, 1,025 answers | The agent, every round |
| Held-out texts | A new suite of about 60 English interface texts with model answers. About half have a word to keep: new brands, commands, file names, API keys, plan names, quoted search terms. The other half have capitalised words a translator should translate: cities, countries, legal terms, "Settings", "Business plan". | Only me, at the end |
| Human translations | FLORES-200 and DGT sentences with their human translations. A person wrote each one, so any flag is a false alarm. This tests names in news and legal text. | Only me, at the end |

A different agent writes the held-out suite before the loop starts, from its own list of names. I then translate it once with both models. My estimate is about 17 minutes for NLLB and 2 for Opus-MT, based on Korean taking 104 seconds for 62 texts. The suite and its answers stay outside the repo while the loop runs, so the loop agent cannot read them. After the loop I commit them, so anyone can recompute the score later.

### Rules for the agent

- It edits only `packages/blank-translation/src/check/keep.ts`. It starts empty.
- No word lists taken from the suites or the results. A general list, such as country names, is allowed if the file states its source and stays under 20 KB.
- The rule stays deterministic and synchronous. No model and no network. It must average under 0.5 ms per text on the development set.
- Before testing anything, it writes five different approaches in `ideas.md`. Every round goes in `log.md` with the score and the reason it kept or dropped the change. It also tries deleting parts that do not help. These process rules come from the ImageNet prompt in the Heuristic Learning repo.
- Budget: 40 rounds or 2 hours, whichever comes first.
- It runs as one subagent in its own worktree. I keep the held-out data and do the final scoring.

## Files

| File | Before | After |
| --- | --- | --- |
| `packages/blank-translation/src/check/keep.ts` | does not exist | **new.** `checkKept(source, target, report)`: finds words to keep and reports `name-lost` at review level. The agent writes it. |
| `packages/blank-translation/src/check/check.ts` | 555 lines | One new issue code, `name-lost`, and one call to `checkKept` in `checkTranslation`. Nothing else changes. |
| `benchmarks/src/replay.ts` | does not exist | **new.** Runs `checkTranslation` and the translate step's short-label rule on saved answers, then prints the score as JSON. |
| `benchmarks/package.json` | | New script `replay`. |
| `benchmarks/suites-held-out/` | does not exist | **new, committed after the loop.** The held-out suite. |
| `packages/blank-translation/test/check.test.ts` | | Focused tests for the rule that survives, one per kind of word it keeps or lets through. |
| `benchmarks/results/` | 2026-12-27/28 runs | **generated.** Updated by one full `pnpm bench` after the loop, about 80 minutes on the M2. |

The memory note said the agent would edit `check.ts`. I moved the rule into its own file, so the agent cannot touch the number, tag and plural checks, which already work.

## The key code

The replay's score, which decides every round:

```ts
type Score = {
  /** Accepted texts with a failed benchmark check that the checker now sends to review. */
  wrongCaught: number;
  wrong: number;
  /** Accepted texts with every check passed that the checker now sends to review. */
  rightFlagged: number;
  right: number;
  /** Accepted but wrong after the change, as in the report: wrong still accepted / still accepted. */
  acceptedButWrong: number;
};
```

A round is kept only when `wrongCaught` goes up and `rightFlagged / right` stays at or under the budget.

What changes in `check.ts`:

```ts
  checkText(from, to, report);
  checkKept(from.text, to.text, report); // new
  if (input.terms) checkTerms(from.text, to.text, input.terms, report);
```

`blank-translation check` fails only on `reject`, or on a missing glossary word in an approved text. So a `name-lost` issue never breaks CI for texts that are already approved. It only puts new translations in front of a person.

## Decisions I need from you

1. **The false-alarm budget.** I recommend at most **5%** of correct translations sent to review, on the development set and on the held-out texts. The same 5% applies to the human translations. Today's simple rule flags 24%. A lower budget catches fewer wrong texts. A higher one gives people more texts to read.
2. **Keeping held-out data out of the repo during the loop.** I recommend it, then committing it afterwards. The other option is to commit it now and trust the agent not to read it. That is weaker, because an agent searching the repo will find it.

## Not in this plan

- **The 31 legal-term failures.** The benchmark translates without a glossary, so it counts these as accepted but wrong. In a real app, a missing glossary word already blocks approval. Running the benchmark with a glossary is a separate decision, and it changes how the KPI is defined.
- **Loop 2**, the word-alignment meaning check. It needs this held-out setup first.
- **Google's human-marked translation errors (MQM).** Using them would bring back human rating, which you decided against on 2026-12-28.
- **What I have not verified.** The FLORES and DGT cache was deleted, so the human-translation set needs a new download, about 37 MB. The 17-minute translation time for the held-out suite is an estimate. I have not yet checked whether the `untranslated` check, which flags answers that copy too many source words, will now flag translations that correctly keep several names. The replay will show this, and I will report it.
