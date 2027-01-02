---
"blank-translation": patch
---

Vitest no longer waits 10 seconds at the end of a run in a Vite app with the plugin, and the HTML in your tests no longer has the marks of the in-app editor. The editor is off in Vitest.

React types in this package no longer turn into `any` with pnpm's global virtual store. `@types/react` is now an optional peer dependency, so that TypeScript finds the one of your app.
