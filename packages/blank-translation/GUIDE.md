# Using blank-translation

A short guide for people and for coding agents. It ships in the package, so it describes the version you have installed. Everything else is in the [README](https://github.com/kiritocode1/blank-translation#readme).

## The loop

```sh
npx blank-translation init --locale de --locale ja   # once: setup files, bundler plugin, provider
npx blank-translation wrap                            # wraps the text in your JSX, and lists what it leaves to you
npx blank-translation find                            # text that is not wrapped yet, with file and line
npx blank-translation translate                       # translates new text and saves it in locales/
npx blank-translation check                           # fails when something is missing or broken
```

1. Run `wrap`. It wraps every text where it is clear how, and your pages look the same as before. It changes only files without uncommitted changes, so git can undo it, and `--dry-run` only shows what it would do. Then wrap what it lists yourself, as shown below.
2. Run `translate`. It calls the model of `translation.ts`, and sends only new text.
3. Run `check`. Exit code 0 means every text has a good translation, in every language.
4. Run `find`. It also lists plain strings, such as a record of labels, which `wrap` does not change. It is done when only text is left that should stay as it is. Put `translate="no"` on an element with a name or a brand, and `find` leaves it out.

Each command has `--help`. Exit codes: 0 done, 1 a text failed, 2 a problem with the setup or the command.

Commit `translation.ts` and the `locales` folder. Do not edit `locales/index.ts`.

## How to write each kind of text

### A sentence, with its variables and links

Wrap the whole sentence once. Variables and elements stay as they are.

```tsx
import { T } from 'blank-translation/react';

export const Terms = ({ name }: { name: string }) => (
  <p>
    <T>
      {name}, read our <a href="/terms">terms</a> before you continue.
    </T>
  </p>
);
```

### An attribute, or any plain string

```tsx
import { useT } from 'blank-translation/react';

export function Search({ folder }: { folder: string }) {
  const t = useT();
  return <input placeholder={t('Search files')} aria-label={t('Search in {folder}', { folder })} />;
}
```

`useT()` works in client and in server components. In an async function of a Next.js app, such as `generateMetadata`, use `const t = await getT()` from `blank-translation/server`.

### A number

Not `file{n === 1 ? '' : 's'}`. Other languages have more plural forms, and the translation adds them.

```tsx
import { Plural, T } from 'blank-translation/react';

export const Files = ({ n }: { n: number }) => (
  <T>
    You have <Plural value={n} one="# file" other="# files" />.
  </T>
);
```

### One of two texts

Give each text its own `<T>`. Inside a longer sentence, use `<Select>`.

```tsx
import { Select, T } from 'blank-translation/react';

export const Status = ({ online, role }: { online: boolean; role: string }) => (
  <>
    {online ? <T>You are online</T> : <T>You are offline</T>}
    <T>
      <Select value={role} admin="You can delete files." other="Ask an admin to delete files." />
    </T>
  </>
);
```

### Texts in a list or a record

`t()` needs the text itself, not a variable. Move the record into the component, or make it a function of `t`.

```tsx
import { type Translate, useT } from 'blank-translation/react';

const labels = (t: Translate) => ({ active: t('In progress'), done: t('Finished') });

export function Badge({ status }: { status: 'active' | 'done' }) {
  const t = useT();
  return <span>{labels(t)[status]}</span>;
}
```

### A short word with several meanings

```tsx
import { T } from 'blank-translation/react';

export const OpenSign = () => <T context="adjective, the shop is open now">Open</T>;
```

## What does not work

| Code                               | Write instead                                                |
| ---------------------------------- | ------------------------------------------------------------ |
| `<T>{title}</T>`                   | Put `<T>` or `t()` where the text of `title` is written.     |
| `t(title)` and ``t(`Hi ${name}`)`` | `t('Hi {name}', { name })`, or one `t('...')` for each text. |
| `<T>{ok ? 'Yes' : 'No'}</T>`       | `{ok ? <T>Yes</T> : <T>No</T>}`                              |
| `<T>{items.map(...)}</T>`          | `<T>` inside the list, around the text of one item.          |
| `<T>` inside `<T>`                 | One `<T>` around the whole sentence.                         |
| `t: (text: string) => string`      | `t: Translate`, so that the plugin can follow it.            |

The command and the bundler name the file and line of each of these. Text that comes from a database or an API is not in your code, so it is not translated.

## Testing your components

The bundler plugin has to run in your tests too. In a Vite app, Vitest already uses it from `vite.config.ts`. In a Next.js app, add it to `vitest.config.ts`:

```ts
import react from '@vitejs/plugin-react';
import { blankTranslation } from 'blank-translation/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [blankTranslation(), react()],
  test: { environment: 'jsdom' },
});
```

Without a provider, components show the source text, so most tests need no change. To test a language, put `<TranslationProvider translations={await locales.load('de')}>` from `blank-translation/react` around the component.

## Translations that wait for a person

`translate` saves a doubtful translation with the state `review`, and the app shows the source text until someone approves it.

```sh
npx blank-translation review                  # lists them, each with its key and the reason
npx blank-translation review --accept <key>   # shows it in the app
npx blank-translation review --reject <key>   # deletes it, so that translate tries again
```

To fix one yourself, change its `target` in `locales/<locale>.json`, then accept it. Keep every `{name}` and `<x0>...</x0>`. An agent should not approve a text whose meaning it did not check.

## Languages on screen

- **Vite:** `locales.load(navigator.languages)` picks the visitor's language. Call `locales.load('de')` and pass the result to `<TranslationProvider>` to change it.
- **Next.js:** `translation.request.ts` says where the language comes from: a cookie called `locale`, or the `[locale]` folder of your routes.
- `useLocale()` returns the language on screen.
- `init` does not change `<html lang>`, which screen readers use. In Vite, set `document.documentElement.lang = translations.locale`. In Next.js with a `[locale]` folder, write `<html lang={locale}>` with the locale of `params`. With a cookie, do not read it in the root layout outside `<Suspense>`: the build of an app with `cacheComponents` fails.
