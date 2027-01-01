import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { BlankTranslationError } from './errors.ts';
import {
  ANSWER_SCHEMA,
  batchPrompt,
  isAnswer,
  parseAnswer,
  parseJson,
  systemPrompt,
} from './prompt.ts';
import type { Model } from './translate.ts';

/**
 * A short name, which means the newest model of that size, or the full name of any Claude model. Haiku is the
 * default: it is the fastest and the cheapest, and every answer is checked.
 */
export type ClaudeModel = 'haiku' | 'sonnet' | 'opus' | (string & {});

/** How much Claude thinks before it answers. More is slower and costs more. */
export type ClaudeEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

const NEWEST = new Map([
  ['haiku', 'claude-haiku-5-5'],
  ['sonnet', 'claude-sonnet-5-6'],
  ['opus', 'claude-opus-5-6'],
]);

export type ClaudeApiOptions = {
  /** Default: what the model uses by itself. Older models, such as Claude Haiku 4.5, do not accept it. */
  readonly effort?: ClaudeEffort;
};

/** Room for the longest batch and the model's thinking. Only what is used costs money. */
const MAX_TOKENS = 32_000;

/**
 * Uses the Claude API with your key: `claudeApi()`, or `claudeApi('sonnet')`. Needs `@anthropic-ai/sdk`, and
 * ANTHROPIC_API_KEY in `.env.local`.
 */
export function claudeApi(model: ClaudeModel = 'haiku', { effort }: ClaudeApiOptions = {}): Model {
  let client: ReturnType<typeof connect> | undefined;
  return async (request) => {
    client ??= connect();
    const { messages } = await client;
    const { prompt, read } = batchPrompt(request);
    const reply = await messages
      .stream(
        {
          model: NEWEST.get(model) ?? model,
          max_tokens: MAX_TOKENS,
          // The same for every batch, so after the first one Claude reads it from its cache.
          system: [
            {
              type: 'text',
              text: systemPrompt(request.instructions),
              cache_control: { type: 'ephemeral' },
            },
          ],
          messages: [{ role: 'user', content: prompt }],
          output_config: {
            format: { type: 'json_schema', schema: ANSWER_SCHEMA },
            ...(effort ? { effort } : {}),
          },
        },
        request.signal ? { signal: request.signal } : {},
      )
      .finalMessage()
      .catch((error: unknown) => {
        // The SDK found no key and no sign-in, so it sent nothing.
        if (error instanceof Error && error.name === 'CredentialsError') {
          throw new BlankTranslationError(
            'model-unavailable',
            'claudeApi() found no key. Put ANTHROPIC_API_KEY in .env.local, or use claudeCode(), which needs no key.',
          );
        }
        throw error;
      });
    // Asking again would end the same way. The next model of the list can still try.
    if (reply.stop_reason === 'refusal') throw new Error('Claude declined to translate this batch');
    if (reply.stop_reason === 'max_tokens') throw new Error('the answer of Claude was cut off');
    const text = reply.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
    const answer = parseAnswer(text);
    return answer ? read(answer) : {};
  };
}

async function connect() {
  const sdk = await import('@anthropic-ai/sdk').catch(() => {
    throw new BlankTranslationError(
      'missing-dependency',
      'claudeApi() needs @anthropic-ai/sdk. Install it: npm install -D @anthropic-ai/sdk',
    );
  });
  // The command tries a failed call again by itself. Retries here would multiply with those.
  return new sdk.default({ maxRetries: 0 });
}

export type ClaudeCodeOptions = {
  /** Default: `low`, which was enough for app text in tests and is about twice as fast as Claude's own default. */
  readonly effort?: ClaudeEffort;
  /** The program to run. Default: `claude`. */
  readonly command?: string;
};

// A Claude Code session sets these for the programs it starts. With them, `claude` would act as a part of
// that session, for example when an agent runs `blank-translation translate`.
const SESSION = [
  'CLAUDECODE',
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_HOST_SESSION_ID',
  'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_SESSION_ATTENDED',
  'CLAUDE_CODE_MESSAGING_SOCKET',
  'CLAUDE_CODE_MESSAGING_TOKEN',
  'CLAUDE_CODE_EXECPATH',
  'CLAUDE_EFFORT',
  'CLAUDE_PID',
  'CLAUDE_AGENT_SDK_VERSION',
];

