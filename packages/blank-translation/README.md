<a href="https://github.com/kiritocode1/blank-translation"><img alt="Blank Translation" src="https://raw.githubusercontent.com/kiritocode1/blank-translation/main/.github/assets/banner-dark.png"></a>

**Translate your React app with your own model.** Wrap text in `<T>`, run one command, and commit the translations. There is no account to create and no translation service to depend on.

```sh
npm install blank-translation
npx blank-translation init --locale pl --locale ja
```

```tsx
import { Plural, T } from 'blank-translation/react';

<T>
  Hello <b>{user.name}</b>, you have{' '}
  <a href="/inbox">
    <Plural value={count} one="# message" other="# messages" />
  </a>
  .
</T>;
```

```sh
npx blank-translation find        # lists the text that is not wrapped yet
npx blank-translation translate
```

- Works with Next.js and Vite, in server and client components
- In Next.js, each page contains only its own messages
- Translates with the Claude Code, Codex or OpenCode you are signed in to, a small model on your computer, any AI SDK model or your own function
- Every answer is checked for lost variables, elements and plural forms before it is saved
- Adds 2.4 KB to the browser bundle, compressed

**How to wrap each kind of text, for people and coding agents: [GUIDE.md](https://github.com/kiritocode1/blank-translation/blob/main/packages/blank-translation/GUIDE.md)**, also in `node_modules/blank-translation/GUIDE.md`.

This is early. The API may still change, so pin the version you use.

[Quick start and documentation](https://github.com/kiritocode1/blank-translation#quick-start)
