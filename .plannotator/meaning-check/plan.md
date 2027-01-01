# Meaning check: catch a translation that says something else

## Goal

- **Problem.** The checker catches a broken format, a lost number and a changed name, but it cannot see a translation that reads well and means something else: "Your card was not charged" becoming "Your card was charged", or a second sentence that was dropped.
- **Result.** An optional meaning check in the translate step. It scores each accepted translation with LaBSE against its English source and sends a low score to review with a new issue, `meaning-lost`. It never rejects and never retries.
- **Proof.** A held-out set of wrong-meaning translations, written by an agent that never saw the check, scored against the same false-alarm budget as the keep rule: at most 5% of correct translations flagged, measured on both local models' answers and on human translations.

## What the probe showed

I took 24 interface sentences and gave each a twin with one meaning change: a dropped "not", an opposite action, another time word, a dropped clause, or swapped roles. NLLB translated both into German, Japanese and Hindi. The twin's translation, paired with the original English, is a known wrong translation, so no person had to label anything. Script and raw scores: `.plannotator/meaning-check/probe.ts` and `probe.json`.

Three ways to score a translation, one threshold for every text, set so that 5% of the right translations are flagged:

| Method | Separates right from wrong (0.5 is chance) | Wrong caught at 5% false alarms |
| --- | --- | --- |
| LaBSE, English source against the translation | 0.87 | 30 of 72 |
| LaBSE, English source against a translation back into English | 0.85 | 26 of 72 |
| Both LaBSE scores averaged | | 37 of 72 |
| Content words of the source missing from the back-translation | 0.77 | 7 of 72 |

By kind of change, with the first method at a 10% false-alarm threshold:

| Change | Caught | Example |
| --- | --- | --- |
| Dropped clause | 15 of 15 | "Delete this folder? Everything inside it will be lost." with the second sentence gone |
| Other time word | 11 of 15 | "Good morning" translated as "Good evening" |
| Dropped "not" | 9 of 15 | "Your card was not charged" translated as "was charged" |
| Opposite action | 6 of 15 | "shipped" translated as "cancelled" |
| Swapped roles | 2 of 12 | "You invited Marco" translated as "Marco invited you" |

**What this means:**

1. **LaBSE can judge one text after all, for meaning changes.** The KPI probe found it too weak (0.66), but most wrong texts there were names the model translated, which LaBSE treats as the same meaning. On real meaning changes it separates well (0.87).
2. **Some "false alarms" were real errors.** The lowest-scoring "right" translations were wrong: Japanese "裁判は1週間で終わります" is a court trial, not a free trial; "カードが充電されていない" is a card battery that is not charged. So the true false-alarm rate is lower than measured.
3. **Translating back adds little and doubles the translation time.** NLLB already misses the 120 s build limit. I leave it out.
4. **Word alignment, the approach the old plan named, is not worth building.** Dropped content is already caught 15 of 15 by the sentence score, and an opposite word ("shipped", "cancelled") aligns to its opposite, so alignment cannot see it either.
5. **Swapped roles stay invisible** to every method here. The check does not claim them.

The probe is small: 24 sentences, one model, three languages, thresholds set on the same data. The loop below exists to replace these numbers with ones that hold on data the check never saw.

## Overview

```mermaid
flowchart LR
  A[Model answers] --> B[checkTranslation<br/>format, numbers, names]
  B -->|accepted| C[Meaning check<br/>LaBSE source vs translation]
  C -->|score under the language's bar| D[review: meaning-lost]
  C -->|score at or over the bar| E[accepted]
```

The check runs once per batch, on the answers that passed every other check. It needs `@huggingface/transformers`, which local models already use, and a 472 MB download on first use.

## The loop

1. **Data.** A meaning suite built the way the probe was: English sentences with changed twins, about 100 pairs, translated by both local models into all ten languages. Right translations double as the false-alarm set. FLORES-200 and DGT human translations are a second false-alarm set, and the harder one: people translate more freely than models, and LaBSE prefers literal wording.
2. **Held out.** A separate agent writes a second suite of about 100 pairs into the cache folder, without reading the check. The loop agent never opens it.
3. **Replay.** Like the keep rule's replay: the saved answers are scored with LaBSE once, the scores are cached, and trying a new threshold or rule takes under a second.
4. **Tune.** One bar per language, because Japanese right translations scored lower than German ones. The loop keeps a change only if more wrong translations are caught and neither false-alarm set rises above 5%.
5. **Score on held-out**, report, and stop there for your decision.

## Files

| File | Before | After |
| --- | --- | --- |
| `packages/blank-translation/src/meaning.ts` | none | `labseMeaning()`: loads LaBSE once, scores source and translation pairs, holds one bar per language |
| `packages/blank-translation/src/translate.ts` | Accepts what passes `checkTranslation` | New option `meaning`; below the bar, the text waits for review with `meaning-lost` |
| `packages/blank-translation/src/check/check.ts` | Issue codes | Adds `meaning-lost` to the list |
| `benchmarks/src/meaning.ts` | LaBSE for the meaning KPIs | Imports the library's loader instead of its own copy |
| `benchmarks/meaning/` | none | The development suite, saved answers and cached scores |
| `benchmarks/src/replay.ts` | Keep rule | Also scores `meaning-lost` from the cached scores |
| Tests | | The bar per language and the review path, with a stand-in embedder; no model in CI |
| `.changeset/meaning-lost.md` | none | Release note |

## Left out, on purpose

- **Swapped roles and most opposite actions.** No local method in the probe sees them. The glossary still covers legal terms such as "widerrufen".
- **Translating back into English.** Little gain, twice the translation time.
- **A hosted model as the judge.** The benchmark stays local only, as you decided on 2026-12-27.
- **Running the check by default.** It is opt-in, because of the download and the memory (below).

## Open points

- **Memory.** LaBSE peaks at about 1.9 GB. With NLLB (3.6 to 4.7 GB) that is about 6.5 GB: fine on a 16 GB machine, not under half of an 8 GB one. With Opus-MT (about 0.8 GB) it is about 2.7 GB. LaBSE's time is small: 102,000 characters in 8 seconds.
- **Human translations may score low.** If free but correct human translations fall under the bars too often, the check can only be offered for short interface text, or not at all. The loop measures this first, before any tuning.
- **Decision for you:** the check is opt-in (`translateMessages({ meaning: labseMeaning() })`). I recommend that over turning it on for everyone who uses a local model, because it adds a download and memory that an 8 GB build machine may not have.
