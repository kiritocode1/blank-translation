---
'blank-translation': minor
---

A build with a local model says what it does and keeps all its work.

- It prints the number of texts per language and the time limit at the start, and the progress every 15 seconds. At the time limit, it prints what is saved and what is missing for each language.
- Each text from a local model is saved when it is done. Before, a stop lost up to 20 texts per language.
- The translation stops when the bundler is stopped. Before, it went on alone and blocked the next run.
- `translate` has the new option `--time-limit <seconds>`, which the build uses. After Ctrl+C, it prints how many texts each language has.
