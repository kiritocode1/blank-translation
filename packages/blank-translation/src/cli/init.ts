import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from '@babel/parser';
import type * as t from '@babel/types';
import { Effect, Schema } from 'effect';
import MagicString from 'magic-string';
import { blankTranslation } from '../config.ts';
import { type Log, prepareLocales, runWithLog } from './commands.ts';
import { SetupProblem } from './errors.ts';
import { LocaleFiles, Lock, Output } from './services.ts';
import {
  chooseModel,
  MODEL_SETUPS,
  type ModelChoice,
  type ModelSetup,
  packagesOf,
  type SetupModel,
} from './setup-model.ts';

export type InitInput = {
  readonly root: string;
  /** The language the code is written in. */
  readonly sourceLocale: string;
  /** The languages to translate into. */
  readonly locales: readonly string[];
  /** The model of a new setup file. Default: what this computer already has. */
  readonly model?: SetupModel;
  readonly dryRun?: boolean;
};
export type InitOptions = InitInput & { readonly log: Log };

type Framework = 'next' | 'vite';
/** `after` is null when the file is kept as it is. */
type FileChange = { readonly path: string; readonly after: string | null; readonly note?: string };

const CONFIG_ENDS = ['ts', 'mts', 'js', 'mjs'];

const findSetupFile = (root: string): string | undefined =>
  CONFIG_ENDS.flatMap((end) => [`translation.${end}`, `src/translation.${end}`]).find((name) =>
    existsSync(join(root, name)),
  );

/**
 * Sets up a Next.js or Vite app: the setup file, the locale files, the request file and the bundler plugin.
 * Never replaces a file that exists. What it cannot change safely, it prints as a next step.
 */
export const init = Effect.fn('init')(function* (input: InitInput) {
  const { root, dryRun } = input;
  const out = yield* Output;
  const files = yield* LocaleFiles;
  // A setup file that exists already has its model.
  const choice = findSetupFile(root)
    ? undefined
    : yield* chooseModel(root, { from: input.sourceLocale, to: input.locales }, input.model);
  const { config, changes, steps, keptSetup } = yield* Effect.tryPromise({
    try: () => planInit(input, choice),
    catch: (error) => new SetupProblem({ message: (error as Error).message }),
  });

  const localeFiles = [
    ...config.locales
      .filter((locale) => locale !== config.sourceLocale)
      .map((locale) => `${config.directory}/${locale}.json`),
    `${config.directory}/index.ts`,
  ];
  const verb = (created: boolean) =>
    dryRun ? (created ? 'would create' : 'would update') : created ? 'created' : 'updated';
  const report: string[] = choice?.reason ? [`  ${choice.reason}`] : [];
  for (const change of changes) {
    const exists = existsSync(join(root, change.path));
    if (change.after === null)
      report.push(`  kept     ${change.path}${change.note ? `  ${change.note}` : ''}`);
    else report.push(`  ${verb(!exists).padEnd(8)} ${change.path}`);
  }
  for (const path of keptSetup ? [] : localeFiles) {
    if (!existsSync(join(root, path))) report.push(`  ${verb(true).padEnd(8)} ${path}`);
  }
  yield* out.line(report.join('\n'));

  if (!dryRun) {
    const directory = join(root, config.directory);
    yield* files.makeDirectory(directory);
    // The same lock as translate, which writes the same locale files.
    yield* Effect.scoped(
      Effect.gen(function* () {
        yield* (yield* Lock).hold(directory);
        for (const { path, after } of changes)
          if (after !== null) yield* files.write(join(root, path), after);
        if (!keptSetup) yield* prepareLocales(root, config);
      }),
    );
  }

  yield* out.line(
    ['', 'Next steps', ...steps.map((step, index) => `  ${index + 1}. ${step}`)].join('\n'),
  );
  if (dryRun) yield* out.line('Dry run: no file was changed.');
  return true;
});

/** Resolves to true when the app is set up. Rejects with the reason when init cannot set it up. */
export const initCommand = (options: InitOptions): Promise<boolean> =>
  runWithLog(init(options), options.log);

