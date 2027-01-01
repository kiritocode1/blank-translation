---
"blank-translation": minor
---

**Breaking for your own models that are not a plain function.** A model now says what it is: what it `reads`, `'messages'` or `'sentences'`, and where it `runsOn`, `'service'` or `'computer'`. A plain function works as before and is a hosted model that reads messages.

`sentenceModel(translate, { local: true })` is removed. Write `{ reads: 'sentences', runsOn: 'computer', translate }`, or `runsOn: 'service'` for a translation API. A function with `local` or `usesContext` set on it becomes an object in the same way. These fields, and `hasFallback` in a request, no longer exist: the library decides itself what to send to a sentence model.

`localModel()` returns such an object, so it can no longer be called as a function. The types `SentenceModel`, `MessageModel`, `SentenceTranslator` and `MessageTranslator` come from `blank-translation`.
