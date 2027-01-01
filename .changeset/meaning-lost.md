---
'blank-translation': patch
---

An optional meaning check: `meaning: labseMeaning()` in the setup file, with `labseMeaning` from `blank-translation/local`. It compares each accepted translation with its source using LaBSE on this computer, and a translation that scores under its language's bar waits for review with the new issue code `meaning-lost`. It catches most dropped sentences and clauses, and some changed conditions, times and lost negations; it does not see who did what to whom. It skips short labels and plural or select messages, never rejects and never asks the model again. If the check cannot run, such as after a failed download, the translations are kept and wait for review. It needs `@huggingface/transformers` and downloads 472 MB once. `MeaningCheck` is exported for your own check.
