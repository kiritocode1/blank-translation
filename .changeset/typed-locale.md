---
"blank-translation": minor
---

`useLocale()` and `getLocale()` return the type of your own languages, such as `'en' | 'pl' | 'ja'`, instead of `string`. The new type `AppLocale` names it. It comes from the generated `locales/index.ts`, so run `npx blank-translation translate` once after the update. Until then the type stays `string`.

After that, comparing the language with one that your app does not have is a type error.
