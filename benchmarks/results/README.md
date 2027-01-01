# Benchmark results

Measured on Apple M2, 8 cores, 16 GB, Darwin 27.0.0, Node 24.19.0, on 2026-12-27, 2026-12-28, 2027-01-01. Written by `pnpm bench`; see the README next to this folder for what each number means.

## Scorecard

A language **ships alone** when under 2.0% of its accepted texts are wrong, its meaning kept is at least 0.97, and under 5.0% of its reference sentences lost their meaning. From 20% lost, the engine is **not supported** for it. Otherwise it **needs review**. The two meaning bars are provisional. "Meaning kept" is the model's mean LaBSE score over the human translations' on the same reference sentences.

### firefox

| Language | Tier | Accepted but wrong | Meaning kept | Meaning lost | Misses |
| --- | --- | --- | --- | --- | --- |
| ar | needs review | 1 of 48 | 1.040 | 0.0% (0/50) | 2.1% accepted but wrong |
| de | needs review | 1 of 48 | 1.035 | 0.0% (0/100) | 2.1% accepted but wrong |
| es | needs review | 2 of 44 | 1.052 | 0.0% (0/100) | 4.5% accepted but wrong |
| fr | needs review | 1 of 47 | 1.047 | 0.0% (0/100) | 2.1% accepted but wrong |
| hi | needs review | 4 of 46 | 1.034 | 0.0% (0/50) | 8.7% accepted but wrong |
| ja | needs review | 1 of 49 | 1.028 | 2.0% (1/50) | 2.0% accepted but wrong |
| ko | needs review | 2 of 50 | 1.062 | 0.0% (0/50) | 4.0% accepted but wrong |
| pl | needs review | 2 of 48 | 1.065 | 0.0% (0/100) | 4.2% accepted but wrong |
| ru | needs review | 1 of 48 | 1.051 | 0.0% (0/50) | 2.1% accepted but wrong |
| zh | needs review | 1 of 45 | 1.025 | 0.0% (0/50) | 2.2% accepted but wrong |

### nllb

| Language | Tier | Accepted but wrong | Meaning kept | Meaning lost | Misses |
| --- | --- | --- | --- | --- | --- |
| ar | needs review | 9 of 50 | 1.023 | 2.0% (1/50) | 18% accepted but wrong |
| de | needs review | 7 of 50 | 1.034 | 0.0% (0/100) | 14% accepted but wrong |
| es | needs review | 5 of 44 |  |  | 11% accepted but wrong; meaning not measured |
| fr | needs review | 6 of 45 | 1.050 | 0.0% (0/100) | 13% accepted but wrong |
| hi | needs review | 6 of 47 |  |  | 13% accepted but wrong; meaning not measured |
| ja | needs review | 12 of 53 | 0.998 | 4.0% (2/50) | 23% accepted but wrong |
| ko | needs review | 10 of 50 |  |  | 20% accepted but wrong; meaning not measured |
| pl | needs review | 6 of 50 | 1.050 | 2.0% (2/100) | 12% accepted but wrong |
| ru | needs review | 3 of 49 |  |  | 6.1% accepted but wrong; meaning not measured |
| zh | needs review | 8 of 49 |  |  | 16% accepted but wrong; meaning not measured |

### opus-mt

| Language | Tier | Accepted but wrong | Meaning kept | Meaning lost | Misses |
| --- | --- | --- | --- | --- | --- |
| ar | needs review | 15 of 43 |  |  | 35% accepted but wrong; meaning not measured |
| de | needs review | 3 of 51 |  |  | 5.9% accepted but wrong; meaning not measured |
| es | needs review | 5 of 42 |  |  | 12% accepted but wrong; meaning not measured |
| fr | needs review | 3 of 42 |  |  | 7.1% accepted but wrong; meaning not measured |
| hi | needs review | 18 of 40 |  |  | 45% accepted but wrong; meaning not measured |
| ja | not supported |  |  |  | Opus-MT has no usable Japanese model |
| ko | not supported |  |  |  | Opus-MT has no model from en to ko, or it could not be downloaded |
| pl | not supported |  |  |  | Opus-MT has no model from en to pl, or it could not be downloaded |
| ru | needs review | 13 of 47 |  |  | 28% accepted but wrong; meaning not measured |
| zh | needs review | 14 of 46 |  |  | 30% accepted but wrong; meaning not measured |

## Who can run it

"Fits in memory": the peak takes at most half the machine's memory, because the bundler and an editor run too. "Typical change": 20 new messages of 40 characters in 10 languages, against the build step's 120 s limit. A local model translates one batch at a time, so the languages add up. Projected rows assume each core is as fast as on Apple M2; machine specs are in `src/machines.ts` with their sources.

| Machine | Numbers | firefox: fits in memory | firefox: typical change | nllb: fits in memory | nllb: typical change | opus-mt: fits in memory | opus-mt: typical change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Apple M2 | measured 2027-01-01 | yes (0.6 of 16 GB) | fits, 50 s | yes (4.5 of 16 GB) | too slow, 222 s | yes (0.9 of 16 GB) | fits, 29 s |
| Laptop, 4 cores, 8 GB | projected from Apple M2 | yes (0.6 of 8 GB) | fits, 50 s | no (4.5 of 8 GB) | too slow, 222 s | yes (0.9 of 8 GB) | fits, 32 s |
| GitHub Actions ubuntu-latest | projected from Apple M2 | yes (0.6 of 16 GB) | fits, 50 s | yes (4.5 of 16 GB) | too slow, 222 s | yes (0.9 of 16 GB) | fits, 32 s |
| Vercel Basic build (Hobby) | projected from Apple M2 | yes (0.6 of 8 GB) | fits, 50 s | no (4.5 of 8 GB) | too slow, 368 s | yes (0.9 of 8 GB) | fits, 64 s |
| Vercel Standard build | projected from Apple M2 | yes (0.6 of 8 GB) | fits, 50 s | no (4.5 of 8 GB) | too slow, 222 s | yes (0.9 of 8 GB) | fits, 32 s |

