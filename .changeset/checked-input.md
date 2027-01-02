---
"blank-translation": patch
---

Wrong data stops where it comes in, with a message that says what is wrong:

- A sentence translator that returned text instead of a list could get one letter saved as a translation. Now the text fails with the reason.
- Each option of `blankTranslation()` is checked, so `include: '../ui'` or `directory: 3` is an error and not a later crash.
- A model function that returns a list or text is named as the cause, instead of "the model gave no answer".
- The editor answers a wrong request with 400, and a `tsconfig.json` with a broken alias no longer stops the command.
