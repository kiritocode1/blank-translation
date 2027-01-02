import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Result } from 'effect';
import { fromJson, PackageJson } from './schemas.ts';

// Reading the command line. Kept apart from main.ts, which runs the command as soon as it loads.

const HELP = `Usage: blank-translation <command> [options]

Commands
  init        Set up a Next.js or Vite app: the setup file, the locale files, the plugin and the provider
  find        List the text in your code that is not in <T> or t() yet
  wrap        Put that text into <T> and t() for you, where it is clear how
  translate   Find new text in your code, translate it and save it in your locale files
  check       Fail when a translation is missing or broken. For CI. Calls no model.
  review      List the translations that wait for a person, and approve or reject them
  edit        Serve the in-app editor. The plugins start it in development

Run blank-translation <command> --help for the options of a command, or --version.

Exit codes: 0 done, 1 a text failed, 2 a problem with the setup or the command, 130 stopped.

How to write each kind of text, for people and coding agents: node_modules/blank-translation/GUIDE.md
`;

const COMMANDS = {
  init: `Usage: blank-translation init --locale <locale> [--locale <locale>] [options]

Writes translation.ts, the locale files and, for Next.js, translation.request.ts. Adds the plugin to
next.config or vite.config, and the provider to the root layout or src/main. Nothing else in your files
changes, and what it cannot add safely, it prints as a next step.

Options
  --locale <locale>   A language to translate into, such as pl or pt-BR. Repeat it for more.
  --source <locale>   The language your code is written in. Default: en
  --model <name>      What translates: claude-code, codex, opencode, claude-api, gateway or local. Default: the
                      first of claude-code, codex, claude-api and gateway that is signed in or has its key,
                      or else local, which runs on this computer.
  --dry-run           Show what would change, and change nothing
`,
  find: `Usage: blank-translation find [file or folder] [options]

Lists the text that people see and that is not in <T> or t() yet, with its file and line. Changes nothing
and calls no model. It reads the files with JSX. Text with translate="no" on its element is left out.

Options
  --config <file>     Setup file. Default: translation.ts, also in src
`,
  wrap: `Usage: blank-translation wrap [file or folder] [options]

Puts the text in your JSX into <T>, and the text in attributes such as placeholder into t(), and adds the
imports. Your pages look the same as before. What needs a decision, such as a plural, it leaves alone and
lists with the reason. It changes only files without uncommitted changes, so that git can undo it.

Options
  --dry-run           Show what would be wrapped, and change nothing
  --force             Also change files that have uncommitted changes, or that are not in git
  --config <file>     Setup file. Default: translation.ts, also in src
`,
  translate: `Usage: blank-translation translate [options]

Saves each batch as it finishes, so Ctrl+C keeps what is done and the next run continues.

Options
  --locale <locale>   Only this language. Repeat it for more.
  --prune             Also delete translations of text that is no longer in the code
  --dry-run           Show what would be translated or deleted. Calls no model and changes nothing.
  --local-only        Use only the models of your list that run on this computer. Builds run this.
  --time-limit <s>    Stop after this many seconds, and say what is missing. Builds set it.
  --attached          Stop when the process that started it closes its input. The plugins use it.
  --config <file>     Setup file. Default: translation.ts, also in src
`,
  check: `Usage: blank-translation check [options]

Exits with an error when a text has no translation, a translation is broken, or the code has no <T> or
t() at all. Calls no model.

Options
  --locale <locale>   Only this language. Repeat it for more.
  --config <file>     Setup file. Default: translation.ts, also in src
`,
  review: `Usage: blank-translation review [options]

Without options, lists every translation that waits for a person, with the reason.

Options
  --accept <key>      Approve a text, so that your app shows it. A start of the key is enough. "all" approves
                      every text that passes the checks. Repeat it for more.
  --reject <key>      Delete a translation, so that the next translate tries again. Repeat it for more.
  --locale <locale>   Only this language. Repeat it for more.
  --dry-run           Show what would change, and change nothing
  --config <file>     Setup file. Default: translation.ts, also in src
`,
  edit: `Usage: blank-translation edit [options]

Serves the editor behind <TranslationEditor /> from blank-translation/editor. The Vite and Next.js
plugins start it in development, so you rarely run it yourself. Ctrl+C stops it.

Options
  --locale <locale>   Only this language. Repeat it for more.
  --port <port>       The port. Default: PORT, or a free one.
  --attached          Stop when the process that started it closes its input. The plugins use it.
  --config <file>     Setup file. Default: translation.ts, also in src
`,
} as const;

