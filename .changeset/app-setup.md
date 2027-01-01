---
'blank-translation': patch
---

`init` prints steps that build in a new app. For a Next.js app that reads the language from a cookie, the provider goes inside `<Suspense>`, which `cacheComponents` needs. For a `[locale]` folder, it also prints `generateStaticParams`. For Vite, it names the entry file and imports `../locales` from `src`.
