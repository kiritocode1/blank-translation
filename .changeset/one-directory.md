---
"blank-translation": minor
---

The Vite and Next.js plugins read `directory` from your `translation.ts`, so you set the folder of the translation files once. Before, each plugin needed it too. A Vite app that set it only in `translation.ts` got no warning, and its browser bundle contained every source text and every translation that still waited for review.

If `directory` in `translation.ts` is computed, the plugin stops with an error that says what to do. The `directory` option of the plugins still works and wins, for a setup file with another name.
