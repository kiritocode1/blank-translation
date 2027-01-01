---
"blank-translation": minor
---

`t()` now reads the variables from its text, without a declaration or a generated file. `t('Search in {folder}')` is a type error without `folder` or with another name, and the value of a plural must be a number. Before, the page showed an empty space.

Giving `t` to a parameter such as `(text: string) => string` is a type error too. The bundler plugin cannot follow `t` there, so those texts stayed untranslated. Give the parameter the type `Translate`.

If you replace `t` in a test, a stand-in now needs a rest parameter: `const t: Translate = (text: string, ..._values: unknown[]) => text`.