### What a first full translation costs

Estimates in US dollars, for an app of that many messages in 10 languages. On your own machine or a GitHub Actions runner of a public repository, a local model costs nothing but time. Vercel bills paid build time at $0.0035 per CPU minute (https://vercel.com/docs/builds/managing-builds, 2026-12-28). Hosted prices are from https://platform.claude.com/docs/en/about-claude/pricing (2026-12-10), at an assumed 43 input and 25 output tokens per message and language. Nothing was sent to a hosted model.

| Option | 300 | 3,000 | 30,000 |
| --- | --- | --- | --- |
| firefox in a Vercel Standard build | $0.02 | $0.19 | $1.87 |
| nllb in a Vercel Standard build | $0.74 | $7.40 | $74 |
| opus-mt in a Vercel Standard build | $0.08 | $0.76 | $7.62 |
| Claude Haiku 5.5 | $0.05 | $0.50 | $5.04 |
| Claude Sonnet 5.6 | $1.01 | $10 | $101 |

## firefox

Model: `firefox/en-*`.

"Translated": texts the model took; the rest go to the next model in the list or wait for a person. "Accepted": saved without review. "Accepted but wrong": accepted by the checker, yet a check below failed, so it would ship.

| Language | Translated | Accepted | Checks passed | Accepted but wrong | chrF general | chrF legal |
| --- | --- | --- | --- | --- | --- | --- |
| ar | 91% (61/67) | 72% (48/67) | 89% (55/62) | 1 of 48 | 61.1 |  |
| de | 91% (61/67) | 72% (48/67) | 90% (66/73) | 1 of 48 | 67.5 | 74.6 |
| es | 84% (56/67) | 66% (44/67) | 87% (61/70) | 2 of 44 | 56.2 | 75.3 |
| fr | 84% (56/67) | 70% (47/67) | 93% (65/70) | 1 of 47 | 70.5 | 74.8 |
| hi | 93% (62/67) | 69% (46/67) | 75% (47/63) | 4 of 46 | 61.0 |  |
| ja | 93% (62/67) | 73% (49/67) | 80% (55/69) | 1 of 49 | 39.1 |  |
| ko | 93% (62/67) | 75% (50/67) | 88% (61/69) | 2 of 50 | 36.3 |  |
| pl | 91% (61/67) | 72% (48/67) | 84% (61/73) | 2 of 48 | 54.1 | 69.8 |
| ru | 93% (62/67) | 72% (48/67) | 86% (62/72) | 1 of 48 | 55.7 |  |
| zh | 93% (62/67) | 67% (45/67) | 77% (53/69) | 1 of 45 | 32.7 |  |

### Cost

Rates come from the reference sentences, after the model is loaded. Load time is paid once per run and language. Wall time depends on what else the machine is doing; CPU time is the steadier number. A language whose wall time is far above the others with a similar CPU time was slowed by other work.

| Language | Load, s | Wall s per 1,000 characters | CPU s per 1,000 characters | Peak memory, MB | Model on disk, MB |
| --- | --- | --- | --- | --- | --- |
| ar | 3.9 | 0.5 | 0.5 | 387 | 34 |
| de | 0.1 | 0.4 | 0.4 | 240 | 35 |
| es | 3.9 | 0.6 | 0.6 | 467 | 35 |
| fr | 4.1 | 0.5 | 0.5 | 482 | 35 |
| hi | 3.1 | 0.4 | 0.3 | 274 | 21 |
| ja | 5.4 | 0.4 | 0.4 | 470 | 47 |
| ko | 6.9 | 0.9 | 0.8 | 613 | 64 |
| pl | 7.1 | 1.0 | 0.9 | 406 | 34 |
| ru | 5.0 | 1.4 | 1.1 | 448 | 45 |
| zh | 5.4 | 0.6 | 0.6 | 468 | 48 |

A whole app translated from nothing, at an assumed 40 characters per message. Later runs translate only new and changed text.

| Messages | Wall time, 1 language | Wall time, 10 languages | CPU hours, 10 languages |
| --- | --- | --- | --- |
| 300 | 8 s | 80 s | 0.02 |
| 3,000 | 80 s | 13 min | 0.20 |
| 30,000 | 13 min | 2.2 h | 2.01 |

### Checks passed by suite

A suite without checks shows how many of its texts were saved.

| Suite | ar | de | es | fr | hi | ja | ko | pl | ru | zh |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| legal | 100% (13/13) | 100% (18/18) | 94% (17/18) | 100% (18/18) | 92% (12/13) | 93% (14/15) | 93% (14/15) | 89% (16/18) | 100% (17/17) | 100% (15/15) |
| business | 100% (17/17) | 95% (19/20) | 95% (19/20) | 100% (20/20) | 83% (15/18) | 79% (15/19) | 100% (19/19) | 95% (19/20) | 90% (18/20) | 79% (15/19) |
| plurals | 100% (4/4) | 100% (4/4) | 100% (1/1) | 100% (1/1) | 100% (4/4) | 100% (4/4) | 100% (4/4) | 100% (4/4) | 100% (4/4) | 100% (4/4) |
| markup | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 1 of 6 saved |
| labels | 67% (4/6) | 44% (4/9) | 56% (5/9) | 56% (5/9) | 50% (3/6) | 33% (3/9) | 56% (5/9) | 22% (2/9) | 44% (4/9) | 22% (2/9) |
| terms | 64% (7/11) | 91% (10/11) | 73% (8/11) | 91% (10/11) | 45% (5/11) | 100% (11/11) | 82% (9/11) | 100% (11/11) | 82% (9/11) | 82% (9/11) |
| tone | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) |
| embedded | 90% (9/10) | 100% (10/10) | 100% (10/10) | 100% (10/10) | 70% (7/10) | 70% (7/10) | 90% (9/10) | 80% (8/10) | 90% (9/10) | 70% (7/10) |

