import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import type { Logger, Plugin } from 'vite';
import { type BuildTranslation, translateInBuild } from './build.ts';
import { EDITOR_PATH, forward, isLoopback, startEditor } from './dev.ts';
import { compactLocaleFile, normalizePath } from './locale-files.ts';
import { localeDirectory } from './setup-file.ts';
import { transform } from './transform/transform.ts';

export type VitePluginOptions = {
  /** Folder of the translation files. Default: the `directory` of your setup file. */
  readonly directory?: string;
  /**
   * Before `vite build`, translates new text with the local models of your setup file, such as
   * `localModel()`. It never calls a hosted model. `false` turns it off.
   */
  readonly translate?: false | BuildTranslation;
  /**
   * The in-app editor, `<TranslationEditor />` from `blank-translation/editor`. Default: on in `vite dev`, and off
   * in Vitest, where it would add its marks to the HTML that your tests see.
   */
  readonly editor?: boolean;
};

/** Makes `<T>` and `t()` work. Put it before the React plugin. */
export function blankTranslation({
  directory: given,
  translate = {},
  editor = process.env.VITEST === undefined,
}: VitePluginOptions = {}): Plugin {
  let root = process.cwd();
  /** The folder of the translation files, as a full path. */
  let directory = '';
  /**
   * True for a file of the translation folder. Vite gives the real path of a file, so a folder that apps share by a
   * link, or a short name on Windows, has two. Read late, because a first build can create the folder.
   */
  const isTranslation = (path: string): boolean => {
    if (!path.endsWith('.json')) return false;
    if (path.startsWith(`${directory}/`)) return true;
    return (
      existsSync(directory) && path.startsWith(`${normalizePath(realpathSync.native(directory))}/`)
    );
  };
  let building = false;
  let logger: Logger | undefined;
  /** What the editor last wrote to each locale file. Resolves when its save is answered. */
  const editorSaves = new Map<string, Promise<string | null>>();
  return {
    name: 'blank-translation',
    enforce: 'pre',
    // In development, each <T> marks its words so the editor can find them on the page. Elsewhere the empty text
    // lets the bundler drop that code.
    config(_, { command }) {
      const marks = command === 'serve' && editor ? '1' : '';
      return { define: { 'process.env.BLANK_TRANSLATION_EDITOR': JSON.stringify(marks) } };
    },
    configureServer(server) {
      if (!editor) return;
      const target = startEditor(server.config.root, (line) => server.config.logger.warn(line));
      server.middlewares.use((request, response, next) => {
        if (!request.url?.startsWith(`${EDITOR_PATH}/`)) return next();
        // vite --host listens on the network. Only this computer may edit the translations.
        if (!isLoopback(request.socket.remoteAddress ?? '')) {
          response.writeHead(403, { 'content-type': 'application/json' });
          response.end(JSON.stringify({ message: 'Only this computer can use the editor.' }));
          return;
        }
        const { pathname, searchParams } = new URL(request.url, 'http://localhost');
        if (pathname === `${EDITOR_PATH}/api/save`) {
          const file = normalizePath(resolve(directory, `${searchParams.get('locale')}.json`));
          const answered = new Promise((done) => response.once('close', done));
          editorSaves.set(
            file,
            answered.then(() => readFile(file, 'utf8').catch(() => null)),
          );
        }
        target.then((to) => (to ? forward(to, request, response) : next()));
      });
    },
    configResolved(config) {
      root = config.root;
      directory = normalizePath(localeDirectory(root, given));
      building = config.command === 'build';
      logger = config.logger;
    },
    // A changed locale file reloads the page, because nothing in the app accepts the change. After a save in
    // the editor that would lose the language and the state of the app, and the page already shows the saved
    // words. A server that renders the app still gets the new file.
    async hotUpdate({ file, read }) {
      const save = this.environment.name === 'client' ? editorSaves.get(file) : undefined;
      if (!save) return undefined;
      if ((await save) === (await read())) return [];
      // Someone else changed the file since.
      editorSaves.delete(file);
      return undefined;
    },
    // Before any file is read, so the bundle gets the new translations.
    async buildStart() {
      if (!building || translate === false) return;
      const log = (line: string) => (logger ? logger.info(line) : console.log(line));
      await translateInBuild({ root, log, ...translate });
    },
    transform(code, id) {
      const [path = id, query = ''] = id.split('?', 2);
      // The app asks for the file itself, such as `pl.json?raw`.
      if (/(^|&)(raw|url)(&|$)/.test(query)) return null;
      if (path.includes('/node_modules/')) return null;
      if (path.endsWith('.json')) {
        return isTranslation(path) ? { code: compactLocaleFile(code, path), map: null } : null;
      }
      if (!/\.[cm]?[jt]sx?$/.test(path)) return null;
      const result = transform(code, normalizePath(relative(root, path)));
      if (!result) return null;
      for (const warning of result.warnings) this.warn(warning);
      return { code: result.code, map: result.map };
    },
  };
}
