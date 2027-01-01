# Benchmarks

These benchmarks measure how well the local models translate the text that real apps ship, and what that costs in time and memory. They answer three questions:

- Which languages can I let a local model translate on its own, and which ones need a person or a stronger model?
- How long does it take to translate my app, on my hardware?
- Which machines can run it, and what does it cost?

The latest results are in [results/README.md](results/README.md). It opens with the scorecard and the machine table, which the [KPIs](#kpis) below define.

## Running

```sh
pnpm bench                                  # both engines, all ten languages
pnpm bench --engine opus-mt --lang de       # one engine and language
pnpm bench --suite legal --sample 10        # one suite, fewer reference sentences
pnpm bench --report-only                    # rewrite results/README.md from the saved results
pnpm bench --meaning-only                   # score meaning again, without translating
pnpm bench --help
```

Each engine and language runs in its own process, so the load time and peak memory of one run do not leak into the next. A second process per language scores meaning with LaBSE, so LaBSE's memory stays out of the translation's peak. A run with `--suite` or another `--sample` is partial: its results and report go to `runs/<scope>/` in the data cache, where the scope names the suites and the sample. Partial runs never replace the full results here, and runs with different scopes never share a report. A language whose run crashes or cannot start is marked in the report, and the command exits with an error. A full run with both engines took 80 minutes on an Apple M2: about 6 for Opus-MT and 74 for NLLB. The first run downloads the models, about 25 MB of FLORES-200 and about 12 MB of DGT.

To see what a change to the checker does without translating again, replay the saved answers:

```sh
pnpm --filter benchmarks replay                                  # the saved results
pnpm --filter benchmarks replay --with keep/set-1 --with keep/set-2 --with keep/set-3
pnpm --filter benchmarks replay --human 100 --details            # also count false alarms on human translations
```

It runs today's checker on every saved translation in under a second and prints, as JSON, how many wrong texts it sends to review and how many correct ones. `--human` counts `name-lost` issues on FLORES-200 and DGT human translations, where each one is a false alarm.

### The meaning check's bars

`meaning/set-1` and `meaning/set-2` hold English interface texts, each with a twin that changes one thing about its meaning, such as a lost "not" or a dropped sentence, and both local models' translations of each. The twin's translation, paired with the original, is a known wrong translation, so no person has to label anything. Set 2 was written as held-out data by someone who had not seen the check.

```sh
node benchmarks/meaning/translate.ts benchmarks/meaning/set-1 nllb   # translate a set, about 60 minutes
node benchmarks/meaning/score.ts benchmarks/meaning/set-1            # LaBSE scores, cached in scores.json
node benchmarks/meaning/bars.ts fit benchmarks/meaning/set-1         # the bar per language
node benchmarks/meaning/bars.ts test benchmarks/meaning/set-2        # what the shipped bars catch
node benchmarks/meaning/human.ts                                     # LaBSE scores of human translations
```

Each language's bar is the highest that flags at most 5% of the right translations and at most 5% of the human translations. With the bars fitted on set 1, set 2 came out at 401 of 1,686 wrong translations caught, 82 of 1,685 right ones flagged and 50 of 1,400 human ones flagged. It caught 145 of 187 dropped sentences and clauses, 35 of 187 lost negations and 11 of 187 swapped roles. Many of the flagged "right" translations are wrong in a way the twin did not plan, such as a Chinese sentence cut off halfway, so the true false-alarm rate is lower.

CI does not run the models. `pnpm test` checks the suites, the scoring, the KPI verdicts and the report with a stand-in translator and a stand-in embedder.

### On a GitHub Actions runner

The **Benchmark** workflow runs `pnpm bench` on a GitHub-hosted Linux runner (4 vCPUs, 16 GB, free for public repositories). It runs only when started by hand from the Actions tab, never on a schedule, and never commits. Its artifact holds the results and a `machine.json`. To add the runner to the machine table, copy that `machine.json` to `results/machines/github-ubuntu-latest.json` and run `pnpm bench --report-only`.

## KPIs

The scorecard gives each engine and language one of three tiers. The bars are in `src/kpis.ts`.

| KPI                | How it is measured                                                                                               | Bar                           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Accepted but wrong | Accepted texts with a failed check, as a share of accepted texts                                                 | under 2%                      |
| Meaning kept       | On the reference sentences, the mean LaBSE score of the model's translations over that of the human translations | 0.97 or more, provisional     |
| Meaning lost       | Share of reference sentences whose translation scored more than 0.10 below the human one                         | under 5%, provisional         |
| Typical change     | Wall time for 20 new messages of 40 characters in 10 languages                                                   | within the build step's 120 s |

- **Ships alone**: passes accepted but wrong, meaning kept and meaning lost.
- **Needs review**: the engine translates, but misses a bar, or meaning was not measured.
- **Not supported**: no model, or 20% or more of the meaning lost.

The meaning bars are provisional because no human ratings set them. Check them against each full run before you rely on them.

### How meaning is scored

LaBSE turns a sentence into a vector, and puts a sentence and its translation close together in any of its 109 languages. For each reference sentence, the benchmark compares the English sentence with the model's translation, and with the human translation of FLORES-200 or DGT. LaBSE's scores differ between languages and sentences, so a score on its own means nothing; only the comparison with the human translation of the same sentence does. A model's mean can come out above the human one, because LaBSE prefers literal wording.

Measured on the 798 translations that the checker accepted in the 2026-12-28 results, a correct translation scored above a wrong one 71% of the time (50% is chance). Most of the wrong ones keep the meaning but translate a product name or a command, which the checks catch and LaBSE does not. On made-up pairs, LaBSE caught a changed meaning when it moved the score by more than 0.10: "Guten Abend" for "Good morning" (0.23 lower), a dropped second sentence (0.23 lower). It missed "storniert" (cancelled) for "versandt" (shipped, 0.09 lower) and the legal term "kündigen" for "widerrufen" (0.015 lower). The glossary covers such terms.

The benchmark embeds one text at a time, because padding in a batch moved a pair's score by 0.03. It runs the 8-bit encoder and then LaBSE's last layer, which the ONNX conversion leaves out. Scoring 50 sentences takes about a second.

### Who can run it

The machine table shows, for each engine, whether its peak memory takes at most half a machine's memory, and whether the typical change fits the build limit. A local model translates one batch at a time across languages, so their times add up; NLLB loads once, Opus-MT once per language. Machines with a `machine.json` in `results/machines/` are measured. The others are projected from the measured machine, assuming each core is as fast; their specs are in `src/machines.ts` with sources.

The cost table estimates a first full translation in US dollars: a local model in a paid Vercel build, at Vercel's price per CPU minute, and two hosted models at assumed token counts. The prices are in `src/prices.ts`, each with its source and date. Nothing is sent to a hosted model.

## What is measured

The benchmark runs the library's own translate step, `translateMessages`, with the same checker and retries an app gets. So the counts of translated, accepted and checked texts describe what `blank-translation` would save, not what the bare model says. chrF is different: it scores the model's last answer to each reference sentence, also one the checker rejected, and an empty answer where the model gave none.

### The suites

Each suite holds English texts that are hard for a translation library. Every case says in one sentence why it is hard.

| Suite      | What makes it hard                                                                                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `legal`    | Terms, privacy and consent. Each legal concept has one established term per language, such as "Widerruf" and not "Kündigung" for a consumer's right of withdrawal in German. |
| `business` | IBANs, VAT numbers, addresses, prices, dates in US order. One changed character costs money.                                                                                 |
| `plurals`  | Plural, ordinal and select messages, including `=0` and nested choices.                                                                                                      |
| `markup`   | Links and emphasis inside sentences. A sentence translator cannot move a tag.                                                                                                |
| `labels`   | One-word labels such as "Open" or "Order" whose meaning depends on their context.                                                                                            |
| `terms`    | Product names, commands, shortcuts and domains that must not be translated.                                                                                                  |
| `tone`     | Error messages and the formal or informal "you".                                                                                                                             |
| `embedded` | Version numbers, codes and API keys inside text in another script.                                                                                                           |

`keep/set-1` to `keep/set-3` hold more interface texts with both local models' saved answers, for the checker's `name-lost` rule, which guesses which words must reach the reader unchanged. Each was written as held-out data by someone who had not read the rule, and became development data once it had shaped a change. Text to keep and text a translator should change are about even, so the sets measure false alarms as well as misses. `pnpm bench` does not run them; `replay --with` scores them.

### Checks

A check is a fact about a translation that a program can decide without a person:

- `keep`: this text is in the translation, unchanged, such as an IBAN or a brand.
- `term`: one of the accepted legal or business terms for the language is in the translation.
- `avoid`: a known wrong word is not in the translation, such as a false friend or a date left in US order.
- `digits`: every number of the source is in the translation. Any script's digits count, and the separators may differ, so "1.5" matches "1,5" and "1000" matches "1 000".

A `term` or `avoid` check without words for a language is skipped for that language.

### The numbers in the report

- **Translated**: texts the model took. A local model leaves out text with words inside a tag, which then goes to the next model in the list or waits for a person.
- **Accepted**: saved without review.
- **Checks passed**: share of all checks that passed, also for texts sent to review.
- **Accepted but wrong**: the checker accepted the text, but a check failed, so it would ship without review. This is the number to watch. The report lists every such case at the end.
- **chrF general** and **chrF legal**: character n-gram F-score (0 to 100) against human translations. General text is a sample of FLORES-200 devtest. Legal text is a sample of EU legislation from DGT-TM, for the four EU languages only. The score follows sacrebleu 2 defaults.
- **Form of "you"**: for German, French and Russian, how many texts use the formal form, the informal form, or both in one text.

### Cost

- **Load**: loading the model from disk and translating one short sentence.
- **Wall and CPU seconds per 1,000 characters**: measured over the reference sentences, after the model is loaded. CPU time adds up every thread, so it is higher than wall time on a multi-core machine.
- **Peak memory**: the largest resident memory of the process.
- **Model on disk**: the size of the downloaded model folder.

The app projection multiplies these rates by 300, 3,000 and 30,000 messages at an assumed 40 characters per message. That average is an assumption for interface text, not a measurement. It is the cost of a first full translation; later runs translate only new and changed text.

Every number belongs to the machine named at the top of the report. Run the benchmark on your own hardware before you rely on the times.

## Data and licences

The reference data is downloaded at run time and is never committed. The results keep scores only, not the sentences.

- **FLORES-200** by Meta AI, licensed [CC-BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). From `https://dl.fbaipublicfiles.com/nllb/flores200_dataset.tar.gz`.
- **DGT-TM**, the translation memory of the European Commission's Directorate-General for Translation, through OPUS, from `https://object.pouta.csc.fi/OPUS-DGT/v2019/moses/`. © European Union, reused under Commission Decision 2011/833/EU. Only the first 1.5 MB of the English file and of each target-language file is read. OPUS pairs some English lines with an unrelated line, such as a sentence about court security with "Artikel 48", so a pair whose translation is under 0.6 or over 1.8 times the English length is left out. Results from before 2027-01-01 include such pairs, which lower chrF legal a little.

- **LaBSE** by Google, from [sentence-transformers/LaBSE](https://huggingface.co/sentence-transformers/LaBSE), licensed Apache-2.0. The encoder comes from the ONNX conversion `Xenova/LaBSE` (472 MB), the last layer from the original (2.4 MB).

The reference sentences with the models' answers are kept in the data cache for the meaning step, and never in the results.

The translation models have their own licences. NLLB-200 is CC-BY-NC 4.0, so its translations may not be used commercially. Opus-MT models are CC-BY 4.0.