### Form of "you"

Texts that address the reader formally or informally. An app should use one form.

| Language | Formal | Informal | Both in one text |
| --- | --- | --- | --- |
| de | 26 | 1 | 1 |
| fr | 17 | 0 | 0 |
| ru | 15 | 3 | 0 |

## nllb

Model: `Xenova/nllb-200-distilled-600M`.

"Translated": texts the model took; the rest go to the next model in the list or wait for a person. "Accepted": saved without review. "Accepted but wrong": accepted by the checker, yet a check below failed, so it would ship.

| Language | Translated | Accepted | Checks passed | Accepted but wrong | chrF general | chrF legal |
| --- | --- | --- | --- | --- | --- | --- |
| ar | 91% (61/67) | 75% (50/67) | 74% (46/62) | 9 of 50 | 52.8 |  |
| de | 91% (61/67) | 75% (50/67) | 79% (58/73) | 7 of 50 | 61.5 | 63.9 |
| es | 84% (56/67) | 66% (44/67) | 79% (55/70) | 5 of 44 | 55.1 | 71.0 |
| fr | 84% (56/67) | 67% (45/67) | 81% (57/70) | 6 of 45 | 68.5 | 69.6 |
| hi | 93% (62/67) | 70% (47/67) | 78% (49/63) | 6 of 47 | 56.4 |  |
| ja | 93% (62/67) | 79% (53/67) | 67% (46/69) | 12 of 53 | 28.3 |  |
| ko | 93% (62/67) | 75% (50/67) | 70% (48/69) | 10 of 50 | 31.3 |  |
| pl | 91% (61/67) | 75% (50/67) | 81% (59/73) | 6 of 50 | 50.1 | 65.5 |
| ru | 93% (62/67) | 73% (49/67) | 86% (62/72) | 3 of 49 | 54.2 |  |
| zh | 93% (62/67) | 73% (49/67) | 74% (51/69) | 8 of 49 | 22.7 |  |

### Cost

Rates come from the reference sentences, after the model is loaded. Load time is paid once per run and language. Wall time depends on what else the machine is doing; CPU time is the steadier number. A language whose wall time is far above the others with a similar CPU time was slowed by other work.

| Language | Load, s | Wall s per 1,000 characters | CPU s per 1,000 characters | Peak memory, MB | Model on disk, MB |
| --- | --- | --- | --- | --- | --- |
| ar | 3.6 | 37.7 | 113.2 | 2677 | 870 |
| de | 2.9 | 26.8 | 92.3 | 3901 | 870 |
| es | 2.2 | 23.0 | 80.9 | 4615 | 870 |
| fr | 3.2 | 37.0 | 101.0 | 3815 | 870 |
| hi | 2.4 | 25.0 | 87.3 | 4169 | 870 |
| ja | 3.1 | 21.9 | 75.8 | 3218 | 870 |
| ko | 2.0 | 21.7 | 75.6 | 3712 | 870 |
| pl | 84.8 | 25.8 | 90.2 | 2922 | 870 |
| ru | 2.3 | 26.7 | 93.7 | 4276 | 870 |
| zh | 2.3 | 18.7 | 65.7 | 3942 | 870 |

A whole app translated from nothing, at an assumed 40 characters per message. Later runs translate only new and changed text.

| Messages | Wall time, 1 language | Wall time, 10 languages | CPU hours, 10 languages |
| --- | --- | --- | --- |
| 300 | 5 min | 53 min | 2.92 |
| 3,000 | 53 min | 8.8 h | 29.19 |
| 30,000 | 8.8 h | 88.1 h | 291.86 |

### Checks passed by suite

A suite without checks shows how many of its texts were saved.

| Suite | ar | de | es | fr | hi | ja | ko | pl | ru | zh |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| legal | 92% (12/13) | 94% (17/18) | 94% (17/18) | 89% (16/18) | 100% (13/13) | 80% (12/15) | 100% (15/15) | 94% (17/18) | 100% (17/17) | 93% (14/15) |
| business | 100% (17/17) | 90% (18/20) | 95% (19/20) | 90% (18/20) | 89% (16/18) | 79% (15/19) | 74% (14/19) | 95% (19/20) | 95% (19/20) | 95% (18/19) |
| plurals | 100% (4/4) | 100% (4/4) | 100% (1/1) | 100% (1/1) | 100% (4/4) | 100% (4/4) | 100% (4/4) | 100% (4/4) | 100% (4/4) | 100% (4/4) |
| markup | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved | 2 of 6 saved |
| labels | 17% (1/6) | 33% (3/9) | 22% (2/9) | 44% (4/9) | 33% (2/6) | 11% (1/9) | 22% (2/9) | 22% (2/9) | 33% (3/9) | 22% (2/9) |
| terms | 27% (3/11) | 64% (7/11) | 64% (7/11) | 82% (9/11) | 36% (4/11) | 55% (6/11) | 36% (4/11) | 73% (8/11) | 82% (9/11) | 36% (4/11) |
| tone | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) |
| embedded | 80% (8/10) | 80% (8/10) | 80% (8/10) | 80% (8/10) | 90% (9/10) | 70% (7/10) | 80% (8/10) | 80% (8/10) | 90% (9/10) | 80% (8/10) |

