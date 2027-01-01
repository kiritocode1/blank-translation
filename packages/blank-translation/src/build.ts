import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export type BuildTranslation = {
  /** Seconds the build waits for new translations. Default: 120. */
  readonly timeLimit?: number;
};

type Options = BuildTranslation & {
  readonly root: string;
  readonly log: (line: string) => void;
  /** The program to run. Tests replace the command. */
  readonly command?: readonly string[];
  /** Seconds after the limit until a command that did not stop by itself is killed. */
  readonly grace?: number;
};

/** What `translate --local-only` says without a local model. A build without one stays quiet. */
export const NO_LOCAL_MODEL =
  'No model in the setup file runs on this computer, so nothing was translated.';

// A Next.js build loads next.config again in its workers. They inherit this variable, set to the app's
// folder, and skip the run for that app. The process that set it remembers so in `own`, so that it can
// translate again in a later build, and another app in the same process is not skipped.
const STARTED = 'BLANK_TRANSLATION_BUILD';
const own = new Set<string>();
const running = new Map<string, Promise<void>>();

/**
 * Translates new text with the local models of the setup file, before the bundler reads the locale
 * files. Runs `blank-translation translate --local-only` as its own process: the model stays out of
 * the bundler's memory. The command saves each text and stops itself at the time limit, and it also stops
 * when this process ends, because its input closes. The build never fails because of it. `blank-translation check` is the step that fails in CI.
 */
export function translateInBuild(options: Options): Promise<void> {
  const { root } = options;
  if (process.env[STARTED] === root && !own.has(root)) return Promise.resolve();
  // One run per app at a time. A later build, such as in watch mode, runs again.
  let run = running.get(root);
  if (!run) {
    run = start(options).finally(() => running.delete(root));
    running.set(root, run);
  }
  return run;
}

function start({ root, log, timeLimit = 120, command, grace = 10 }: Options): Promise<void> {
  const [program = process.execPath, ...args] = command ?? [
    process.execPath,
    fileURLToPath(new URL('./cli.js', import.meta.url)),
    'translate',
    '--local-only',
    '--attached',
    '--time-limit',
    String(timeLimit),
  ];
  return new Promise((resolve) => {
    const child = spawn(program, args, {
      cwd: root,
      env: { ...process.env, [STARTED]: root },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    own.add(root);
    process.env[STARTED] = root;
    const say = (text: string) => {
      for (const line of text.split('\n')) {
        if (line.trim() && line !== NO_LOCAL_MODEL) log(`blank-translation  ${line}`);
      }
    };
    child.stdout.setEncoding('utf8').on('data', say);
    child.stderr.setEncoding('utf8').on('data', say);

    let killed = false;
    // The command stops itself. This is for one that cannot, such as in the middle of a download.
    const limit = setTimeout(
      () => {
        killed = true;
        child.kill('SIGKILL');
      },
      (timeLimit + grace) * 1000,
    );
    limit.unref();

    let finished = false;
    const finish = (code: number | null, error?: Error) => {
      if (finished) return;
      finished = true;
      clearTimeout(limit);
      if (error) say(`could not start: ${error.message}`);
      else if (killed) {
        say(
          'The translation did not stop in time, so the build ended it. To download a model or to translate many texts, run this once before you build: npx blank-translation translate',
        );
      } else if (code === 2) say('The build goes on without new translations.');
      resolve();
    };
    child.on('error', (error) => finish(null, error));
    child.on('close', (code) => finish(code));
  });
}
