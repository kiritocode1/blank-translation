# blank-translation

## 0.8.0

### Minor Changes

- cfb9b2a: `npx blank-translation wrap` puts the text of your app into `<T>` and `t()` for you, and adds the imports. Your pages look the same as before. It leaves alone what needs a decision, such as a plural or one of two texts, and lists it with the reason. It changes only files without uncommitted changes, so that git can undo it, and `--dry-run` only shows what it would do.
  
  So an existing app is translated with three commands: `init`, `wrap` and `translate`.

## 0.7.1

### Patch Changes

- 8e67e78: **If your `locales` folder is a link, such as one that several apps share, update and build again.** A Vite build of such an app contained every source text and every translation that still waited for review, because Vite names a file by its real path. Next.js was not affected.
  
  On Windows, a build that is stopped no longer leaves the lock of the locale files behind.
- a7b8547: An answer that a model repeated until its limit is rejected at once. The checks took 15 seconds for 100,000 characters, and during that time the command did nothing else and did not react to Ctrl+C.
- d346fc8: An edit in a locale file that you save while the command writes the same file is kept. The command looks at the file again right before it replaces it, and starts from your version when it changed. Only an edit in the fraction of a millisecond of the replacement itself can still be lost, because no file system can rule that out.

## 0.7.0

### Minor Changes

- f2e0cf7: `translate`, `check` and the bundler plugins show every `<T>` and `t()` that cannot be translated, not only the first one. Each has its place, its code and how to write it, such as `<Plural value={n} ...>` for `{n === 1 ? '' : 's'}`. A `<T>` that holds only a variable, such as `<T>{title}</T>`, now gives a warning, because nothing in it is translated.
- 3373576: `npx blank-translation find` lists the text in your code that is not in `<T>` or `t()` yet, with its file and line. Text in an element with `translate="no"` is left out.
  
  `check` now fails when the code has no `<T>` or `t()` at all. Before, it passed, which looked like a translated app. The command no longer prints a Node warning in an app whose `package.json` has no `"type"`, such as a new Next.js app. A wrong option shows the help of its command, and a missing `translation.ts` says how to create it.
- 9b610dd: `localModel()` now translates with the models that Firefox uses, and needs no other package. Before, its default was NLLB, which needed `@huggingface/transformers` and a download of 900 MB, and did not allow commercial use. A Firefox model is 20 to 60 MB per language and its licence allows commercial use.
  
  In the benchmark of ten languages, 3.4% of the accepted texts failed a check, against 16% for NLLB. On an Apple M2, 20 new messages in 10 languages take about 6 seconds instead of 222, and the peak memory is 0.3 GB instead of 4.5 GB.
  
  The Firefox models translate only from or to English. For other pairs, or to keep the old behavior, use `localModel({ engine: 'nllb' })`. Translations that are already in your locale files do not change.
  
  A local model's texts are now saved four times a second instead of one by one.
- 4223d9e: The package contains `GUIDE.md`, a short guide for people and coding agents: the commands in order, how to write each kind of text, and what does not work. `--help` and `init` say where it is, and `init` prints a line for your `AGENTS.md`.
- be1ae5f: `init` also puts the provider into your app: around the content of `<body>` in the root layout of Next.js, and around what the entry of a Vite app renders. What is left is to wrap your text. When it cannot tell where the provider belongs, it prints the step as before.
  
  `locales.load()` takes a list, such as `locales.load(navigator.languages)`, and finds the closest language: `de-AT` gives `de`, and `pt` gives `pt-BR`, when your app has only those.
- 2223434: **Breaking for your own models that are not a plain function.** A model now says what it is: what it `reads`, `'messages'` or `'sentences'`, and where it `runsOn`, `'service'` or `'computer'`. A plain function works as before and is a hosted model that reads messages.
  
  `sentenceModel(translate, { local: true })` is removed. Write `{ reads: 'sentences', runsOn: 'computer', translate }`, or `runsOn: 'service'` for a translation API. A function with `local` or `usesContext` set on it becomes an object in the same way. These fields, and `hasFallback` in a request, no longer exist: the library decides itself what to send to a sentence model.
  
  `localModel()` returns such an object, so it can no longer be called as a function. The types `SentenceModel`, `MessageModel`, `SentenceTranslator` and `MessageTranslator` come from `blank-translation`.
