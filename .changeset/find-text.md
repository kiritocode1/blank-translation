---
"blank-translation": minor
---

`npx blank-translation find` lists the text in your code that is not in `<T>` or `t()` yet, with its file and line. Text in an element with `translate="no"` is left out.

`check` now fails when the code has no `<T>` or `t()` at all. Before, it passed, which looked like a translated app. The command no longer prints a Node warning in an app whose `package.json` has no `"type"`, such as a new Next.js app. A wrong option shows the help of its command, and a missing `translation.ts` says how to create it.
