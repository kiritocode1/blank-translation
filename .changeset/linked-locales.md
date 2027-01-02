---
"blank-translation": patch
---

**If your `locales` folder is a link, such as one that several apps share, update and build again.** A Vite build of such an app contained every source text and every translation that still waited for review, because Vite names a file by its real path. Next.js was not affected.

On Windows, a build that is stopped no longer leaves the lock of the locale files behind.
