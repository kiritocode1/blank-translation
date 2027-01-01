import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlankTranslationError } from './errors.ts';
import type { MessageTranslator } from './model.ts';
import { batchPrompt, parseAnswer, parseJson, systemPrompt } from './prompt.ts';
import { type Ended, runProgram } from './run-program.ts';

export type OpenCodeOptions = {
  /** The program to run. Default: `opencode`. */
  readonly command?: string;
};

const AGENT = 'blank-translation';

/**
 * Uses the OpenCode that is installed on this computer, with the providers you connected to it: `opencode()`
 * takes the model that OpenCode uses by itself, and `opencode('anthropic/claude-haiku-5-5')` names one.
 * `opencode models` lists them.
 *
 * Runs `opencode run` once per batch, as an agent of its own. It gets no tools, and your AGENTS.md, commands
 * and skills are left out, so your rules for writing code do not change a translation.
 */
export function opencode(
  model?: `${string}/${string}`,
  { command = 'opencode' }: OpenCodeOptions = {},
): MessageTranslator {
  return async (request) => {
    const { prompt, read } = batchPrompt(request);
    const config = configFile();
    // OpenCode reads AGENTS.md from its configuration folder and from the folder it works in. This one is empty.
    const folder = await mkdtemp(join(tmpdir(), 'blank-translation-opencode-'));
    try {
      const ended = await runProgram({
        command,
        args: [
          // Without a title, OpenCode asks a model for one. Without "standalone", it can use a server that
          // started before, with other settings.
          ...['run', '--standalone', '--format', 'json', '--archived', '--title', AGENT],
          ...['--agent', AGENT, ...(model ? ['--model', model] : [])],
        ],
        input: prompt,
        cwd: folder,
        env: {
          OPENCODE_CONFIG_DIR: folder,
          // Your own file still counts, because it can define the provider.
          ...(config ? { OPENCODE_CONFIG: config } : {}),
          OPENCODE_CONFIG_CONTENT: JSON.stringify({
            agent: {
              [AGENT]: {
                mode: 'primary',
                prompt: systemPrompt(request.instructions),
                permission: { '*': 'deny' },
              },
            },
          }),
        },
        missing: `opencode() could not find "${command}". Install OpenCode: https://opencode.ai/docs`,
        signal: request.signal,
      });
      const { text, error } = resultOf(ended);
      if (ended.code !== 0 || error) throw failure(error, command, ended);
      const answer = parseAnswer(withoutFence(text));
      return answer ? read(answer) : {};
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  };
}

/** The configuration file of this person, found the way OpenCode finds it. */
function configFile(): string | undefined {
  const { OPENCODE_CONFIG, OPENCODE_CONFIG_DIR, XDG_CONFIG_HOME } = process.env;
  if (OPENCODE_CONFIG) return OPENCODE_CONFIG;
  const folder =
    OPENCODE_CONFIG_DIR ?? join(XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'opencode');
  return ['opencode.jsonc', 'opencode.json', 'config.json']
    .map((name) => join(folder, name))
    .find((path) => existsSync(path));
}

/** OpenCode cannot ask for a JSON schema, and some models put their JSON between ``` lines. */
const withoutFence = (text: string): string =>
  /^\s*```(?:json)?\s*\n([\s\S]*?)\n\s*```\s*$/.exec(text)?.[1] ?? text;

type Problem = { readonly type?: unknown; readonly message?: unknown };
type Event = {
  readonly type?: unknown;
  readonly part?: { readonly text?: unknown };
  readonly error?: Problem;
};

/** The text and the last error of `opencode run --format json`, which prints one event per line. */
function resultOf({ stdout }: Ended): { text: string; error?: Problem } {
  let text = '';
  let error: Problem | undefined;
  for (const line of stdout.split('\n')) {
    const event = (parseJson(line) ?? {}) as Event;
    if (event.type === 'text' && typeof event.part?.text === 'string') text += event.part.text;
    if (event.type === 'error') error = event.error ?? {};
  }
  return { text, ...(error ? { error } : {}) };
}

function failure(error: Problem | undefined, command: string, { stderr, code }: Ended): Error {
  const said =
    typeof error?.message === 'string'
      ? error.message
      : stderr.trim() || `"${command}" ended with code ${code}`;
  const fatal = (message: string) => new BlankTranslationError('model-unavailable', message);
  if (!error && /unrecognized flag|unknown (flag|option|argument)/i.test(said)) {
    return fatal(`OpenCode is too old for opencode(). Run "opencode upgrade". It said: ${said}`);
  }
  const type = String(error?.type);
  if (type === 'provider.no-route' || /model (unavailable|not found)/i.test(said)) {
    return fatal(`OpenCode: ${said}. To see the models you can use, run: opencode models`);
  }
  // A missing sign-in or a used-up plan is the same for every batch.
  return /auth|limit|credit|billing/i.test(type) || /\b40[123]\b|unauthorized|api key/i.test(said)
    ? fatal(`OpenCode: ${said}`)
    : new Error(`OpenCode: ${said}`);
}