### Form of "you"

Texts that address the reader formally or informally. An app should use one form.

| Language | Formal | Informal | Both in one text |
| --- | --- | --- | --- |
| de | 24 | 2 | 2 |
| fr | 16 | 1 | 2 |
| ru | 13 | 3 | 0 |

## opus-mt

Model: `Xenova/opus-mt-en-*`.

"Translated": texts the model took; the rest go to the next model in the list or wait for a person. "Accepted": saved without review. "Accepted but wrong": accepted by the checker, yet a check below failed, so it would ship.

| Language | Translated | Accepted | Checks passed | Accepted but wrong | chrF general | chrF legal |
| --- | --- | --- | --- | --- | --- | --- |
| ar | 91% (61/67) | 64% (43/67) | 48% (30/62) | 15 of 43 | 52.9 |  |
| de | 91% (61/67) | 76% (51/67) | 89% (65/73) | 3 of 51 | 63.9 | 70.3 |
| es | 84% (56/67) | 63% (42/67) | 81% (57/70) | 5 of 42 | 54.2 | 74.0 |
| fr | 84% (56/67) | 63% (42/67) | 87% (61/70) | 3 of 42 | 67.1 | 72.7 |
| hi | 93% (62/67) | 60% (40/67) | 40% (25/63) | 18 of 40 | 34.5 |  |
| ja | Opus-MT has no usable Japanese model | | | | | |
| ko | Opus-MT has no model from en to ko, or it could not be downloaded | | | | | |
| pl | Opus-MT has no model from en to pl, or it could not be downloaded | | | | | |
| ru | 93% (62/67) | 70% (47/67) | 67% (48/72) | 13 of 47 | 52.8 |  |
| zh | 93% (62/67) | 69% (46/67) | 58% (40/69) | 14 of 46 | 27.6 |  |

### Cost

Rates come from the reference sentences, after the model is loaded. Load time is paid once per run and language. Wall time depends on what else the machine is doing; CPU time is the steadier number. A language whose wall time is far above the others with a similar CPU time was slowed by other work.

| Language | Load, s | Wall s per 1,000 characters | CPU s per 1,000 characters | Peak memory, MB | Model on disk, MB |
| --- | --- | --- | --- | --- | --- |
| ar | 1.1 | 2.5 | 10.8 | 816 | 112 |
| de | 1.0 | 2.3 | 9.9 | 772 | 106 |
| es | 0.8 | 2.5 | 11.0 | 838 | 114 |
| fr | 1.1 | 2.8 | 12.1 | 810 | 108 |
| hi | 0.7 | 2.4 | 10.5 | 817 | 111 |
| ru | 0.7 | 2.8 | 12.3 | 819 | 112 |
| zh | 1.0 | 2.2 | 9.6 | 933 | 114 |

A whole app translated from nothing, at an assumed 40 characters per message. Later runs translate only new and changed text.

| Messages | Wall time, 1 language | Wall time, 7 languages | CPU hours, 7 languages |
| --- | --- | --- | --- |
| 300 | 30 s | 3 min | 0.25 |
| 3,000 | 5 min | 35 min | 2.54 |
| 30,000 | 50 min | 5.8 h | 25.41 |

### Checks passed by suite

A suite without checks shows how many of its texts were saved.

| Suite | ar | de | es | fr | hi | ru | zh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| legal | 69% (9/13) | 100% (18/18) | 83% (15/18) | 94% (17/18) | 46% (6/13) | 94% (16/17) | 87% (13/15) |
| business | 59% (10/17) | 95% (19/20) | 90% (18/20) | 95% (19/20) | 44% (8/18) | 85% (17/20) | 53% (10/19) |
| plurals | 100% (4/4) | 100% (4/4) | 100% (1/1) | 100% (1/1) | 100% (4/4) | 100% (4/4) | 100% (4/4) |
| markup | 1 of 6 saved | 2 of 6 saved | 2 of 6 saved | 1 of 6 saved | 0 of 6 saved | 2 of 6 saved | 1 of 6 saved |
| labels | 0% (0/6) | 56% (5/9) | 56% (5/9) | 44% (4/9) | 67% (4/6) | 56% (5/9) | 44% (4/9) |
| terms | 18% (2/11) | 82% (9/11) | 82% (9/11) | 100% (11/11) | 0% (0/11) | 9% (1/11) | 27% (3/11) |
| tone | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) | 100% (1/1) |
| embedded | 40% (4/10) | 90% (9/10) | 80% (8/10) | 80% (8/10) | 20% (2/10) | 40% (4/10) | 50% (5/10) |

### Form of "you"

Texts that address the reader formally or informally. An app should use one form.

| Language | Formal | Informal | Both in one text |
| --- | --- | --- | --- |
| de | 27 | 1 | 0 |
| fr | 16 | 1 | 0 |
| ru | 13 | 4 | 1 |

## Accepted but wrong

Every translation the checker accepted although a check failed. These would ship without review.

