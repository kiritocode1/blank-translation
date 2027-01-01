import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Effect, Option } from 'effect';

/** The models that `init` can write into a setup file. */
export const SETUP_MODELS = ['claude-code', 'codex', 'claude-api', 'gateway'] as const;
export type SetupModel = (typeof SETUP_MODELS)[number];

/** What a setup file with this model says, and what it needs besides this package. */
export type ModelSetup = {
  readonly import: string;
  readonly comment: string;
  readonly call: string;
  readonly packages: readonly string[];
  /** What is left to do, unless `init` found that it is done. */
  readonly step: string;
};

export const MODEL_SETUPS: Readonly<Record<SetupModel, ModelSetup>> = {
  'claude-code': {
    import: "import { claudeCode } from 'blank-translation/claude';",
    comment:
      "The Claude Code on this computer, with Claude Haiku. For a better model: claudeCode('sonnet').",
    call: 'claudeCode()',
    packages: [],
    step: 'Install Claude Code and sign in with: claude auth login',
  },
  codex: {
    import: "import { codex } from 'blank-translation/codex';",
    comment:
      "The Codex on this computer, with GPT-6 Luna. For another model of your plan: codex('sol').",
    call: 'codex()',
    packages: [],
    step: 'Install Codex and sign in with: codex login',
  },
  'claude-api': {
    import: "import { claudeApi } from 'blank-translation/claude';",
    comment:
      "Claude Haiku, with the ANTHROPIC_API_KEY in .env.local. For a better model: claudeApi('sonnet').",
    call: 'claudeApi()',
    packages: ['@anthropic-ai/sdk'],
    step: 'Put ANTHROPIC_API_KEY in .env.local.',
  },
  gateway: {
    import: "import { aiSdk } from 'blank-translation/ai-sdk';",
    comment: 'Any AI SDK model. Through the AI Gateway, it needs AI_GATEWAY_API_KEY in .env.local.',
    call: "aiSdk('anthropic/claude-haiku-5-5')",
    packages: ['ai'],
    step: 'Put AI_GATEWAY_API_KEY in .env.local, or choose another model in translation.ts.',
  },
};

/** The packages that the models in an existing setup file need. */
export const packagesOf = (setup: string): string[] => [
  ...(setup.includes('blank-translation/ai-sdk') ? MODEL_SETUPS.gateway.packages : []),
  ...(/\bclaudeApi\b/.test(setup) ? MODEL_SETUPS['claude-api'].packages : []),
  ...(/\blocalModel\b/.test(setup) ? ['@huggingface/transformers'] : []),
];

/** The model for a new setup file, whether it can work right away, and the sentence that says why. */
export type ModelChoice = {
  readonly model: SetupModel;
  readonly ready: boolean;
  readonly reason?: string;
};

/**
 * Takes the model that `--model` names, or else what this computer already has, so that a first translation
 * needs as little setup as possible. It asks Claude Code and Codex only whether they are signed in, which sends
 * nothing to a model.
 */
export const chooseModel = Effect.fn('chooseModel')(function* (root: string, named?: SetupModel) {
  const wanted = (model: SetupModel) => named === undefined || named === model;
  const keys = yield* keysOf(root);
  const codexKey = keys.includes('CODEX_API_KEY');
  const [claude, codex] = yield* Effect.all(
    [
      wanted('claude-code') ? succeeds('claude', ['auth', 'status']) : Effect.succeed(false),
      // With its key, Codex needs no sign-in, and its status does not count the key.
      wanted('codex')
        ? succeeds('codex', codexKey ? ['--version'] : ['login', 'status'])
        : Effect.succeed(false),
    ],
    { concurrency: 'unbounded' },
  );
  const ready: Record<SetupModel, boolean> = {
    'claude-code': claude,
    codex,
    'claude-api': keys.includes('ANTHROPIC_API_KEY'),
    gateway: keys.includes('AI_GATEWAY_API_KEY'),
  };
  if (named) return { model: named, ready: ready[named] } satisfies ModelChoice;
  if (ready['claude-code']) {
    return choice(
      'claude-code',
      `Found Claude Code, signed in. translation.ts uses it, so you need no API key.${ready.codex ? ' Codex works too: --model codex' : ''}`,
    );
  }
  if (ready.codex) {
    return choice(
      'codex',
      codexKey
        ? 'Found Codex and CODEX_API_KEY, so translation.ts uses Codex.'
        : 'Found Codex, signed in. translation.ts uses it, so you need no API key.',
    );
  }
  if (ready['claude-api']) {
    return choice('claude-api', 'Found ANTHROPIC_API_KEY, so translation.ts uses the Claude API.');
  }
  return { model: 'gateway', ready: ready.gateway } satisfies ModelChoice;
});

const choice = (model: SetupModel, reason: string): ModelChoice => ({ model, ready: true, reason });

/** Both programs end their status command with 0 when a person is signed in. Not installed counts as not. */
const succeeds = (command: string, args: readonly string[]) =>
  Effect.callback<boolean>((resume) => {
    const child = execFile(command, args, { windowsHide: true }, (error) =>
      resume(Effect.succeed(error === null)),
    );
    return Effect.sync(() => void child.kill());
  }).pipe(Effect.timeoutOption('5 seconds'), Effect.map(Option.getOrElse(() => false)));

/** The names of the keys with a value, in the environment or in the files that `translate` loads. */
const keysOf = (root: string) =>
  Effect.promise(async () => {
    const files = await Promise.all(
      ['.env.local', '.env'].map((name) => readFile(join(root, name), 'utf8').catch(() => '')),
    );
    return ['CODEX_API_KEY', 'ANTHROPIC_API_KEY', 'AI_GATEWAY_API_KEY'].filter(
      (name) =>
        process.env[name] ||
        files.some((text) =>
          new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=\\s*[^\\s#]`, 'm').test(text),
        ),
    );
  });
