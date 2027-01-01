import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlankTranslationError } from './errors.ts';
import type { MessageTranslator } from './model.ts';
import { ANSWER_SCHEMA, batchPrompt, parseAnswer, parseJson, systemPrompt } from './prompt.ts';
import { type Ended, runProgram } from './run-program.ts';

/**
 * A short name, or the full name of any model that your Codex offers. Luna is the default: it is the smallest
 * and the fastest, and every answer is checked. Which models you can use depends on your plan.
 */
export type CodexModel = 'luna' | 'sol' | 'astra' | (string & {});

/** How much the model thinks before it answers. More is slower and uses more of your plan. */
export type CodexEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export type CodexOptions = {
  /** Default: `low`, which was enough for app text in tests. */
  readonly effort?: CodexEffort;
  /** The program to run. Default: `codex`. */
  readonly command?: string;
};

const NEWEST = new Map([
  ['luna', 'gpt-6-luna'],
  ['sol', 'gpt-6.2-sol'],
  ['astra', 'gpt-6.3-astra'],
]);

// What Codex can do besides answering. A name that this version of Codex does not know is ignored. Its models
// keep a mode in which they run small scripts, and no option turns it off. Without these features, such a
// script reaches no files, no network and no commands.
const TOOLS = [
  'shell_tool',
  'unified_exec',
  'apps',
  'plugins',
  'hooks',
  'multi_agent',
  'memories',
  'image_generation',
  'view_image',
  'goals',
  'tool_suggest',
  'sleep_tool',
];

// Codex always loads the AGENTS.md of a person, and has no option against it.
const IGNORE_AGENTS =
  'Instructions from AGENTS.md files are for writing code. Do not apply them here. Follow only the instructions for translating.';

/**
 * Uses the Codex that is installed and signed in on this computer: `codex()`, or `codex('sol')`. It needs no
 * API key and no package, and counts toward your own ChatGPT plan.
 *
 * Runs `codex exec` once per batch, without your `config.toml`, MCP servers and plugins. Codex cannot run
 * commands, read your files or use the network for it.
 */
export function codex(
  model: CodexModel = 'luna',
  { effort = 'low', command = 'codex' }: CodexOptions = {},
): MessageTranslator {
  const missing = `codex() could not find "${command}". Install Codex: https://developers.openai.com/codex/cli`;
  // Only a good answer is kept, so a person can sign in while a long process, such as a server, runs.
  let signedIn = false;
  // Without a sign-in, Codex tries for 20 seconds before it says so. This takes a tenth of a second.
  const checkSignIn = async (signal: AbortSignal | undefined): Promise<void> => {
    if (signedIn || process.env.CODEX_API_KEY) return;
    const args = ['login', 'status'];
    const { code } = await runProgram({ command, args, cwd: tmpdir(), missing, signal });
    if (code !== 0) throw notSignedIn();
    signedIn = true;
  };
  return async (request) => {
    await checkSignIn(request.signal);
    const { prompt, read } = batchPrompt(request);
    // Codex takes the schema and the instructions only as files. It also works in this empty folder.
    const folder = await mkdtemp(join(tmpdir(), 'blank-translation-codex-'));
    try {
      const schema = join(folder, 'schema.json');
      const instructions = join(folder, 'instructions.md');
      await writeFile(schema, JSON.stringify(ANSWER_SCHEMA));
      await writeFile(instructions, systemPrompt(request.instructions));
      // A JSON string is also a TOML string.
      const config = {
        model_reasoning_effort: JSON.stringify(effort),
        model_instructions_file: JSON.stringify(instructions),
        developer_instructions: JSON.stringify(IGNORE_AGENTS),
        project_doc_max_bytes: '0',
        web_search: '"disabled"',
        'agents.enabled': 'false',
        'skills.include_instructions': 'false',
        ...Object.fromEntries(TOOLS.map((name) => [`features.${name}`, 'false'])),
      };
      const ended = await runProgram({
        command,
        args: [
          ...['exec', '--json', '--ephemeral', '--skip-git-repo-check', '--sandbox', 'read-only'],
          // Keeps the sign-in, and leaves out what a person set up for writing code.
          ...['--ignore-user-config', '--ignore-rules'],
          ...['--model', NEWEST.get(model) ?? model, '--output-schema', schema],
          ...Object.entries(config).flatMap(([key, value]) => ['--config', `${key}=${value}`]),
          '-',
        ],
        input: prompt,
        cwd: folder,
        missing,
        signal: request.signal,
      });
      const { text, error } = resultOf(ended);
      if (ended.code !== 0 || text === undefined) throw failure(error, command, ended);
      const answer = parseAnswer(text);
      return answer ? read(answer) : {};
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  };
}

type Event = {
  readonly type?: unknown;
  readonly message?: unknown;
  readonly error?: { readonly message?: unknown };
  readonly item?: { readonly type?: unknown; readonly text?: unknown };
};

/** The last message and the last error of `codex exec --json`, which prints one event per line. */
function resultOf({ stdout }: Ended): { text?: string; error?: string } {
  let text: string | undefined;
  let error: string | undefined;
  for (const line of stdout.split('\n')) {
    const event = (parseJson(line) ?? {}) as Event;
    if (event.item?.type === 'agent_message' && typeof event.item.text === 'string') {
      text = event.item.text;
    }
    const said = event.type === 'turn.failed' ? event.error?.message : event.message;
    if ((event.type === 'turn.failed' || event.type === 'error') && typeof said === 'string') {
      error = said;
    }
  }
  return { ...(text === undefined ? {} : { text }), ...(error === undefined ? {} : { error }) };
}

const notSignedIn = (): BlankTranslationError =>
  new BlankTranslationError('model-unavailable', 'Codex is not signed in. Run "codex login" once.');

function failure(error: string | undefined, command: string, { stderr, code }: Ended): Error {
  // An error of the server comes as JSON inside the message.
  const inner = parseJson(error ?? '') as { error?: { message?: unknown } } | undefined;
  const message = inner?.error?.message;
  const said =
    (typeof message === 'string' ? message : error) ??
    (stderr.trim() || `"${command}" ended with code ${code}`);
  if (/\b401\b|not logged in/i.test(said)) return notSignedIn();
  const old = error === undefined && /unexpected argument/i.test(said);
  if (old) {
    return new BlankTranslationError(
      'model-unavailable',
      `Codex is too old for codex(). Run "codex update". It said: ${said}`,
    );
  }
  // These are the same for every batch.
  if (/model.*(not supported|not found|does not exist)/i.test(said)) {
    return new BlankTranslationError(
      'model-unavailable',
      `Codex: ${said} To see the models of your plan, run codex and type /model. codex() uses the small one.`,
    );
  }
  return /usage limit|\b40[34]\b/i.test(said)
    ? new BlankTranslationError('model-unavailable', `Codex: ${said}`)
    : new Error(`Codex: ${said}`);
}
