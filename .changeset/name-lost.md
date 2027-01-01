---
'blank-translation': patch
---

A translation that changes a word the reader must see as written waits for review, with the new issue code `name-lost`. The checker keeps text shaped like code, such as `docs.acme.dev`, `sk_live_`, `GitHub`, `2.4.1`, `A-48213`, `⌘K`, `/remind`, `localhost:5173` or `@acme_help`; a command after "run" or "type", before a long option such as `--release`, at the start of the text or after a colon at its end; a word in capitals after "type"; and quoted text that the words before it say the user wrote, such as `No files match "invoice"`. It lets the translator change other quotes, such as button labels, titles and speech, and names written as plain words, which it does not guess. The rule guesses, so it never rejects a translation or asks the model to try again.