/**
 * Uses the Claude Code that is installed and signed in on this computer: `claudeCode()`, or
 * `claudeCode('sonnet')`. It needs no API key and no package, and counts toward your own Claude plan.
 *
 * Runs `claude -p` once per batch. Claude gets no tools and sees none of your CLAUDE.md files, hooks or MCP
 * servers, so your rules for writing code do not change a translation. Hooks and settings that an organization
 * manages stay on, because no flag can turn them off.
 */
export function claudeCode(
  model: ClaudeModel = 'haiku',
  { effort = 'low', command = 'claude' }: ClaudeCodeOptions = {},
): Model {
  return async (request) => {
    const { prompt, read } = batchPrompt(request);
    const args = [
      '-p',
      ...['--output-format', 'json', '--json-schema', JSON.stringify(ANSWER_SCHEMA)],
      ...['--model', model, '--effort', effort],
      ...['--system-prompt', systemPrompt(request.instructions)],
      // Keeps the sign-in, and leaves out what a person set up for writing code.
      ...['--safe-mode', '--tools', '', '--strict-mcp-config', '--disable-slash-commands'],
      ...['--no-session-persistence', '--permission-mode', 'dontAsk'],
    ];
    const { stdout, stderr, code } = await run(command, args, prompt, request.signal);
    const result = resultOf(stdout);
    if (code !== 0 || !result || result.is_error === true) {
      throw failure(result, stderr.trim() || `"${command}" ended with code ${code}`);
    }
    return isAnswer(result.structured_output) ? read(result.structured_output) : {};
  };
}

type Result = {
  readonly is_error?: unknown;
  readonly api_error_status?: unknown;
  readonly result?: unknown;
  readonly structured_output?: unknown;
};

/** With `verbose` in the user's settings, the output is a list of events that ends with the result. */
function resultOf(stdout: string): Result | undefined {
  const output = parseJson(stdout);
  const last: unknown = Array.isArray(output) ? output.at(-1) : output;
  return typeof last === 'object' && last !== null ? last : undefined;
}

// A sign-in, model or plan limit problem is the same for every batch. Claude Code already tried a busy server
// again by itself, so a 429 that is left is a limit too.
const STOPS_EVERY_BATCH = new Set<unknown>([400, 401, 403, 404, 429]);

function failure(result: Result | undefined, otherwise: string): Error {
  const said = typeof result?.result === 'string' && result.result ? result.result : otherwise;
  const signedOut = /not logged in|run \/login/i.test(said);
  const old = !result && /unknown option/i.test(said);
  const message = signedOut
    ? 'Claude Code is not signed in. Run "claude auth login" once, or use claudeApi() with an API key.'
    : old
      ? `Claude Code is too old for claudeCode(). Run "claude update". It said: ${said}`
      : `Claude Code: ${said}`;
  return signedOut || old || STOPS_EVERY_BATCH.has(result?.api_error_status)
    ? new BlankTranslationError('model-unavailable', message)
    : new Error(message);
}

const notInstalled = (command: string): BlankTranslationError =>
  new BlankTranslationError(
    'missing-dependency',
    `claudeCode() could not find "${command}". Install Claude Code: https://code.claude.com/docs/en/setup` +
      // Node cannot start the claude.cmd that npm installs there.
      (process.platform === 'win32' ? '. On Windows, use its own installer, not npm.' : ''),
  );

function run(command: string, args: string[], input: string, signal: AbortSignal | undefined) {
  const env = { ...process.env };
  for (const name of SESSION) delete env[name];
  return new Promise<{ stdout: string; stderr: string; code: number | null }>((resolve, reject) => {
    const child = spawn(command, args, {
      // Away from the app, whose own Claude Code settings are for writing code.
      cwd: tmpdir(),
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      ...(signal ? { signal } : {}),
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (text: string) => {
      stdout += text;
    });
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      stderr += text;
    });
    child.on('error', (error: NodeJS.ErrnoException) =>
      reject(error.code === 'ENOENT' ? notInstalled(command) : error),
    );
    child.on('close', (code) => resolve({ stdout, stderr, code }));
    // A program that ends early closes its input. Its exit code says why.
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
