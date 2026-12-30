---
'blank-translation': minor
---

Edit translations in your app while it runs. Add `<TranslationEditor />` from the new `blank-translation/editor` entry inside your provider.

- In development, a tile in the corner opens a toolbar and a panel that lists the texts of the page, with a tag on each one that needs a person. The toolbar, the panel and the pick tool are copied from glimse (MIT), and its notice ships in `THIRD_PARTY_NOTICES`.
- Pick a text on the page to open it in a panel beside it, with a field per plural form and live checks. ⌘↵ approves it, the page shows the new words, and the next text to check opens.
- While a text is open, the page shows its draft in every place of it, as you type, also for a text that a server component rendered. In development each `<T>` renders in a small client component for this, which `blank-translation/react/marker` exports.
- The editor renders in a shadow root, so the app's styles and its own stay apart. It needs `react-dom` 19, which is now a peer dependency.
- The Vite and Next.js plugins start `blank-translation edit` with the dev server, so it needs no setup. It listens on 127.0.0.1 only. In Next.js the page calls it there directly, because a rewrite would let other machines reach it; in Vite the dev server passes `/__blank-translation/*` on to it and refuses callers from other machines. The server also checks the host, a local origin and a token, and refuses writes that a page on another site could send.
- An editor save keeps fields a team added to an entry, such as a note.
- In development, each `<T>` renders inside a `<bt-t>` element with `display: contents`, which changes no layout, so the editor can find it. `editor: false` in the plugin options turns it all off.
