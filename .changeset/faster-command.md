---
"blank-translation": patch
---

The command uses less CPU time. In a test app with 2,000 files and 2,500 texts, `check` takes 1.0 seconds instead of 1.6, and a full `translate` spends 2.4 seconds on its own work instead of 3.9. In a build without a local model, the translation step now takes 0.1 seconds instead of 0.6, because it no longer reads your source files first.
