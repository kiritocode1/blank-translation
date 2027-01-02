---
"blank-translation": minor
---

`translate`, `check` and the bundler plugins show every `<T>` and `t()` that cannot be translated, not only the first one. Each has its place, its code and how to write it, such as `<Plural value={n} ...>` for `{n === 1 ? '' : 's'}`. A `<T>` that holds only a variable, such as `<T>{title}</T>`, now gives a warning, because nothing in it is translated.