| Engine | Language | Case | Failed check | Translation |
| --- | --- | --- | --- | --- |
| firefox | ar | terms/linear | keep Notion; keep Slack; keep Linear | تتوفر الدمجات الخطية والتكاميل في خطة العمل. |
| firefox | de | terms/linear | keep Notion | Vorstellungs-, Slack- und Linear-Integrationen sind im Business-Plan verfügbar. |
| firefox | es | legal/complaint | term supervisory authority | Usted tiene derecho a presentar una queja ante una autoridad de supervisión. |
| firefox | es | terms/linear | keep Notion; keep Linear | Noción, Slack y integraciones lineales están disponibles en el plan de negocio. |
| firefox | fr | terms/linear | keep Notion | Des intégrations de notion, Slack et Linear sont disponibles sur le plan d'affaires. |
| firefox | hi | legal/company-register | keep HRB 123456 B | Acme GmbH एचआरबी 123456 बी के तहत बर्लिन-चार्लोटनबर्ग के स्थानीय न्यायालय के साथ पंजीकृत है। |
| firefox | hi | terms/linear | keep Notion; keep Slack; keep Linear | व्यवसाय योजना पर धारणा, स्लैक और रैखिक एकीकरण उपलब्ध हैं। |
| firefox | hi | terms/stripe | keep Stripe | स्ट्राइप सभी भुगतानों को सुरक्षित रूप से संसाधित करता है। |
| firefox | hi | terms/plan-name | keep Pro | असीमित परियोजनाओं को प्राप्त करने के लिए प्रो में अपग्रेड करें। |
| firefox | ja | legal/company-register | keep HRB 123456 B | Acme GmbHは、HRTB 123456 Bに基づき、ベルリン・シャルロッテンブルク地方裁判所に登録されています。 |
| firefox | ko | legal/accept-terms | term privacy | 계정을 만들면 귀하는 당사의 서비스 약관에 동의하고 당사의 개인 정보 보호 정책을 인정합니다. |
| firefox | ko | terms/stripe | keep Stripe | 스트라이프는 모든 결제를 안전하게 처리합니다. |
| firefox | pl | legal/complaint | term supervisory authority | Masz prawo do wniesienia skargi do organu nadzorczego. |
| firefox | pl | legal/company-register | keep HRB 123456 B | Acme GmbH jest zarejestrowana w Sądzie Lokalnym w Berlinie-Charlottenburgu pod HB 123456 B. |
| firefox | ru | terms/linear | keep Notion | В бизнес-плане доступны интеграция Slack и Linear. |
| firefox | zh | terms/linear | keep Linear | Notion、Slack和线性集成可在业务计划中使用。 |
| nllb | ar | legal/governing-law | term Germany | يتنظم هذا الاتفاق بموجب قوانين الجمهورية الاتحادية الألمانية. محاكم برلين هي ذات اختصاص حصري. |
| nllb | ar | terms/linear | keep Notion; keep Slack; keep Linear | فكرة، التكاملات السلبية والخطية متاحة في خطة الأعمال. |
| nllb | ar | terms/stripe | keep Stripe | سترايب تقوم بمعالجة جميع المدفوعات بأمان |
| nllb | ar | terms/command | keep npm install | تشغيل تنصيب npm لتحديث CLI. |
| nllb | ar | terms/shortcut | term shortcut | اضغط على كترل+ ك لفتح قائمة الأوامر. |
| nllb | ar | terms/plan-name | keep Pro | قم بتحديثك إلى "بروف" للحصول على مشاريع غير محدودة |
| nllb | ar | terms/domain | keep docs.acme.dev | قم بزيارة doc.acme.dev للحصول على تعليمات الإعداد. |
| nllb | ar | embedded/file-and-email | keep report_2026.pdf | أرسل ملف تقرير_2026.pdf إلى finance@acme.example. |
| nllb | ar | embedded/mixed-quote | keep wireless headphones | نتائج البحث عن " سماعات الرأس اللاسلكية " في الإلكترونيات |
| nllb | de | legal/right-of-withdrawal | term withdrawal | Sie haben das Recht, diesen Vertrag innerhalb von 14 Tagen ohne Angabe eines Grunds zu kündigen. |
| nllb | de | business/free-shipping | term dollars | Kostenloser Versand bei Bestellungen über 50. |
| nllb | de | terms/linear | keep Notion; keep Linear | Vorstellung, Slack- und Lineare-Integrationen sind im Geschäftsplan verfügbar. |
| nllb | de | terms/command | keep npm install | Führen Sie die Installation von npm aus, um die CLI zu aktualisieren. |
| nllb | de | terms/domain | keep docs.acme.dev | Besuchen Sie doc.acme.dev für Anleitungen zum Setup. |
| nllb | de | embedded/file-and-email | keep report_2026.pdf | Senden Sie die Datei-Bericht_2026.pdf an finance@acme.example. |
| nllb | de | embedded/mixed-quote | keep wireless headphones | Suchergebnisse für "drahtlose Kopfhörer" in Elektronik. |
| nllb | es | legal/right-of-withdrawal | term withdrawal | Tiene derecho a retirarse de este contrato en un plazo de catorce días sin dar ninguna razón. |
| nllb | es | terms/linear | keep Notion; keep Linear | Noción, Slack e integraciones lineales están disponibles en el plan de negocios. |
| nllb | es | terms/command | keep npm install | Ejecutar la instalación npm para actualizar el CLI. |
| nllb | es | terms/domain | keep docs.acme.dev | Visite doc.acme.dev para obtener instrucciones de configuración. |
| nllb | es | embedded/mixed-quote | keep wireless headphones | Resultados de búsqueda de "auriculares inalámbricos" en Electrónica. |
| nllb | fr | legal/complaint | term supervisory authority | Vous avez le droit de déposer une plainte auprès d'une autorité de surveillance. |
| nllb | fr | legal/right-of-withdrawal | term withdrawal | Vous avez le droit de vous retirer de ce contrat dans les quatorze jours sans donner de raison. |
| nllb | fr | terms/linear | keep Notion | Les intégrations Slack et Linear sont disponibles dans le plan d'affaires. |
| nllb | fr | terms/command | keep npm install | Exécutez l'installation npm pour mettre à jour les CLI. |
| nllb | fr | embedded/file-and-email | keep report_2026.pdf | Envoyer le dossier rapport_2026.pdf à l'adresse finance@acme.example. |
| nllb | fr | embedded/mixed-quote | keep wireless headphones | Résultats de recherche pour "écouteurs sans fil" dans Electronics. |
| nllb | hi | terms/linear | keep Notion; keep Slack; keep Linear | व्यवसाय योजना में स्लैक और रैखिक एकीकरण उपलब्ध हैं। |
| nllb | hi | terms/stripe | keep Stripe | स्ट्राइप सभी भुगतानों को सुरक्षित रूप से संसाधित करता है। |
| nllb | hi | terms/command | keep npm install | सीआईएल को अद्यतन करने के लिए एनपीएम स्थापना चलाएं. |
| nllb | hi | terms/plan-name | keep Pro | असीमित परियोजनाओं के लिए प्रो में अपग्रेड करें। |
| nllb | hi | terms/domain | keep docs.acme.dev | स्थापना निर्देश के लिए doc.acme.dev पर जाएं। |
| nllb | hi | embedded/file-and-email | keep report_2026.pdf | फ़ाइल रिपोर्ट_2026.pdf को finance@acme.example पर भेजें। |
| nllb | ja | legal/accept-terms | term terms | アカウントを作成することで,お客様は当社のサービス条件に同意し,当社のプライバシーポリシーを承認します. |
| nllb | ja | legal/withdraw-consent | term consent | 許可をいつでも撤回することができます. 撤回は,撤回前に実施された処理の合法性に影響を与えません. |
| nllb | ja | legal/liability-cap | term liability | 法律により許容される最大限度では,当社の総負責は,請求前の12ヶ月で支払った金額を超えない. |
| nllb | ja | business/address | keep Acme Logistics GmbH; keep Friedrichstraße 123 | 返品をドイツのアクミー・ロジスティック GmbH,フリードリヒストラース 123,10117ベルリンに送る. |
| nllb | ja | business/vat-included | term VAT | すべての価格には19%の税税が含まれています. |
| nllb | ja | business/refund-window | term business days | 返済は5~7日間のうちに処理されます. |
| nllb | ja | terms/linear | keep Notion; keep Slack; keep Linear | 概念,スラックおよび線形統合はビジネスプランで利用可能である. |
| nllb | ja | terms/command | keep npm install | CLIを更新するために npm インストールを実行します. |
| nllb | ja | terms/plan-name | keep Pro | プロジェクトを無制限にアップグレードする |
| nllb | ja | embedded/file-and-email | keep report_2026.pdf | ファイルレポート_2026.pdfを finance@acme.exampleに送信する. |
| nllb | ja | embedded/api-key | keep sk_live_ | スク_ライブ_ で始まる API キーを使います. |
| nllb | ja | embedded/mixed-quote | keep wireless headphones | 電子で"無線ヘッドホン"の検索結果 |
| nllb | ko | business/address | keep Acme Logistics GmbH; keep Friedrichstraße 123 | 환불을 독일의 프리드리히 스트레이스 123, 10117 베를린에 보내십시오. |
| nllb | ko | business/vat-included | term VAT | 모든 가격에는 19%의 mom가 포함되어 있습니다. |
| nllb | ko | business/refund-window | term business days | 환불은 5~7일 이내에 처리됩니다. |
| nllb | ko | terms/wallets | keep Apple Pay; keep Google Pay | 애플 페이 또는 구글 페이로 지불하세요. |
| nllb | ko | terms/linear | keep Notion; keep Linear | 개념, Slack 및 선형 통합은 비즈니스 계획에서 사용할 수 있습니다. |
| nllb | ko | terms/stripe | keep Stripe | 스트라이프는 모든 결제를 안전하게 처리합니다. |
| nllb | ko | terms/command | keep npm install | CLI를 업데이트하기 위해 npm 설치를 실행하십시오. |
| nllb | ko | terms/plan-name | keep Pro | 프로로 업그레이드해서 무한한 프로젝트를 받을 수 있습니다. |
| nllb | ko | embedded/file-and-email | keep report_2026.pdf | 파일 보고서_2026.pdf를 finance@acme.example에 보내십시오. |
| nllb | ko | embedded/mixed-quote | keep wireless headphones | 전자에서 "무선 헤드폰"을 검색한 결과 |
| nllb | pl | legal/complaint | term supervisory authority | Masz prawo złożyć skargę do organu nadzorczego. |
| nllb | pl | terms/linear | keep Notion | Pojęcie, integracje Slack i Linear są dostępne w planie biznesowym. |
| nllb | pl | terms/command | keep npm install | Uruchomić instalację npm do aktualizacji CLI. |
| nllb | pl | terms/domain | keep docs.acme.dev | Wytyczne dotyczące konfiguracji należy odwiedzić na stronie doc.acme.dev. |
| nllb | pl | embedded/file-and-email | keep report_2026.pdf | Wysyłać raport_2026.pdf na adres finance@acme.example. |
| nllb | pl | embedded/mixed-quote | keep wireless headphones | Wyniki wyszukiwania "prze słuchawki bezprzewodowe" w Elektronikach. |
| nllb | ru | terms/linear | keep Notion | Понятие, Slack и Linear интегрированы в бизнес-плане. |
| nllb | ru | terms/command | keep npm install | Запустить npm установку для обновления CLI. |
| nllb | ru | embedded/mixed-quote | keep wireless headphones | Результаты поиска "бедровые наушники" в электронной почте. |
| nllb | zh | legal/company-register | keep Acme GmbH | 据报道,该公司的公司已在柏林-查洛顿堡地方法院注册,以HRB 123456 B为名. |
| nllb | zh | terms/wallets | keep Apple Pay; keep Google Pay | 使用果支付或谷歌支付. |
| nllb | zh | terms/linear | keep Notion; keep Linear | 概念,Slack和线性集成可在商业计划中使用. |
| nllb | zh | terms/stripe | keep Stripe | 斯泰尔普将所有支付都进行安全处理. |
| nllb | zh | terms/command | keep npm install | 运行 npm 安装更新CLI. |
| nllb | zh | terms/plan-name | keep Pro | 升级到专业,以获得无限项目. |
| nllb | zh | embedded/file-and-email | keep report_2026.pdf | 发送文件报告_2026.pdf到 finance@acme.example. |
| nllb | zh | embedded/mixed-quote | keep wireless headphones | 在电子中搜索"无线耳机"的结果. |
| opus-mt | ar | legal/accept-terms | term privacy | بإنشاء حساب، توافق على شروط الخدمة وتعترف بسياستنا الخاصة |
| opus-mt | ar | legal/termination | term terminate | يجوز لأي من الطرفين أن ينهي هذا الاتفاق بإشعار كتابي مدته 30 يوما. |
| opus-mt | ar | legal/company-register | keep Acme GmbH; keep HRB 123456 B | أكمي غمب هي مسجلة لدى المحكمة المحلية في برلين - تشارلوتنبرغ تحت HRB 123456B. |
| opus-mt | ar | business/vat-id | keep DE123456789 | رقم تعريفنا على VAT هو DI123456789. |
| opus-mt | ar | business/address | keep Acme Logistics GmbH; keep Friedrichstraße 123 | "أرسلوا إلى "أكمي لوجيستيز جيمب هيه "فريدمستراي 123, 10117 برلين, ألمانيا |
| opus-mt | ar | business/vat-included | term VAT | جميع الأسعار تتضمن 19% من القيمة المضافة |
| opus-mt | ar | terms/wallets | keep Apple Pay; keep Google Pay | الدفع مع شركة " آبل باي " أو " جوجل " |
| opus-mt | ar | terms/linear | keep Notion; keep Slack; keep Linear | ويمكن الاطلاع على دمجات في الخطة التجارية. |
| opus-mt | ar | terms/stripe | keep Stripe | (هـ) تجهيز جميع المدفوعات بأمان. |
| opus-mt | ar | terms/command | keep npm install | تنفيذ npm تثبيت إلى تحديث مُلَفّر. |
| opus-mt | ar | terms/plan-name | keep Pro | ترقية إلى برو للحصول على مشاريع غير محدودة. |
| opus-mt | ar | terms/domain | keep docs.acme.dev | زيارة للدكتارات. أكمي. دييف لأوامر التثبيت. |
| opus-mt | ar | embedded/version | digits (lost 2.4, 1); keep 2.4.1 | ويمكن الآن الحصول على أيوس وأندرويد. |
| opus-mt | ar | embedded/api-key | keep sk_live_ | إستعمل API مفتاح مع. |
| opus-mt | ar | embedded/mixed-quote | keep wireless headphones | نتائج البحث عن "الهواتف بلا أسلاك" في الإلكترونيات. |
| opus-mt | de | terms/linear | keep Notion | Die Begriffe Slack, Slack und Linear sind im Businessplan verfügbar. |
| opus-mt | de | terms/command | keep npm install | Führen Sie npm installieren, um die CLI zu aktualisieren. |
| opus-mt | de | embedded/mixed-quote | keep wireless headphones | Suchergebnisse für "wireless headsets" in Electronics. |
| opus-mt | es | legal/complaint | term supervisory authority | Tiene derecho a presentar una reclamación ante una autoridad de supervisión. |
| opus-mt | es | legal/right-of-withdrawal | term withdrawal | Tiene derecho a retirarse de este contrato dentro de los catorce días sin dar ninguna razón. |
| opus-mt | es | terms/linear | keep Linear | Notion, Slack y las integraciones lineales están disponibles en el plan de negocio. |
| opus-mt | es | terms/command | keep npm install | Ejecute la instalación npm para actualizar el CLI. |
| opus-mt | es | embedded/mixed-quote | keep wireless headphones | Resultados de búsqueda para "Auriculares inalámbricos" en Electrónica. |
| opus-mt | fr | legal/right-of-withdrawal | term withdrawal | Vous avez le droit de vous retirer de ce contrat dans les quatorze jours sans donner de raison. |
| opus-mt | fr | embedded/file-and-email | keep report_2026.pdf | Envoyez le rapport de fichier_2026.pdf à finance@acme.example. |
| opus-mt | fr | embedded/mixed-quote | keep wireless headphones | Résultats de recherche pour "écouteurs sans fil" en Electronique. |
| opus-mt | hi | legal/accept-terms | term terms | एक खाते में आकर आप सेवा के हमारे पद पर सहमत हैं और हमारी गोपनीयता नीति स्वीकार करते हैं । |
| opus-mt | hi | legal/withdraw-consent | term consent | आप शायद किसी भी समय अपनी राय बदल दें । सुधार करने से पहले ही जाँच करने की आदत नहीं पड़ती । |
| opus-mt | hi | legal/termination | term terminate | या तो पार्टी 30 दिन के लिखित सूचना के साथ इस मसौदा को बन्द कर सकती है. |
| opus-mt | hi | legal/liability-cap | term liability | कानून के आधार पर दी गयी अधिकतम सीमा तक, हमारा पूरा दोष उस रकम से बढ़कर नहीं जो आपने पिछले बारह महीनों में दिया था । |
| opus-mt | hi | legal/payment-obligation | term invoice | मनपसंद ग्राहक 14 दिन की रसीद के भीतर सब को रोटी दे। |
| opus-mt | hi | business/address | keep Acme Logistics GmbH; keep Friedrichstraße 123 | ADYYLLL TAN लॉग्स जीम्बी, फिकम्पिक 123, 10117 बर्लिन, जर्मनी में वापस भेजें. |
| opus-mt | hi | business/us-date | keep A-48213 | आदेश ए-48213 2लैंड २,२०/२०26 पर. |
| opus-mt | hi | terms/wallets | keep Apple Pay; keep Google Pay | सेप्पल पैसे या गूगल भुगतान से भरें. |
| opus-mt | hi | terms/linear | keep Notion; keep Slack; keep Linear | नैटली, ब्लू और लीनियर संयोजन व्यापार योजना पर उपलब्ध हैं. |
| opus-mt | hi | terms/stripe | keep Stripe | सभी तरह से भुगतान की प्रक्रिया. |
| opus-mt | hi | terms/github | keep GitHub | Git खाता को भण्डार से कनेक्ट करें. |
| opus-mt | hi | terms/command | keep npm install | क्लिक I अद्यतन करने के लिए nm संस्थापित करें. |
| opus-mt | hi | terms/shortcut | term shortcut | कमांड मेन्यू खोलने के लिए कंट्रोल+K दबाएँ. |
| opus-mt | hi | terms/plan-name | keep Pro | असीमित परियोजना प्राप्त करने के लिए अद्यतन. |
| opus-mt | hi | terms/domain | keep docs.acme.dev | निर्देश सेट के लिए +2 देखें. |
| opus-mt | hi | embedded/version | digits (lost 2.4); keep 2.4.1 | संस्करण 2. 4. 1 अब आईएस तथा एंडोडी के लिए उपलब्ध है. |
| opus-mt | hi | embedded/api-key | keep sk_live_ | एपीआई कुंजी का प्रयोग करें जो कि  पहिले से मौजूद है _sk_ |
| opus-mt | hi | embedded/mixed-quote | keep wireless headphones | इलेक्ट्रॉनिक सहायताओं में "स्टिफ़ोटल फोन" के लिए खोज परिणाम. |
| opus-mt | ru | legal/legal-basis | term GDPR | Мы обрабатываем ваши личные данные согласно статье 6(1)(b) ВВП, чтобы выполнить наш контракт с вами. |
| opus-mt | ru | business/address | keep Friedrichstraße 123 | Отправьте обратно в Acme Logistics GmbH, Фридрихстрайте 123, 10117 Берлин, Германия. |
| opus-mt | ru | terms/wallets | keep Apple Pay | Плати с Apple или Google Pay. |
| opus-mt | ru | terms/linear | keep Notion; keep Slack; keep Linear | В бизнес-плане предусмотрены интеграционные варианты новации, слака и линейных связей. |
| opus-mt | ru | terms/stripe | keep Stripe | Взрывной процесс обработки всех платежей надежно. |
| opus-mt | ru | terms/github | keep GitHub | Соедините свой счет с импортными хранилищами. |
| opus-mt | ru | terms/command | keep npm install | Запустить установку Npm для обновления CLI. |
| opus-mt | ru | terms/shortcut | term shortcut | Нажмите на "2.2+K" для открытия меню команд. |
| opus-mt | ru | terms/plan-name | keep Pro | Модернизация в про, чтобы получить неограниченные проекты. |
| opus-mt | ru | terms/domain | keep docs.acme.dev | Посетите инструкции по подготовке документов. |
| opus-mt | ru | embedded/version | digits (lost 2.4, 1); keep 2.4.1 | Версия 2-0, сейчас доступна для iOS и Android. |
| opus-mt | ru | embedded/api-key | keep sk_live_ | Используйте ключ API, который начинается со ck_live_. |
| opus-mt | ru | embedded/mixed-quote | keep wireless headphones | Результаты поиска "беспроводных наушников" в электронике. |
| opus-mt | zh | legal/accept-terms | term terms | 通过开立账户 你同意我们的服务条件 承认我们的隐私政策 |
| opus-mt | zh | legal/legal-basis | term GDPR | 我们根据《公约》第6条第1款(b)项处理你的个人资料,以便履行我们与你签订的合同。 |
| opus-mt | zh | business/address | keep Acme Logistics GmbH; keep Friedrichstraße 123 | 向德国柏林弗里德里希斯特拉涅州艾克后勤集团 123,10117发回回 |
| opus-mt | zh | business/vat-included | digits (lost 19) | 所有价格包括增值税。 |
| opus-mt | zh | business/quantity-discount | digits (lost 3, 15); avoid save as storing | 买三家或三家以上 并保存 。 |
| opus-mt | zh | terms/wallets | keep Apple Pay; keep Google Pay | 以苹果付费或谷歌付费支付。 |
| opus-mt | zh | terms/linear | keep Notion; keep Slack; keep Linear | 业务计划中载有关于点子、黑和线性整合的内容。 |
| opus-mt | zh | terms/stripe | keep Stripe | 平面处理所有付款,并安全处理。 |
| opus-mt | zh | terms/command | keep npm install | 运行 npm 安装以更新 CLI 。 |
| opus-mt | zh | terms/domain | keep docs.acme.dev | 访问医生 ACME. dev 以获取设置指令 |
| opus-mt | zh | embedded/file-and-email | keep report_2026.pdf; keep finance@acme.example | 发送文件报告_ 2026. pdf 至 Finance@acme.example 。 |
| opus-mt | zh | embedded/one-time-code | digits (lost 482913, 10) | 你的密码是482913 十分钟后到期 |
| opus-mt | zh | embedded/api-key | keep sk_live_ | 使用 sk_ live_ 开头的 API 键。 |
| opus-mt | zh | embedded/mixed-quote | keep wireless headphones | 电子系统“无线耳机”的搜索结果。 |