- b06c524: The Vite and Next.js plugins read `directory` from your `translation.ts`, so you set the folder of the translation files once. Before, each plugin needed it too. A Vite app that set it only in `translation.ts` got no warning, and its browser bundle contained every source text and every translation that still waited for review.
  
  If `directory` in `translation.ts` is computed, the plugin stops with an error that says what to do. The `directory` option of the plugins still works and wins, for a setup file with another name.
- 2fc573e: `opencode()` from the new `blank-translation/opencode` entry translates with the OpenCode that is installed on your computer, so your app needs no API key. It takes the model that OpenCode uses by itself, or one that you name, such as `opencode('anthropic/claude-haiku-5-5')`. OpenCode gets no tools for this, and your `AGENTS.md`, commands and skills are left out.
  
  `init` no longer needs an account. Without a signed-in Claude Code or Codex and without an API key, the new `translation.ts` uses `localModel()`, if it has a model for each of your languages. Before, it used the AI Gateway, which needs a key. `init --model opencode` and `init --model local` pick one yourself.
- 174cf3c: `useLocale()` and `getLocale()` return the type of your own languages, such as `'en' | 'pl' | 'ja'`, instead of `string`. The new type `AppLocale` names it. It comes from the generated `locales/index.ts`, so run `npx blank-translation translate` once after the update. Until then the type stays `string`.
  
  After that, comparing the language with one that your app does not have is a type error.
- 8a74a3c: `t()` now reads the variables from its text, without a declaration or a generated file. `t('Search in {folder}')` is a type error without `folder` or with another name, and the value of a plural must be a number. Before, the page showed an empty space.
  
  Giving `t` to a parameter such as `(text: string) => string` is a type error too. The bundler plugin cannot follow `t` there, so those texts stayed untranslated. Give the parameter the type `Translate`.
  
  If you replace `t` in a test, a stand-in now needs a rest parameter: `const t: Translate = (text: string, ..._values: unknown[]) => text`.

### Patch Changes

- 063a380: Wrong data stops where it comes in, with a message that says what is wrong:
  
  - A sentence translator that returned text instead of a list could get one letter saved as a translation. Now the text fails with the reason.
  - Each option of `blankTranslation()` is checked, so `include: '../ui'` or `directory: 3` is an error and not a later crash.
  - A model function that returns a list or text is named as the cause, instead of "the model gave no answer".
  - The editor answers a wrong request with 400, and a `tsconfig.json` with a broken alias no longer stops the command.
- 30623e9: The command uses less CPU time. In a test app with 2,000 files and 2,500 texts, `check` takes 1.0 seconds instead of 1.6, and a full `translate` spends 2.4 seconds on its own work instead of 3.9. In a build without a local model, the translation step now takes 0.1 seconds instead of 0.6, because it no longer reads your source files first.
- 18555da: A translation whose only fault is a missing glossary word is no longer lost when the model's next answers are worse. It waits for review, where the text used to fail.
- 2422c09: A production build leaves out the code that marks each `<T>` for the in-app editor. `blank-translation/react` is now 2.4 KB in the browser instead of 3.1 KB, minified and compressed with brotli.
- 34845ba: A locale file with a wrong entry gives the same clear message in the command as in the bundler plugins, such as `"1bc9fb07" needs a source and a target`.
- 7f9dd0e: Vitest no longer waits 10 seconds at the end of a run in a Vite app with the plugin, and the HTML in your tests no longer has the marks of the in-app editor. The editor is off in Vitest.
  
  React types in this package no longer turn into `any` with pnpm's global virtual store. `@types/react` is now an optional peer dependency, so that TypeScript finds the one of your app.

## 0.6.0

### Minor Changes

- 7d80d04: `claudeApi()` from the new `blank-translation/claude` entry translates with the Claude API and your own key. Claude Haiku is the default, and `claudeApi('sonnet')` or `claudeApi('opus')` picks another model. It needs `@anthropic-ai/sdk`, an optional package.
  
  An error with a `status`, as the SDKs of Anthropic and OpenAI throw it, now counts like one with a `statusCode`: a wrong key stops the run once, and a rate limit is tried again. A 404, such as a wrong model name, also stops the run.
