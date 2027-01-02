# Contributing

```sh
pnpm install
pnpm check      # lint, types, tests and build
pnpm test:e2e   # both example apps in a browser. First: pnpm --filter e2e exec playwright install chromium
pnpm test:e2e:webpack  # the Next.js example again, built and served with webpack
pnpm test:oldest  # the packed package in new apps, with the oldest Next.js, Vite and React it allows
pnpm test:upcoming  # the same with the versions that are not released yet, which CI tries every night
pnpm --filter blank-translation mutation  # breaks the pure code in small ways, to find what no test notices. About 10 minutes
pnpm fix        # format and fix lint
pnpm changeset  # describe a change that users will notice
```

## Rules for the package

- **One package.** Each framework or database gets its own entry point, such as `blank-translation/react`. An app loads only what it imports.
- **Nothing extra in the app.** Code that runs in an app has no dependencies. Only the bundler plugins and the command use a parser. Frameworks, databases and model SDKs are optional peer dependencies.
- **Effect runs the command, and only the command.** `src/cli` is written with [Effect](https://effect.website): commands are `Effect.fn` programs over the services in `src/cli/services.ts`, with typed errors in `src/cli/errors.ts` and exit codes from `Runtime.errorExitCode`. Effect is a pinned devDependency that tsdown compiles into `dist/cli.js`. No entry that an app imports may contain it, and `test/boundary.test.ts` fails if one does. The translation loop in `src/translate.ts` stays plain, because it also runs in apps and Workers. No Effect type appears in the public API.
- **No Node-only code in the app.** It has to run in serverless functions, edge runtimes and browsers. `tsconfig.runtime.json` makes a Node global a type error there.
- **ES modules only.**
- **Outside data is checked once, where it comes in.** In the command, that is a schema with its interface in `src/cli/schemas.ts`. Code that apps or bundlers load has no Effect, so it has a plain check, such as `OPTIONS` in `src/config.ts`. Nothing is checked again further in, and nothing while a page renders.
- **Model output is untrusted input.** Bad output returns a result. It never throws, and it never runs without a limit.
- **Wrong use by a developer throws** a `BlankTranslationError` with a `code`.
- **The public types are in `test/public-api`.** A change there is a change for users, so it needs a changeset. Update the files with `pnpm build` and `pnpm --filter blank-translation exec vitest run -u test/public-api.test.ts`. The same test limits the size of `blank-translation/react` in the browser.
- **The oldest versions in `peerDependencies` are tested.** Raise one only when something needs it.
- **Message keys are stable.** Changing how a key is made means every user pays to translate again. A test protects it.
- **Original code only.** Do not copy or adapt code from other translation products.
- **An entry point is added when it works**, not as an empty placeholder.