export type Command = keyof typeof COMMANDS;
const isCommand = (name: string): name is Command => Object.hasOwn(COMMANDS, name);

const OPTIONS = {
  locale: { type: 'string', multiple: true },
  source: { type: 'string' },
  model: { type: 'string' },
  accept: { type: 'string', multiple: true },
  reject: { type: 'string', multiple: true },
  prune: { type: 'boolean' },
  'dry-run': { type: 'boolean' },
  force: { type: 'boolean' },
  'local-only': { type: 'boolean' },
  'time-limit': { type: 'string' },
  port: { type: 'string' },
  attached: { type: 'boolean' },
  config: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
} as const;

const ALLOWED: Record<Command, readonly string[]> = {
  init: ['locale', 'source', 'model', 'dry-run'],
  translate: ['locale', 'prune', 'dry-run', 'local-only', 'time-limit', 'attached', 'config'],
  find: ['config'],
  wrap: ['dry-run', 'force', 'config'],
  check: ['locale', 'config'],
  review: ['locale', 'accept', 'reject', 'dry-run', 'config'],
  edit: ['locale', 'port', 'attached', 'config'],
};

const read = (args: string[]) => parseArgs({ args, options: OPTIONS, allowPositionals: true });
export type Values = ReturnType<typeof read>['values'];

/** What the arguments ask for: a text to print with an exit code, or a command to run. */
export type Parsed =
  | {
      readonly kind: 'answer';
      readonly text: string;
      readonly code: 0 | 2;
      readonly stderr: boolean;
    }
  | {
      readonly kind: 'run';
      readonly command: Command;
      readonly values: Values;
      readonly path?: string;
    };

/** Reads the arguments. Wrong input gets a short reason, a suggestion when one is close, and the help. */
export function parseCommand(argv: readonly string[]): Parsed {
  const usage = (text: string): Parsed => ({ kind: 'answer', text, code: 2, stderr: true });
  let parsed: ReturnType<typeof read>;
  try {
    parsed = read([...argv]);
  } catch (error) {
    const option = /'(-{1,2}[^']+)'/.exec((error as Error).message)?.[1] ?? '';
    const name = option.replace(/^-+/, '');
    const command = argv.find(isCommand);
    return usage(
      `Unknown option ${option}.${suggest(name, command ? ALLOWED[command] : Object.keys(OPTIONS), '--')}\n\n${command ? COMMANDS[command] : HELP}`,
    );
  }
  const { values, positionals } = parsed;
  const [command, extra] = positionals;
  if (values.version) return { kind: 'answer', text: version(), code: 0, stderr: false };
  if (!command) {
    return values.help ? { kind: 'answer', text: HELP, code: 0, stderr: false } : usage(HELP);
  }
  if (!isCommand(command)) {
    return usage(
      `Unknown command "${command}".${suggest(command, Object.keys(COMMANDS), '')}\n\n${HELP}`,
    );
  }
  if (values.help) return { kind: 'answer', text: COMMANDS[command], code: 0, stderr: false };
  if (extra !== undefined && command !== 'find' && command !== 'wrap') {
    return usage(`Unexpected "${extra}". Use --locale for a language.\n\n${COMMANDS[command]}`);
  }
  const wrong = Object.keys(values).find((name) => !ALLOWED[command].includes(name));
  if (wrong) {
    return usage(
      `${command} has no option --${wrong}.${suggest(wrong, ALLOWED[command], '--')}\n\n${COMMANDS[command]}`,
    );
  }
  return { kind: 'run', command, values, ...(extra === undefined ? {} : { path: extra }) };
}

/** " Did you mean translate?" when a known name is at most two edits away. */
function suggest(input: string, names: readonly string[], prefix: string): string {
  const close = names
    .map((name) => ({ name, distance: editDistance(input, name) }))
    .filter(({ distance }) => distance <= 2)
    .sort((a, b) => a.distance - b.distance)[0];
  return close ? ` Did you mean ${prefix}${close.name}?` : '';
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const replace = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current[j] = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, replace);
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/** From the built file, the package is one folder up. From the source, two. */
function version(): string {
  for (const path of ['../package.json', '../../package.json']) {
    const url = new URL(path, import.meta.url);
    if (!existsSync(url)) continue;
    const found = Result.getOrUndefined(fromJson(PackageJson)(readFileSync(url, 'utf8')));
    if (found?.name === 'blank-translation' && found.version) return found.version;
  }
  return 'unknown';
}