- 88f1590: `claudeCode()` from `blank-translation/claude` translates with the Claude Code that is installed and signed in on your computer, so you need no API key and no other package. Claude Haiku is the default, and `claudeCode('sonnet')` or `claudeCode('opus')` picks another model. Claude gets no tools and does not read your `CLAUDE.md`, hooks or MCP servers, except for what an organization manages. A missing sign-in, a wrong model name or a plan limit stops the run once, with a message that says what to do.
- 67c8825: `codex()` from the new `blank-translation/codex` entry translates with the Codex that is installed and signed in on your computer, so you need no API key and no other package. GPT-6 Luna is the default, and `codex('sol')` or a full model name picks another one that your plan has. Codex cannot run commands, read your files or use the network for this, and your `config.toml`, MCP servers and plugins are left out.
- c0ba676: `init` also finds Codex. When Claude Code is not signed in and Codex is, the new `translation.ts` uses `codex()`, so you need no API key. `init --model codex` picks it yourself.
- 645e003: `init` uses what you already have. When Claude Code is installed and signed in, the new `translation.ts` uses `claudeCode()`, so the first translation needs no API key. Otherwise it uses `claudeApi()` when it finds an `ANTHROPIC_API_KEY`, and else the AI Gateway as before. `init --model claude-code`, `claude-api` or `gateway` picks one yourself.

## 0.5.0

### Minor Changes

- ab8a60c: A build with a local model says what it does and keeps all its work.
  
  - It prints the number of texts per language and the time limit at the start, and the progress every 15 seconds. At the time limit, it prints what is saved and what is missing for each language.
  - Each text from a local model is saved when it is done. Before, a stop lost up to 20 texts per language.
  - The translation stops when the bundler is stopped. Before, it went on alone and blocked the next run.
  - `translate` has the new option `--time-limit <seconds>`, which the build uses. After Ctrl+C, it prints how many texts each language has.
- 8cf79d8: The in-app editor is faster, and in Vite a save no longer reloads the page.
  
  - In Vite, the page keeps its language and its state after a save, and shows the saved words, also in the other tabs of the same browser. An edit of a locale file by hand still reloads the page. Text from `t()` shows the new words after the next reload.
  - The editor reads a source file again only when it changed. In an app with 2,000 source files, a check while you type no longer reads all of them.
- ba51e59: The local models translate about twice as fast, with the same answers, on a computer with 16 GB of memory or more. On an Apple M2, NLLB translated 20 texts into German in 12 to 18 seconds instead of 28, with less than half of the CPU time. Its peak memory goes from about 4.4 to 6.4 GB, so a smaller computer, or a container with a lower limit, keeps the old behavior.

### Patch Changes

- 4c5e99a: `init` prints steps that build in a new app. For a Next.js app that reads the language from a cookie, the provider goes inside `<Suspense>`, which `cacheComponents` needs. For a `[locale]` folder, it also prints `generateStaticParams`. For Vite, it names the entry file and imports `../locales` from `src`.
- eab3c22: The command treats a local model the way the README says.
  
  - A label of one or two words that only a local model translated waits for review. The command saved it as accepted, because it lost what the model says about itself. Labels that 0.4.0 accepted stay accepted: reject or correct them in your locale files if a local model wrote them.
  - With a hosted model after the local one, a build leaves short labels, and texts without their glossary word, for the hosted model. Before, the build saved them, so `translate` never sent them on.
  - A hosted model without a key no longer stops the local model before it. The message about the key appears at once, and the command still exits with 2.
  - After Ctrl+C, the batches that are left no longer reach the model.
  - `review` says something about every text it lists, also when no check objects to it.

## 0.4.0

### Minor Changes

- 07f1d44: `vite build` and `next build` now translate new text with the local models of your setup file before they bundle, so a build ships with the new translations and needs no API key.
  
  - It runs `blank-translation translate --local-only` as its own process, for up to 120 seconds. At the limit it stops the way Ctrl+C does: what is done is saved, and the build goes on.
  - A build never calls a hosted model, and never fails because of translation. `blank-translation check` is the step that fails in CI.
  - Without a local model in `model`, nothing changes.
  - Change the limit with `translate: { timeLimit: 300 }`, or turn it off with `translate: false`, in the options of the Vite or Next.js plugin.
  - `blank-translation translate --local-only` uses only the models that run on your computer.