/** Reads the app and decides every file change and next step, without writing anything. */
async function planInit(
  { root, sourceLocale, ...options }: InitInput,
  choice: ModelChoice | undefined,
) {
  if (options.locales.length === 0) {
    throw new Error(
      'Name the languages to translate into, such as: npx blank-translation init --locale pl --locale ja',
    );
  }
  const locales = [sourceLocale, ...options.locales.filter((locale) => locale !== sourceLocale)];
  // Checks the locales the same way the setup file will.
  const config = blankTranslation({ sourceLocale, locales, model: async () => ({}) });
  const manifest = await readPackage(root);
  const framework = detect(manifest);
  if (!framework) {
    throw new Error(
      'init sets up Next.js and Vite apps, and this package.json has neither. Write translation.ts yourself, as in the quick start of the README.',
    );
  }

  const changes: FileChange[] = [];
  const steps: string[] = [];
  const setupFile = findSetupFile(root);
  const model = choice && MODEL_SETUPS[choice.model];
  changes.push(
    setupFile || !model
      ? { path: setupFile ?? 'translation.ts', after: null }
      : { path: 'translation.ts', after: setupSource(sourceLocale, locales, model) },
  );
  if (setupFile) {
    // The setup file decides the languages. Locale files written from --locale would disagree with it.
    steps.push(
      `${setupFile} exists, so init kept it and its languages. Add ${options.locales.join(', ')} to its locales, then run: npx blank-translation translate`,
    );
  }

  if (framework === 'next') {
    const requestFile = ['translation.request.ts', 'src/translation.request.ts'].find((name) =>
      existsSync(join(root, name)),
    );
    const routed = localeIsRootParam(root);
    const nextVersion = await installedVersion(root, manifest, 'next');
    // next/root-params came with Next.js 16.3.
    const rootParams = routed && nextVersion !== null && compare(nextVersion, [16, 3]) >= 0;
    if (routed && !rootParams) {
      steps.push(
        `The language is read from a cookie for now. With Next.js 16.3 or later, ${'translation.request.ts'} can read the [locale] folder with next/root-params, which is faster.`,
      );
    }

    changes.push(
      requestFile
        ? { path: requestFile, after: null }
        : { path: 'translation.request.ts', after: requestSource(rootParams) },
    );
    changes.push(await bundlerConfig(root, 'next', steps));
    const layout = [
      'app/[locale]/layout.tsx',
      'src/app/[locale]/layout.tsx',
      'app/layout.tsx',
      'src/app/layout.tsx',
    ].find((path) => existsSync(join(root, path)));
    // A request file that was kept can read a cookie, also when the routes have a [locale] folder.
    const readsFolder = requestFile
      ? (await readFile(join(root, requestFile), 'utf8')).includes('next/root-params')
      : rootParams;
    const layoutCode = layout ? await readFile(join(root, layout), 'utf8') : '';
    if (!layoutCode.includes('TranslationProvider')) {
      // With cacheComponents, which create-next-app turns on, a build fails when a page reads a cookie
      // outside <Suspense>.
      const provider = '<TranslationProvider>{children}</TranslationProvider>';
      steps.push(
        `Wrap the content of <body> in ${layout ?? 'your root layout'}, so that client components get the language:\n` +
          (readsFolder ? '' : `       import { Suspense } from 'react';\n`) +
          `       import { TranslationProvider } from 'blank-translation/server';\n` +
          `       <body>${readsFolder ? provider : `<Suspense>${provider}</Suspense>`}</body>`,
      );
    }
    if (rootParams && layout && !layoutCode.includes('generateStaticParams')) {
      // From the locale index, because a setup file that was kept can have other languages than --locale.
      const index = `${'../'.repeat(layout.split('/').length - 1)}locales`;
      steps.push(
        `Name the languages in ${layout}, so that Next.js builds each page once per language:\n` +
          `       import { locales } from '${index}';\n` +
          '       export const generateStaticParams = () => locales.locales.map((locale) => ({ locale }));',
      );
    }
  } else {
    changes.push(await bundlerConfig(root, 'vite', steps));
    // The locales folder is next to package.json, and the entry of a Vite app is usually in src.
    const entry = ['src/main.tsx', 'src/main.jsx', 'src/main.ts', 'src/main.js'].find((path) =>
      existsSync(join(root, path)),
    );
    steps.push(
      `Load a language and give it to your app${entry ? ` in ${entry}` : ''}:\n` +
        `       import { TranslationProvider } from 'blank-translation/react';\n` +
        `       import { locales } from '${entry ? '..' : '.'}/locales';\n` +
        `       const translations = await locales.load(navigator.language.split('-')[0]);\n` +
        '       <TranslationProvider translations={translations}><App /></TranslationProvider>',
    );
  }

  const installer = packageManager(root);
  // A setup file that was kept can need a package that is not installed, for example after a copy.
  const packages = model
    ? model.packages
    : packagesOf(await readFile(join(root, setupFile ?? 'translation.ts'), 'utf8'));
  const missing = ['blank-translation', ...packages].filter((name) => !dependsOn(manifest, name));
  if (missing.length)
    steps.unshift(`Install ${missing.join(' and ')}: ${installer} ${missing.join(' ')}`);
  steps.push(
    ...(model && !choice.ready ? [model.step] : []),
    'Wrap text in <T> from blank-translation/react, then run: npx blank-translation translate',
  );
  return { config, changes, steps, keptSetup: setupFile !== undefined };
}

