<a href="https://www.npmjs.com/package/blank-translation">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
    <img alt="Blank Translation" src=".github/assets/banner-light.png">
  </picture>
</a>

<br>

<p align="center">
  <a href="https://www.npmjs.com/package/blank-translation"><img alt="npm version" src="https://img.shields.io/npm/v/blank-translation?style=flat-square&label=npm&labelColor=000000&color=000000"></a>
  <a href="https://github.com/kiritocode1/blank-translation/actions/workflows/ci.yml"><img alt="CI status" src="https://img.shields.io/github/actions/workflow/status/kiritocode1/blank-translation/ci.yml?branch=main&style=flat-square&label=CI&labelColor=000000"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-000000?style=flat-square&labelColor=000000"></a>
</p>

**Translate your React app with your own model.** Wrap text in `<T>` and run one command. The translations are files in your repository, so there is no account to create and no translation service to depend on.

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

In Polish the link moves to the front of the sentence and the word changes with the number. It stays the same link, with the same click behaviour. You do not wrap variables or number your tags. The bundler plugin reads them from your code.

- **Works in server and client components**, with Next.js (Turbopack and webpack) and Vite.
- **Any model.** Use a [small model on your own computer](#translate-on-your-own-computer) without an account, [Claude Code](#translate-with-claude), [Codex](#translate-with-codex) or [OpenCode](#translate-with-opencode) without a key, the [AI SDK](https://ai-sdk.dev) or [your own function](#use-any-model).
- **Every answer is checked** for lost links, variables and plural forms [before it is saved](#what-happens-to-a-translation).
- **Small pages.** In Next.js, a page contains [only its own messages](#page-size-in-nextjs).
- **No request at run time.** The translations are part of your build, so showing a page calls no model and no database.

> [!NOTE]
> This is early. The API may still change, so pin the version you use.

**Working with a coding agent?** The package has a [short guide](packages/blank-translation/GUIDE.md) for it, in `node_modules/blank-translation/GUIDE.md`. `init` prints the line to add to your `AGENTS.md`.

## Quick start

```sh
npm install blank-translation
npx blank-translation init --locale pl --locale ja   # the setup files, the plugin and the provider
npx blank-translation wrap                           # puts the text of your app into <T>
npx blank-translation translate                      # translates it and saves it in locales/
```

If you have [Claude Code](https://code.claude.com/docs/en/setup) or [Codex](https://developers.openai.com/codex/cli) and are signed in, `init` finds it and you need no API key. Otherwise it uses your `ANTHROPIC_API_KEY` or `AI_GATEWAY_API_KEY`. With none of these, a small model translates on your computer, and you need no account at all. To choose yourself, add `--model claude-code`, `codex`, `opencode`, `claude-api`, `gateway` or `local`.

`init` does steps 1 and 3 for a Next.js or Vite app. It writes the setup files and adds the plugin to your config and the provider to your layout. `wrap` then puts your text into `<T>` and `t()` where it is clear how, and your pages look the same as before. What needs a decision, such as a plural, it lists with the reason. It changes only files without uncommitted changes, and `--dry-run` changes nothing. `npx blank-translation find` lists all text that is not wrapped yet. `init` never replaces a file that exists, and `--dry-run` shows what it would change. To do the same by hand:

**1. Describe your setup.** Create `translation.ts` next to your `package.json`.

```ts
import { blankTranslation } from 'blank-translation';
import { claudeCode } from 'blank-translation/claude';

export const bt = blankTranslation({
  sourceLocale: 'en',
  locales: ['en', 'pl', 'ja'],
  model: claudeCode(), // your own Claude Code, with Claude Haiku
  instructions: 'Speak to the reader informally.',
});
```

Any other model works too:

| Model                                                      | What it needs                                                                                |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `claudeCode()`, `claudeCode('sonnet')`                     | [Claude Code](#translate-with-claude), signed in                                             |
| `codex()`, `codex('sol')`                                  | [Codex](#translate-with-codex), signed in                                                    |
| `opencode()`, `opencode('provider/model')`                 | [OpenCode](#translate-with-opencode), with a provider                                        |
| `claudeApi()`, `claudeApi('sonnet')`                       | `ANTHROPIC_API_KEY` and `npm install -D @anthropic-ai/sdk`                                   |
| `aiSdk('provider/model')`, from `blank-translation/ai-sdk` | `AI_GATEWAY_API_KEY` and `npm install ai`, or a provider of the [AI SDK](https://ai-sdk.dev) |
| `localModel()`, from `blank-translation/local`             | Nothing but [your computer](#translate-on-your-own-computer)                                 |
| [Your own function](#use-any-model)                        | Nothing                                                                                      |

**2. Translate.** This finds the text in your code, translates what is new and writes `locales/`. Commit that folder.

```sh
npx blank-translation translate
```

Each language is one file that people can read and edit. This is an entry from `locales/pl.json`:

```json
"1bc9fb073d298bc4": {
  "source": "Good morning, <x0>{name}</x0>",
  "target": "Dzień dobry, <x0>{name}</x0>",
  "state": "accepted"
}
```

**3. Connect your framework.**

<details open>
<summary><b>Next.js</b></summary>

Add the plugin to `next.config.ts`. It supports Turbopack and webpack.

```ts
import { withBlankTranslation } from 'blank-translation/next';

export default withBlankTranslation({});
```

Create `translation.request.ts` next to it. It tells server components which language to show. This one reads the `[locale]` folder of `app/[locale]/layout.tsx`. A cookie or a header works too.

```ts
import { defineRequest } from 'blank-translation/server';
import { locale } from 'next/root-params';
import { locales } from './locales';

export default defineRequest({ locales, locale });
```

Wrap your root layout, so that client components get the language as well.

```tsx
import { TranslationProvider } from 'blank-translation/server';
import { locales } from '../../locales';

export const generateStaticParams = () => locales.locales.map((locale) => ({ locale }));

<body>
  <TranslationProvider>{children}</TranslationProvider>
</body>;
```

`generateStaticParams` names the languages, so that Next.js builds each page once per language. If you read a cookie or a header instead, leave it out and put `<Suspense>` from `react` around `<TranslationProvider>`. With `cacheComponents`, which `create-next-app` turns on, the build fails without either one.

`<T>` now works in server and client components. See the [complete example](examples/next).

If your translations are not in `locales`, set `directory: 'translations'` in `translation.ts`. The plugins read it from there.

</details>

<details>
<summary><b>Vite</b></summary>

```ts
import react from '@vitejs/plugin-react';
import { blankTranslation } from 'blank-translation/vite';

export default defineConfig({ plugins: [blankTranslation(), react()] });
```

In `src/main.tsx`:

```tsx
import { TranslationProvider } from 'blank-translation/react';
import { locales } from '../locales';

const translations = await locales.load(navigator.languages);

<TranslationProvider translations={translations}>
  <App />
</TranslationProvider>;
```

`load` takes a locale, or a list such as `navigator.languages`, and finds the closest one of your languages. Each language is loaded only when you ask for it. See the [complete example](examples/vite).

</details>

## Text without elements

```tsx
import { useT } from 'blank-translation/react';

const t = useT();
<input placeholder={t('Search files')} aria-label={t('Search in {folder}', { folder })} />;
```

In async server code, such as `generateMetadata`, use `const t = await getT()` from `blank-translation/server`.

`useLocale()` returns the language on screen, and `await getLocale()` from `blank-translation/server` does the same in async server code. Their type is your own languages, such as `'en' | 'pl' | 'ja'`, so a misspelled one is a type error. The type `AppLocale` from `blank-translation` names it, for example in `Record<AppLocale, string>`. It comes from `locales/index.ts`, which `translate` writes.

The plugin has to see where `t` comes from. If you pass it to a helper or a component, give it the type `Translate`:

```tsx
import type { Translate } from 'blank-translation/react';

const label = (t: Translate) => t('Active');
function Row({ t }: { t: Translate }) {
  return <button type="button">{t('Delete')}</button>;
}
```

`props.t` works too, when the type of `props` is declared in the same file. A `t` that the plugin cannot follow stays in your source language. TypeScript reports the usual cause, a parameter of another type such as `(text: string) => string`, and the browser console names the text.

TypeScript also reads the variables from the text. `t('Search in {folder}')` without `folder`, with a wrong name, or with a text as the number of a plural is a type error.

For text that depends on a value, use `<Select>` inside `<T>`. For a short word with several meanings, tell the model which one you mean:

```tsx
<T>
  <Select value={role} admin="You can delete files." other="Ask an admin to delete files." />
</T>
<T context="adjective, the shop is open now">Open</T>
```

## What happens to a translation

A model can write a fluent sentence and still drop your link, rename a variable or forget a plural form. Every answer is checked before it is saved, and a rejected one goes back to the model with the reason, twice at most.

| Result     | What happens                                                                                    |
| ---------- | ----------------------------------------------------------------------------------------------- |
| `accepted` | Saved and shown in your app.                                                                    |
| `review`   | Saved, but your app shows the source text until you approve it with `blank-translation review`. |
| `failed`   | Not saved. The command lists it and exits with an error.                                        |

- **Your edits are safe.** The command never changes an entry that already exists.
- **You pay once.** Only new text is sent to the model.
- **A missing translation shows the source text**, never a key or an empty space.
- **Run `npx blank-translation check` in CI.** It fails when a translation is missing or broken, or when your code has no `<T>` or `t()` at all, and it calls no model.

The checks also catch an answer that is not a translation at all: the source copied back, the wrong alphabet, a note such as "Here is the translation:", the context copied into the text, or the same word in a loop. They also reject a translation that changes an email address or a number that no translation writes in words: four digits or more, such as an IBAN, an order number or a one-time code, or a number with a decimal part, such as a rate of 1.5%. The digits may change script or grouping: `10,000`, `10.000`, `1,00,000` and `١٠٬٠٠٠` are read the same way, and so are `1.5` and `1,5`, but `-1.5` and `1.5` are different numbers. Each plural or select case is checked against the source case a reader would see, so a code or a link cannot move to another case. A date such as `03/04/2026` that keeps the source's order, where the reader's language puts the day first, waits for review. They cannot tell you whether the meaning is right.

### Words that must be translated one way

Legal and product text often has a word with one correct translation. "Withdraw" from a contract is "widerrufen" in German, and a model that writes "kündigen" (cancel) still writes a fluent sentence. List those words in your setup file:

```ts
terms: {
  withdraw: { de: 'widerruf', fr: ['rétract', 'renonc'] },
  'supervisory authority': { de: 'Aufsichtsbehörde', es: 'autoridad de control' },
},
```

A hosted model gets the words of each batch in its prompt. A translation of a text with the source word must contain one of the given words, without case, so the stem `widerruf` covers "Widerruf" and "widerrufen". A source word is found at the start of a word, so `withdraw` also covers "withdrawal". A translation without the word goes back to the model with the reason, or to the next model in the list. When no model gets it right, the last answer waits for review with the issue `term-missing`, so a person can fix one word instead of writing the whole text. A text without the word cannot be approved, in `review` or in the editor, and `check` fails on an accepted text without it, such as one translated before you added the word. When the right translation uses another form, add that form to the list.

`npx blank-translation review` lists the texts that wait, each with its key and what the checks say about it. The file does not keep the reason for a low meaning score, so `review` says that it was not saved. Approve one with `--accept <key>`, or delete it with `--reject <key>` so that the next `translate` tries again. The first characters of a key are enough, and `--accept all` approves every text that passes the checks. You can also set `state` to `accepted` in the file yourself.

In a monorepo, list the other folders with text in your setup file: `include: ['../../packages/ui/src']`.

### When something goes wrong

- **A wrong API key or model name stops the run once**, with the model's own message, and exits with 2. It does not repeat the error under every text. Models before it in the list, such as `localModel()`, finish their part first.
- **A rate limit, a server error or a call that takes longer than 90 seconds is tried again** after a pause, twice at most. A model call that fails after that fails only its batch. The other batches go on, and texts that fail for the same reason are listed under it once.
- **Ctrl+C stops the model calls that are running**, keeps every batch that is saved and prints how many texts each language has. The next run continues where this one stopped.
- **At most 6 model calls run at once, over all languages.** For a strict rate limit, set `concurrency: 2` in your setup file.

Exit codes: 0 when everything worked, 1 when a text failed, 2 for a problem with the setup or the command, 130 when stopped.

## Page size in Next.js

You keep one file per language, and the build puts each message only into the pages and scripts that show it. Text elsewhere in the app does not make a page larger. That matters on hosts that charge for every cached page they write.

Measured on a generated app with 100 pages and 2,000 messages, compared with version 0.2.0, which sent the whole language with every page:

|                              | 0.2.0    | Now     |
| ---------------------------- | -------- | ------- |
| Written per cached page      | 537.6 KB | 18.3 KB |
| HTML per visitor, compressed | 73.7 KB  | 2.6 KB  |

A client component carries its text in all your languages, about 0.03 KB compressed per message and language. Text in server components adds nothing to your scripts.

Keep the language in the URL if you can. When `translation.request.ts` reads a cookie or a header, Next.js renders the page again for every visit.

## Translate on your own computer

`localModel()` translates on your computer, with no API key, no cost and no other package. Put a hosted model after it, and each text goes to the first model that can do it well:

```ts
import { blankTranslation } from 'blank-translation';
import { claudeCode } from 'blank-translation/claude';
import { localModel } from 'blank-translation/local';

export const bt = blankTranslation({
  sourceLocale: 'en',
  locales: ['en', 'pl', 'ja'],
  model: [localModel(), claudeCode()],
});
```

It runs the models that Firefox translates web pages with. The first run downloads one model per language to your cache folder, 20 to 60 MB, once. They are licensed MPL 2.0, so you can use the translations in a commercial app. There are models from English to 58 languages, and from most of them to English.

On an Apple M2, 2,000 short texts took 38 seconds on one core, with 330 MB of memory. In [our benchmark](benchmarks/results/README.md) of ten languages, 3.4% of the accepted texts failed a check, such as a product name that was translated. For NLLB it was 16%.

The models come from [our copy](https://github.com/kiritocode1/blank-translation-models) of Mozilla's files, and each file is checked against a checksum in this package. If your network blocks GitHub, serve the files of a release yourself and pass the address: `localModel({ host: 'https://models.example.com' })`.

A translation model knows sentences, not the message format. So each message is split into plain sentences, one for each plural form and select case, with a number in place of each variable. The answers are put back together and go through the same checks as any other answer.

The local model leaves these texts to the next model in the list:

- Text with an element inside it, such as `Read <x0>the guide</x0> first`. An element around the whole text or around one variable is fine.
- A label of one or two words, such as "Receive", whose meaning depends on its context.
- An answer that the checks rejected.

Without a model after it, the local model also translates the short labels, but they wait for review: in tests, one model turned "Search messages" into "search shipments" in Polish. The other texts fail with their reason.

### In the build

With a local model in the list, `vite build` and `next build` translate new text before they bundle, for up to 120 seconds. The log says how many texts there are, shows the progress every 15 seconds, and says what is missing if the time was not enough. Each text is saved as soon as it is done, so the next build continues there. A model that is still downloading at the limit gets 10 more seconds, so run `npx blank-translation translate` once before your first build. A build never calls a hosted model, so it needs no key and costs nothing. A text that the build leaves out shows the source text, and the build lists it. With a hosted model after the local one, that includes the short labels and the texts that lack a glossary word. Run `npx blank-translation translate` to send those texts to the hosted model.

Change the time limit, or turn it off with `false`:

```ts
blankTranslation({ translate: { timeLimit: 300 } }); // vite.config.ts
withBlankTranslation(config, { translate: false }); // next.config.ts
```

In CI, cache the model folder between builds, or each build downloads the model again. It is `~/.cache/blank-translation/models` on Linux, `~/Library/Caches/blank-translation/models` on macOS, and in `%LOCALAPPDATA%` on Windows. Set `cacheDir` in `localModel()` to choose another one.

### Other local models

For a language that Firefox has no model for, or to translate between two languages without English, there are two older engines. Both need one more package, about 485 MB with what it depends on: `npm install -D @huggingface/transformers`.

- `localModel({ engine: 'nllb' })` covers 200 languages with one model of about 900 MB. It needs about 100 times as much computing time as the default. **Its licence, CC-BY-NC 4.0, does not allow commercial use**, and the command says so each time it runs.
- `localModel({ engine: 'opus-mt' })` is licensed CC-BY 4.0 and is about 100 MB per language pair. It has no Korean or Polish model from English, and its Japanese models were trained on the Bible, so the library refuses it for Japanese.

## Edit translations in your app

Add the editor inside your provider. It renders nothing in a production build.

```tsx
import { TranslationEditor } from 'blank-translation/editor';
import { TranslationProvider } from 'blank-translation/server';

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <TranslationProvider>
      {children}
      <TranslationEditor />
    </TranslationProvider>
  );
}
```

Run the dev server and switch the app to a translated language. A tile in the corner opens a small toolbar, and its dot means some texts on the page need a person. ⌥T opens and closes it.

- **See every text on the page.** The panel lists them in page order. Approved texts are grey, and the others are tagged `fix`, `review` or `missing`.
- **Pick a text where it appears.** With the arrow tool, point at any translated text, also one inside a link or a button. A frame says what it needs, and a click opens it in a panel beside it, with a field for each plural form and the checks as you type. The Source tab shows the English, its context and where it is in your code.
- **See the draft in its place.** While a text is open, the page shows your draft wherever the text appears, also a text a server component rendered, and it changes as you type. Closing the panel puts the page back, so a text that waits for review shows its words before anyone approves them.
- **Approve with ⌘↵.** The locale file changes and the page shows the new words, so you see whether they fit. The next text to check opens after it.
- **Elements stay where they belong.** Tags such as `<x0>` are coloured in the field. Select words and press the element's button to wrap them.

You can drag the toolbar to any corner or edge, and Settings choose where a pick opens the panel and the theme. `<TranslationEditor position="top-left" shortcut="alt+e" />` sets the start position and the shortcut, and `shortcut={false}` turns the shortcut off.

The plugins start the editor's server with the dev server, so it needs no setup. It listens on 127.0.0.1 only, and a request needs a token that the plugin gives your page, so only this computer can use it, also when the dev server listens on your network. The checks refuse a broken translation as they do everywhere else. Text in an attribute, such as a placeholder written with `t()`, has no place on the page to pick yet. Turn the editor off with `editor: false` in the plugin options.

The toolbar, the panel and the pick tool are copied from [glimse](https://github.com/Smintfy/glimse) by Smintfy, under the MIT licence. Its notice ships in `THIRD_PARTY_NOTICES`.

## Translate with Claude

If you have [Claude Code](https://code.claude.com/docs/en/setup) and are signed in, you need no API key:

```ts
import { claudeCode } from 'blank-translation/claude';

model: claudeCode(), // Claude Haiku, fast
model: claudeCode('sonnet'), // or 'opus', or a full name such as 'claude-haiku-4-5'
model: claudeCode('opus', { effort: 'high' }), // thinks longer before it answers
```

It runs `claude` on your computer, and the use counts toward your own Claude plan. Claude gets no tools for this and does not read your `CLAUDE.md`, so your rules for writing code do not change a translation. If your organization manages Claude Code, its own hooks and settings stay on. When your plan reaches its limit, the run stops with the message of Claude Code, and the next run continues.

In CI, or for a team that shares one account, use the Claude API with a key:

```ts
import { claudeApi } from 'blank-translation/claude';

model: claudeApi(), // takes the same names and options
```

Install its SDK with `npm install -D @anthropic-ai/sdk`, and put `ANTHROPIC_API_KEY` in `.env.local`. Here a short name means the newest model of that size that this version of the package knows, so an update of the package can change it. A full name never changes.

A build calls neither of them, because it uses only [models on your computer](#in-the-build).

## Translate with Codex

With [Codex](https://developers.openai.com/codex/cli) installed and signed in, you need no API key either:

```ts
import { codex } from 'blank-translation/codex';

model: codex(), // GPT-6 Luna, small and fast
model: codex('sol'), // or 'astra', or a full name such as 'gpt-6-luna'
model: codex('sol', { effort: 'high' }), // thinks longer before it answers
```

It runs `codex` on your computer, and the use counts toward your own ChatGPT plan, which also decides which models you can use. For this, Codex cannot run commands, read your files or use the network, and your `config.toml`, MCP servers and plugins are left out. Codex always loads your personal `AGENTS.md`. It is told not to apply it, but a long file still uses more of your plan.

## Translate with OpenCode

With [OpenCode](https://opencode.ai/docs) installed and a provider connected, you need no API key in your app:

```ts
import { opencode } from 'blank-translation/opencode';

model: opencode(), // the model that OpenCode uses by itself
model: opencode('anthropic/claude-haiku-5-5'), // or any model that `opencode models` lists
```

It runs `opencode` on your computer. For this, OpenCode gets no tools, and your `AGENTS.md`, commands and skills are left out. Your `opencode.json` still counts, because it can define the provider.

## Use any model

A model is a function. It gets a batch of messages and returns the text for each `id`.

```ts
import type { Model } from 'blank-translation';

const model: Model = async ({ from, to, messages, signal }) => {
  const answers: Record<string, string> = {};
  for (const { id, source, context, rejected } of messages) {
    answers[id] = await myModel({ from, to, source, context, rejected, signal });
  }
  return answers;
};
```

Pass `signal` to your HTTP client. The command aborts it on Ctrl+C and when a call takes too long, so a stopped run does not keep paying for answers. Throw an error with `statusCode: 401` to stop the whole run, or with `statusCode: 429` to have the call tried again.

A function is taken for a hosted model that follows instructions. For anything else, say what it reads and where it runs.

```ts
import type { SentenceModel } from 'blank-translation';

const model: SentenceModel = {
  reads: 'sentences', // or 'messages', for a model that understands the message format
  runsOn: 'service', // or 'computer'
  translate: (sentences, { from, to, signal }) => myApi.translate(sentences, { from, to, signal }),
};
```

- **`reads: 'sentences'`** is for a translation API or a translation model. The messages are split into plain sentences and put back together, so it never sees the message format. It does not get a text it would do wrong, such as one with a link inside.
- **`runsOn: 'computer'`** means one call at a time and no time limit, and a [build](#in-the-build) uses the model too. For example, a model that Ollama runs on your computer reads `'messages'` and runs on `'computer'`.

## Check a translation yourself

The same check is available as a function.

```ts
import { checkTranslation } from 'blank-translation';

const { verdict, issues } = checkTranslation({
  source: 'Hi <x0>{name}</x0>, you have {count, plural, one {# file} other {# files}}.',
  target: 'Hallo {name}, du hast {count, plural, one {# Datei} other {Dateien}}.',
  locale: 'de',
});

verdict; // 'reject'
issues;
// [
//   { severity: 'reject', code: 'tag-lost', detail: 'x0 when count=one' },
//   { severity: 'reject', code: 'variable-lost', detail: 'count when count=other' },
//   { severity: 'reject', code: 'tag-lost', detail: 'x0 when count=other' },
// ]
```

It knows which plural forms each language needs, so a Polish translation without its `few` form is rejected and a Japanese one without a plural is fine. It also catches an answer that is not a translation. English in a Japanese file is rejected when the source is a phrase such as "Turn off", and waits for review when it is one word or a name such as "Apple Pay", which may stay as it is. Each plural and select case is checked on its own. It cannot tell you whether the meaning is right.

Pass `sourceLocale` so that a copy into the same language, such as from `en` to `en-GB`, is allowed. Pass the `context` the model saw, so that an answer with part of the context copied into it is rejected. The check looks for up to four words of the context in a row. It skips a context of fewer than three words, and words that the source has too.

## Message format

This is what models and translators see, and what `t()` accepts, without the elements.

| Write                                           | For                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------ |
| `{name}`                                        | A variable                                                                           |
| `<x0>...</x0>`                                  | An element, such as a link. The number says which one, so a translation can move it. |
| `<x0/>`                                         | An element without content, such as a line break                                     |
| `{count, plural, one {# file} other {# files}}` | A plural. `#` is the number.                                                         |
| `{role, select, admin {Admin} other {Member}}`  | A choice between fixed values                                                        |
| `'{'`                                           | A character that would otherwise be special                                          |

`parseMessage` turns a message into a typed tree and throws a `BlankTranslationError` when it is malformed.

## What is next

- [x] React, Next.js and Vite
- [ ] Svelte and SvelteKit
- [ ] Text that your users write, with your database and a lock, so that parallel serverless functions pay for each text once
- [ ] A public benchmark of translation models on app text

## Contributing

`pnpm install`, then `pnpm check` runs what CI runs, except the browser tests: `pnpm test:e2e` and `pnpm test:e2e:webpack`. The rules for the package are in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
