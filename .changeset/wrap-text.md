---
"blank-translation": minor
---

`npx blank-translation wrap` puts the text of your app into `<T>` and `t()` for you, and adds the imports. Your pages look the same as before. It leaves alone what needs a decision, such as a plural or one of two texts, and lists it with the reason. It changes only files without uncommitted changes, so that git can undo it, and `--dry-run` only shows what it would do.

So an existing app is translated with three commands: `init`, `wrap` and `translate`.
