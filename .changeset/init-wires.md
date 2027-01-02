---
"blank-translation": minor
---

`init` also puts the provider into your app: around the content of `<body>` in the root layout of Next.js, and around what the entry of a Vite app renders. What is left is to wrap your text. When it cannot tell where the provider belongs, it prints the step as before.

`locales.load()` takes a list, such as `locales.load(navigator.languages)`, and finds the closest language: `de-AT` gives `de`, and `pt` gives `pt-BR`, when your app has only those.