const LAYOUT_ENDS = ['tsx', 'ts', 'jsx', 'js'];

/**
 * True when [locale] is a segment of the root layout, so next/root-params has it. A layout in app/ above
 * [locale] is the root layout instead, and then [locale] is an ordinary dynamic segment.
 */
export function localeIsRootParam(root: string): boolean {
  return ['app', 'src/app'].some((app) => {
    const has = (folder: string) =>
      LAYOUT_ENDS.some((end) => existsSync(join(root, folder, `layout.${end}`)));
    return !has(app) && has(join(app, '[locale]'));
  });
}

/** The installed version of a package, or else the lowest version its range in package.json allows. */
async function installedVersion(
  root: string,
  manifest: Manifest,
  name: string,
): Promise<[number, number] | null> {
  const installed = await readFile(join(root, 'node_modules', name, 'package.json'), 'utf8')
    .then((text) => (JSON.parse(text) as { version?: string }).version)
    .catch(() => undefined);
  const range = installed ?? manifest.dependencies?.[name] ?? manifest.devDependencies?.[name];
  const found = range?.match(/(\d+)\.(\d+)/);
  return found ? [Number(found[1]), Number(found[2])] : null;
}

const compare = (a: readonly [number, number], b: readonly [number, number]): number =>
  a[0] - b[0] || a[1] - b[1];

/** The parts of package.json that init reads. Other fields are ignored. */
const Manifest = Schema.Struct({
  dependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  devDependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});
type Manifest = typeof Manifest.Type;
const decodeManifest = Schema.decodeUnknownSync(Schema.fromJsonString(Manifest));

async function readPackage(root: string): Promise<Manifest> {
  const path = join(root, 'package.json');
  let content: string;
  try {
    content = await readFile(path, 'utf8');
  } catch {
    throw new Error(`Could not read ${path}. Run init in the folder of your app.`);
  }
  try {
    return decodeManifest(content);
  } catch (issue) {
    throw new Error(`${path} is not a valid package.json: ${String(issue)}`);
  }
}

const dependsOn = (manifest: Manifest, name: string): boolean =>
  !!(manifest.dependencies?.[name] ?? manifest.devDependencies?.[name]);

const detect = (manifest: Manifest): Framework | null =>
  dependsOn(manifest, 'next') ? 'next' : dependsOn(manifest, 'vite') ? 'vite' : null;

function packageManager(root: string): string {
  if (existsSync(join(root, 'pnpm-lock.yaml'))) return 'pnpm add';
  if (existsSync(join(root, 'yarn.lock'))) return 'yarn add';
  if (existsSync(join(root, 'bun.lock')) || existsSync(join(root, 'bun.lockb'))) return 'bun add';
  return 'npm install';
}

