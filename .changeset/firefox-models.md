---
"blank-translation": minor
---

`localModel()` now translates with the models that Firefox uses, and needs no other package. Before, its default was NLLB, which needed `@huggingface/transformers` and a download of 900 MB, and did not allow commercial use. A Firefox model is 20 to 60 MB per language and its licence allows commercial use.

In the benchmark of ten languages, 3.4% of the accepted texts failed a check, against 16% for NLLB. On an Apple M2, 20 new messages in 10 languages take about 6 seconds instead of 222, and the peak memory is 0.3 GB instead of 4.5 GB.

The Firefox models translate only from or to English. For other pairs, or to keep the old behavior, use `localModel({ engine: 'nllb' })`. Translations that are already in your locale files do not change.

A local model's texts are now saved four times a second instead of one by one.