- 8358b0e: The command now handles a failing model the way you would by hand. It runs on Effect, which is compiled into the command itself, so you install no new dependency and no Effect type is public.
  
  - A wrong API key or model name stops the run once, with the model's message, and exits with 2. Before, the same error appeared under every text, with terminal color codes.
  - A rate limit, a server error or a call that takes longer than 90 seconds is tried again after a pause, twice at most. Before, one failed call failed its whole batch with no retry.
  - Ctrl+C aborts the model calls that are running, releases the lock and exits with 130. Before, a hung call could end the process with the lock left behind.
  - Texts that fail for the same reason are listed under it once per language.
  - At most 6 model calls run at once, over all languages together. Before, up to 12 could run. Set `concurrency` in your setup file to change it.
  - Exit codes: 0 done, 1 a text failed, 2 a problem with the setup or the command, 130 stopped. Before, every failure exited with 1.
  - The request a `Model` gets has a `signal`. `aiSdk()` passes it to the AI SDK, so a stopped run stops paying.
  - `--version`, "Did you mean translate?" for a typo, and a progress line per batch on a terminal.
- ebba863: `terms` in the setup file lists words that must be translated one way, such as `{ withdraw: { de: 'widerruf' } }`. A hosted model gets the words in its prompt. A translation without the word goes back to the model or to the next model in the list, and when none gets it right, the last answer waits for review with the issue `term-missing`. A text without the word cannot be approved, and `check` fails on an accepted text without it.
- 8928dbe: Edit translations in your app while it runs. Add `<TranslationEditor />` from the new `blank-translation/editor` entry inside your provider.
  
  - In development, a tile in the corner opens a toolbar and a panel that lists the texts of the page, with a tag on each one that needs a person. The toolbar, the panel and the pick tool are copied from glimse (MIT), and its notice ships in `THIRD_PARTY_NOTICES`.
  - Pick a text on the page to open it in a panel beside it, with a field per plural form and live checks. ⌘↵ approves it, the page shows the new words, and the next text to check opens.
  - While a text is open, the page shows its draft in every place of it, as you type, also for a text that a server component rendered. In development each `<T>` renders in a small client component for this, which `blank-translation/react/marker` exports.
  - The editor renders in a shadow root, so the app's styles and its own stay apart. It needs `react-dom` 19, which is now a peer dependency.
  - The Vite and Next.js plugins start `blank-translation edit` with the dev server, so it needs no setup. It listens on 127.0.0.1 only. In Next.js the page calls it there directly, because a rewrite would let other machines reach it; in Vite the dev server passes `/__blank-translation/*` on to it and refuses callers from other machines. The server also checks the host, a local origin and a token, and refuses writes that a page on another site could send.
  - An editor save keeps fields a team added to an entry, such as a note.
  - In development, each `<T>` renders inside a `<bt-t>` element with `display: contents`, which changes no layout, so the editor can find it. `editor: false` in the plugin options turns it all off.
- 8413763: New commands, and fewer ways for text to stay untranslated without a sign.
  
  - `blank-translation init --locale pl` sets up a Next.js or Vite app. It writes `translation.ts`, the locale files and `translation.request.ts`, and adds the plugin to `next.config` or `vite.config`. It never replaces a file that exists.
  - `blank-translation review` lists the translations that wait for a person, with the reason. `--accept <key>` approves one, `--reject <key>` deletes it so that `translate` tries again. Before, you changed `state` in the locale file by hand.
  - `--dry-run` for `init`, `translate` and `review` shows what would change. `translate --dry-run` calls no model.
  - The plugin now finds `t` in a component prop, such as `function Row({ t }: { t: Translate })`, and `props.t` when the type of `props` is in the same file. Before, these texts stayed in the source language.
  - The setup file can import without a file extension, with `.js` for a `.ts` file, and through the `paths` of `tsconfig.json`. Before, the command failed with "Cannot find module".
  - The lock that stops two runs at once is no longer a file in your `locales` folder, so a killed run cannot leave it there to be committed.