/** Adds the plugin to the existing config, creates one for Next.js, or explains what to add. */
async function bundlerConfig(
  root: string,
  framework: Framework,
  steps: string[],
): Promise<FileChange> {
  const existing = CONFIG_ENDS.map((end) => `${framework}.config.${end}`).find((name) =>
    existsSync(join(root, name)),
  );
  if (!existing) {
    if (framework === 'next') return { path: 'next.config.ts', after: NEXT_CONFIG };
    steps.push(
      "Create vite.config.ts with the plugin before React: plugins: [blankTranslation(), react()], imported from 'blank-translation/vite'.",
    );
    return { path: 'vite.config.ts', after: null, note: 'not found' };
  }
  const code = await readFile(join(root, existing), 'utf8');
  const changed =
    framework === 'next' ? wrapNextConfig(code, existing) : addVitePlugin(code, existing);
  if (changed === code) return { path: existing, after: null, note: 'already uses the plugin' };
  if (changed !== null) return { path: existing, after: changed };
  steps.push(
    framework === 'next'
      ? `Wrap the config that ${existing} exports: export default withBlankTranslation(config), imported from 'blank-translation/next'.`
      : `Add blankTranslation() before react() in the plugins of ${existing}, imported from 'blank-translation/vite'.`,
  );
  return { path: existing, after: null, note: 'could not change it, see the next steps' };
}

const NEXT_CONFIG = `import { withBlankTranslation } from 'blank-translation/next';

export default withBlankTranslation({});
`;

/**
 * `export default config` becomes `export default withBlankTranslation(config)`. Returns the code as it is
 * when the exported value already calls withBlankTranslation, and null when there is no value to wrap.
 */
export function wrapNextConfig(code: string, file: string): string | null {
  const program = parseModule(code, file);
  if (!program) return null;
  const exported = program.body.find((node) => node.type === 'ExportDefaultDeclaration');
  const value = exported?.declaration;
  if (!value || value.type.endsWith('Declaration') || value.start == null || value.end == null)
    return null;
  const name = importedName(program, 'blank-translation/next', 'withBlankTranslation');
  if (name && callsTo(value, name)) return code;
  const out = new MagicString(code);
  out.appendLeft(value.start, `${name ?? 'withBlankTranslation'}(`);
  out.appendLeft(value.end, ')');
  if (!name)
    addImport(out, program, "import { withBlankTranslation } from 'blank-translation/next';");
  return out.toString();
}

/**
 * Puts `blankTranslation()` first in the `plugins` of the exported config, before the React plugin.
 * Returns the code as it is when the plugin is already in that list, and null when the list is not found.
 */
export function addVitePlugin(code: string, file: string): string | null {
  const program = parseModule(code, file);
  const plugins = program && exportedPlugins(program);
  if (!program || !plugins || plugins.start == null) return null;
  const name = importedName(program, 'blank-translation/vite', 'blankTranslation');
  if (name && plugins.elements.some((element) => element && callsTo(element, name))) return code;
  const out = new MagicString(code);
  const call = `${name ?? 'blankTranslation'}()`;
  const [first] = plugins.elements;
  if (first?.start != null) out.appendLeft(first.start, `${call}, `);
  else out.appendLeft(plugins.start + 1, call);
  if (!name) addImport(out, program, "import { blankTranslation } from 'blank-translation/vite';");
  return out.toString();
}

/** The local name of `exported` imported from `source`, such as `bt` in `import { blankTranslation as bt }`. */
function importedName(program: t.Program, source: string, exported: string): string | null {
  for (const node of program.body) {
    if (node.type !== 'ImportDeclaration' || node.source.value !== source) continue;
    for (const specifier of node.specifiers) {
      if (specifier.type !== 'ImportSpecifier') continue;
      const name =
        specifier.imported.type === 'Identifier'
          ? specifier.imported.name
          : specifier.imported.value;
      if (name === exported) return specifier.local.name;
    }
  }
  return null;
}

