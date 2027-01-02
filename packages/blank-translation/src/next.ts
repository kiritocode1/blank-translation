import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { relative, resolve } from 'node:path';
import type { NextConfig } from 'next';
import type { TurbopackRuleConfigCollection } from 'next/dist/server/config-shared';
import { type BuildTranslation, translateInBuild } from './build.ts';
import { startEditorForNext, URL_ENV } from './dev.ts';
import { normalizePath } from './locale-files.ts';
import type { LoaderOptions } from './next-loader.ts';
import { localeDirectory } from './setup-file.ts';

export type NextPluginOptions = {
  /** Folder of the translation files. Default: the `directory` of your setup file. */
  readonly directory?: string;
  /** The file that finds the language of a request. Default: `translation.request.ts`, also in `src`. */
  readonly request?: string;
  /** Folder of the app, when you run `next build <folder>` from another one. Use `import.meta.dirname`. */
  readonly root?: string;
  /**
   * Before `next build`, translates new text with the local models of your setup file, such as
   * `localModel()`. It never calls a hosted model. `false` turns it off.
   */
  readonly translate?: false | BuildTranslation;
  /** The in-app editor, `<TranslationEditor />` from `blank-translation/editor`. Default: on in `next dev`. */
  readonly editor?: boolean;
};

type ConfigFunction = (
  phase: string,
  context: { defaultConfig: NextConfig },
) => NextConfig | Promise<NextConfig>;

const REQUEST = 'blank-translation/request';

/** Makes `<T>` and `t()` work, with Turbopack and with webpack. Accepts a config or a config function. */
export function withBlankTranslation(config?: NextConfig, options?: NextPluginOptions): NextConfig;
export function withBlankTranslation(
  config: ConfigFunction,
  options?: NextPluginOptions,
): ConfigFunction;
export function withBlankTranslation(
  config: NextConfig | ConfigFunction = {},
  options: NextPluginOptions = {},
): NextConfig | ConfigFunction {
  if (typeof config !== 'function') return extend(config, options);
  return async (phase, context) => extend(await config(phase, context), options);
}

function extend(config: NextConfig, options: NextPluginOptions): NextConfig {
  const root = options.root ?? process.cwd();
  const names = options.request
    ? [options.request]
    : ['translation.request.ts', 'src/translation.request.ts'];
  const request = names.map((name) => resolve(root, name)).find((path) => existsSync(path));
  const loaderOptions: LoaderOptions = {
    directory: localeDirectory(root, options.directory),
    // Reported when a file needs it. A production server has only the built app and must still start.
    ...(request
      ? {}
      : {
          missingRequestFile: `Could not find ${names.join(' or ')} in ${root}. It tells server components which language to show.`,
        }),
  };
  const loader = {
    loader: createRequire(import.meta.url).resolve('blank-translation/next-loader'),
    options: loaderOptions,
  };
  const { translate = {} } = options;
  const editing = options.editor !== false && process.env.NODE_ENV === 'development';
  const editor = editing ? startEditorForNext(root, (line) => console.warn(line)) : null;
  return {
    ...config,
    // In development, each <T> marks its words, on the server and in the browser, so the editor finds them.
    // The page calls the editor on 127.0.0.1 directly, at the address in URL_ENV. Elsewhere the empty text
    // lets the bundler drop that code.
    env: {
      ...config.env,
      BLANK_TRANSLATION_EDITOR: editing ? '1' : '',
      ...(editor ? { [URL_ENV]: editor } : {}),
    },
    // Only `next build` calls this, and before it compiles anything, so the new translations are in
    // the build. Returning null keeps the build ID that Next would make.
    ...(translate === false
      ? {}
      : {
          generateBuildId: async () => {
            await translateInBuild({ root, log: (line) => console.log(line), ...translate });
            return config.generateBuildId ? config.generateBuildId() : null;
          },
        }),
    turbopack: {
      ...config.turbopack,
      rules: addRules(config.turbopack?.rules, {
        condition: {
          all: [{ not: 'foreign' }, { content: /blank-translation\/(react|server)/ }],
        },
        loaders: [loader],
      }),
      resolveAlias: {
        ...config.turbopack?.resolveAlias,
        ...(request ? { [REQUEST]: `./${normalizePath(relative(root, request))}` } : {}),
      },
    },
    webpack(webpackConfig, context) {
      if (request) {
        webpackConfig.resolve.alias = { ...webpackConfig.resolve.alias, [REQUEST]: request };
      }
      webpackConfig.module.rules.push({
        test: /\.[jt]sx?$/,
        exclude: /node_modules/,
        enforce: 'pre',
        use: [loader],
      });
      return config.webpack ? config.webpack(webpackConfig, context) : webpackConfig;
    },
  };
}

type Rules = Record<string, TurbopackRuleConfigCollection>;
type Rule = Exclude<TurbopackRuleConfigCollection, readonly unknown[]>;

/** Keeps the app's own rules for the same files. */
function addRules(rules: Rules = {}, rule: Rule): Rules {
  const added: Rules = { ...rules };
  for (const glob of ['*.tsx', '*.jsx', '*.ts', '*.js']) {
    const own = rules[glob];
    added[glob] = own === undefined ? rule : [rule, ...(Array.isArray(own) ? own : [own])];
  }
  return added;
}