- 824c376: Translate on your own computer, with no API key, and send only the rest to a hosted model.
  
  - `localModel()` from `blank-translation/local` runs a translation model on the CPU. It needs `@huggingface/transformers`, an optional peer dependency. The first run downloads the model to your cache folder, once.
  - The default model is NLLB-200, for 200 languages. Its licence, CC-BY-NC 4.0, does not allow commercial use, and the command prints that each time it runs. `localModel({ engine: 'opus-mt' })` uses Opus-MT, licensed CC-BY 4.0, for fewer languages.
  - `model` in the setup file takes a list: `[localModel(), aiSdk('...')]`. A text that the first model leaves out, gets rejected, or loses to an error goes to the next one, with the rejected answer and its reasons.
  - `sentenceModel(translate)` makes a model from any translator that takes plain sentences. Each message is split into sentences, one per plural form and select case, with a number in place of each variable, and put back together.
  - A local model gets one call at a time and no time limit, since the first call downloads the model.
  - A model that cannot read the context (`usesContext: false`, set by `sentenceModel`) saves a label of one or two words for review, with the new issue code `no-context`.
  - An answer more than five times as long as the source, and over 60 characters, is now rejected as `too-long`. Before, it waited for review.
- c6b4ae6: The checker now rejects an answer that keeps the format but is not a translation. Small models give these answers often, and before, they were saved as `accepted`.
  
  - `untranslated`: every word of the source is still in the answer, for a phrase of at least three words with a word in small letters. With 80% or more of the distinct words still there, the answer waits for review. A shorter exact copy, such as "Save all", gets `unchanged` and waits for review. Links do not count as words.
  - `wrong-script`: a Japanese answer with no Japanese letters, or a German one with Chinese letters in it. A name such as "Apple Pay" in Latin letters waits for review instead.
  - `commentary`: a note such as "Here is the translation:", a mention of the translation, or quotes that the source does not have. A single word such as German "Note" waits for review instead, because it can be the real translation.
  - `context-leaked`: four words in a row from the context the model saw.
  - `repetition`: the same word three times in a row, or the same text four times in a row, never across a variable.
  
  Each check runs on every plural and select case against the source sentence of the same case, so a translated case cannot hide one left in English. `review` passes the context too, so it refuses to approve what `check` would reject.
  
  `checkTranslation` takes two new optional fields. `sourceLocale` allows a copy into the same language, such as from `en` to `en-GB`. `context` is what the model saw. The commands pass both.
  
  `blank-translation check` can now fail on a locale file that passed before, when a translation in it is one of these cases.

### Patch Changes