/** True when `node` contains a call of the function `name`. */
function callsTo(node: t.Node, name: string): boolean {
  if (
    node.type === 'CallExpression' &&
    node.callee.type === 'Identifier' &&
    node.callee.name === name
  )
    return true;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key.endsWith('Comments')) continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (typeof child === 'object' && child !== null && typeof child.type === 'string') {
        if (callsTo(child as t.Node, name)) return true;
      }
    }
  }
  return false;
}

/**
 * The `plugins` array of the config the file exports: `export default { ... }`, `defineConfig({ ... })`,
 * `defineConfig(() => ({ ... }))`, or a variable that holds one of those. Only its own `plugins`, not one
 * nested in an option such as `css.postcss.plugins`.
 */
function exportedPlugins(program: t.Program): t.ArrayExpression | null {
  const exported = program.body.find((node) => node.type === 'ExportDefaultDeclaration');
  let value: t.Node | null | undefined = exported?.declaration;
  for (let depth = 0; value && depth < 6; depth++) {
    if (value.type === 'ObjectExpression') {
      for (const property of value.properties) {
        if (property.type !== 'ObjectProperty' || property.computed) continue;
        const key = property.key;
        const named =
          (key.type === 'Identifier' && key.name === 'plugins') ||
          (key.type === 'StringLiteral' && key.value === 'plugins');
        if (named) return property.value.type === 'ArrayExpression' ? property.value : null;
      }
      return null;
    }
    if (value.type === 'CallExpression') value = value.arguments[0];
    else if (value.type === 'ArrowFunctionExpression' || value.type === 'FunctionExpression') {
      const body: t.Node = value.body;
      value =
        body.type === 'BlockStatement'
          ? body.body.find((statement) => statement.type === 'ReturnStatement')?.argument
          : body;
    } else if (
      value.type === 'TSAsExpression' ||
      value.type === 'TSSatisfiesExpression' ||
      value.type === 'ParenthesizedExpression'
    ) {
      value = value.expression;
    } else if (value.type === 'Identifier') {
      const name: string = value.name;
      const declared: t.VariableDeclarator | undefined = program.body
        .flatMap((node) => (node.type === 'VariableDeclaration' ? node.declarations : []))
        .find(
          (declaration) => declaration.id.type === 'Identifier' && declaration.id.name === name,
        );
      value = declared?.init;
    } else return null;
  }
  return null;
}

/** After the last import, or at the top. */
function addImport(out: MagicString, program: t.Program, line: string): void {
  const last = program.body.filter((node) => node.type === 'ImportDeclaration').at(-1);
  if (last?.end != null) out.appendLeft(last.end, `\n${line}`);
  else out.prepend(`${line}\n\n`);
}

function parseModule(code: string, file: string): t.Program | null {
  try {
    const plugins = file.endsWith('.ts') || file.endsWith('.mts') ? (['typescript'] as const) : [];
    return parse(code, { sourceType: 'module', plugins: [...plugins] }).program;
  } catch {
    return null;
  }
}

function setupSource(sourceLocale: string, locales: readonly string[], model: ModelSetup): string {
  return `import { blankTranslation } from 'blank-translation';
${model.import}

export const bt = blankTranslation({
  sourceLocale: '${sourceLocale}',
  locales: [${locales.map((locale) => `'${locale}'`).join(', ')}],
  // ${model.comment}
  model: ${model.call},
  // Style rules for the model, such as: 'Speak to the reader informally.'
  // instructions: '',
});
`;
}

function requestSource(routed: boolean): string {
  if (routed) {
    return `import { defineRequest } from 'blank-translation/server';
import { locale } from 'next/root-params';
import { locales } from './locales';

// The language comes from the [locale] folder of your routes.
export default defineRequest({ locales, locale });
`;
  }
  return `import { defineRequest } from 'blank-translation/server';
import { cookies } from 'next/headers';
import { locales } from './locales';

// The language comes from a cookie called "locale". A [locale] folder in your routes is faster, because
// Next.js can then build each page once per language. See "Page size in Next.js" in the README.
export default defineRequest({
  locales,
  locale: async () => (await cookies()).get('locale')?.value,
});
`;
}