- cc3e303: `aiSdk()` now tells the model the shape of the answer, because not every provider enforces the schema. A reply in another shape is asked for again. Before, it lost the whole batch.
- 2c91c87: A translation that keeps a date such as `03/04/2026` in the source's order, where the target locale reads day and month the other way, waits for review with the new issue code `date-order`. The orders come from `Intl.DateTimeFormat`.
- fdcd94b: The checker rejects a translation that changes an email address or a number that no translation writes in words, with the new issue code `value-lost`: four digits or more, such as an IBAN, an order number or a one-time code, or a decimal, such as a rate of 1.5%. The number may change its digits or grouping, so `10,000`, `10.000`, `1,00,000` and `١٠٬٠٠٠` are read the same way, and so are `1.5` and `1,5`, but a minus sign must stay. Each plural or select case is checked against the source cases a reader would see in its place. A link that is missing from a case waits for review.
- 16f279b: An optional meaning check: `meaning: labseMeaning()` in the setup file, with `labseMeaning` from `blank-translation/local`. It compares each accepted translation with its source using LaBSE on this computer, and a translation that scores under its language's bar waits for review with the new issue code `meaning-lost`. It catches most dropped sentences and clauses, and some changed conditions, times and lost negations; it does not see who did what to whom. It skips short labels and plural or select messages, never rejects and never asks the model again. If the check cannot run, such as after a failed download, the translations are kept and wait for review. It needs `@huggingface/transformers` and downloads 472 MB once. `MeaningCheck` is exported for your own check.
- bd2a12c: A translation that changes a word the reader must see as written waits for review, with the new issue code `name-lost`. The checker keeps text shaped like code, such as `docs.acme.dev`, `sk_live_`, `GitHub`, `2.4.1`, `A-48213`, `⌘K`, `/remind`, `localhost:5173` or `@acme_help`; a command after "run" or "type", before a long option such as `--release`, at the start of the text or after a colon at its end; a word in capitals after "type"; and quoted text that the words before it say the user wrote, such as `No files match "invoice"`. It lets the translator change other quotes, such as button labels, titles and speech, and names written as plain words, which it does not guess. The rule guesses, so it never rejects a translation or asks the model to try again.
- 461d22f: Fix `#` in a `<Select>` inside a `<Plural>`, which showed the character instead of the number. Only these texts get a new key, so run `npx blank-translation translate` again if you have any.
- 9384f13: The local model translates one sentence at a time. Given two sentences in one call, NLLB and Opus-MT often translated only the first.
- 33d2e5b: `localModel({ engine: 'opus-mt' })` refuses Japanese. Its Japanese models were trained on the Bible and scored chrF 5.9 on app and legal text. In a model list, the next model takes the Japanese texts.
- cc3e303: When a plural form drops its number, the retry now explains why the number is needed, such as `"one" is also for 0` in Hindi.
- cc76a12: Fixes from review in `init`, `review`, the setup file and the lock.
  
  - `init` writes a request file that reads `next/root-params` only on Next.js 16.3 or later, and only when the root layout is inside `[locale]`. Otherwise it reads a cookie and says so.
  - `init` keeps an existing setup file's languages, instead of writing a locale index from `--locale` that disagrees with it.
  - `init` checks that the plugin is applied, not that its name appears in the file, and adds `blankTranslation()` to the exported Vite config's own `plugins`, not to a nested one such as `css.postcss.plugins`.
  - The setup file resolves `paths` aliases the way TypeScript does: an alias before an installed package of the same name, an exact key only for itself, and the longest wildcard prefix first. `#name` aliases work without an `imports` field.
  - `review` refuses an empty key, which would have matched every text, and approves or rejects only an entry that nobody changed since it was checked.
  - The lock lives in your home folder, so two commands with different `TMPDIR` values meet. Removing a lock left by a killed run is safe when two runs find it at once: the protocol is model-checked with tla-ts in `models/lock.tla.ts`.
  - A failed write no longer stops every later save to the same locale file.
  - The plugin no longer mistakes a loop or catch variable, a new value for `props.t`, or a local type with the same name for a translator.
- 461d22f: Find `const t = useT()` directly inside a `switch` case. A different `t` from a nested function or another `switch` case no longer stops the build.

## 0.3.0

### Minor Changes

- f866a2c: Next.js: each page and script now contains only the messages it shows. Before, every page contained the whole language. In an app with 100 pages and 2,000 messages, one cached page went from 538 KB to 18 KB.
  
  If your translation files are not in `locales`, pass the folder to the plugin: `withBlankTranslation(config, { directory: 'translations' })`.
  
  `defineRequest` now uses `has` and `sourceLocale` of your `locales` and no longer calls `load`. Nothing changes if you pass the generated `locales`.

### Patch Changes

- f866a2c: Fix `next dev --webpack`, and webpack builds with source maps, which failed on every file with a message.

## 0.2.0

### Minor Changes

- d95b189: Translate a React app. Wrap text in `<T>`, run `npx blank-translation translate`, and commit the files in `locales/`.
  
  - `blankTranslation({ sourceLocale, locales, model })` is your setup. `aiSdk()` accepts any AI SDK model.
  - `<T>`, `<Plural>`, `<Select>` and `useT()` work in server and client components, with Next.js (Turbopack and webpack) and Vite.
  - `blank-translation check` fails in CI when a translation is missing or broken.
  - `checkTranslation` accepts a plural form without the number when the form is only for that number, such as Arabic "two". It rejects one when the form covers several numbers, such as Russian "one".

## 0.1.0

### Minor Changes

- 76ea598: `check` is now `checkTranslation({ source, target, locale })` and returns `{ verdict, issues }`. `parse` is now `parseMessage`. Errors are `BlankTranslationError` with a `code`.
  
  Deeply nested model answers are rejected instead of overflowing the stack. A locale that the runtime does not know throws instead of silently using the machine's own plural rules.
