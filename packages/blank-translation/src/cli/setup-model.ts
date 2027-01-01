import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Effect, Option } from 'effect';

/** The models that `init` can write into a setup file. */
export const SETUP_MODELS = [
  'claude-code',
  'codex',
  'opencode',
  'claude-api',
  'gateway',
  'local',
] as const;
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
  opencode: {
    import: "import { opencode } from 'blank-translation/opencode';",
    comment:
      "The OpenCode on this computer, with its own model. For another one: opencode('provider/model').",
    call: 'opencode()',
    packages: [],
    step: 'Install OpenCode (https://opencode.ai/docs) and connect a provider with: opencode auth login',
  },
  local: {
    import: "import { localModel } from 'blank-translation/local';",
    comment:
      'A small model on this computer. It leaves text with a link or another element inside to a model after it: [localModel(), claudeCode()].',
    call: 'localModel()',
    packages: [],
    step: "There is no small model for one of your languages. Use localModel({ engine: 'nllb' }), which needs @huggingface/transformers, or another model in translation.ts.",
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
  // Only these run through it. The default engine of localModel() needs no package.
  ...(/engine:\s*['"](?:nllb|opus-mt)['"]|\blabseMeaning\b/.test(setup)
    ? ['@huggingface/transformers']
    : []),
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
 * nothing to a model. With none of them and no key, a model on this computer translates, if it knows every
 * language.
 */
export const chooseModel = Effect.fn('chooseModel')(function* (
  root: string,
  languages: { readonly from: string; readonly to: readonly string[] },
  named?: SetupModel,
) {
  const wanted = (model: SetupModel) => named === undefined || named === model;
  const keys = yield* keysOf(root);
  const codexKey = keys.includes('CODEX_API_KEY');
  const [claude, codex, opencode, local] = yield* Effect.all(
    [
      wanted('claude-code') ? succeeds('claude', ['auth', 'status']) : Effect.succeed(false),
      // With its key, Codex needs no sign-in, and its status does not count the key.
      wanted('codex')
        ? succeeds('codex', codexKey ? ['--version'] : ['login', 'status'])
        : Effect.succeed(false),
      // It cannot say whether a provider is connected, so it is only taken when a person names it.
      named === 'opencode' ? succeeds('opencode', ['--version']) : Effect.succeed(false),
      wanted('local') ? knowsAll(languages) : Effect.succeed(false),
    ],
    { concurrency: 'unbounded' },
  );
  const ready: Record<SetupModel, boolean> = {
    'claude-code': claude,
    codex,
    opencode,
    local,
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
  if (ready.gateway) {
    return choice('gateway', 'Found AI_GATEWAY_API_KEY, so translation.ts uses the AI Gateway.');
  }
  if (ready.local) {
    return choice(
      'local',
      'Found no signed-in Claude Code or Codex and no API key, so translation.ts translates on this computer. It needs no account.',
    );
  }
  return { model: 'gateway', ready: false } satisfies ModelChoice;
});

const choice = (model: SetupModel, reason: string): ModelChoice => ({ model, ready: true, reason });

const knowsAll = ({ from, to }: { readonly from: string; readonly to: readonly string[] }) =>
  // Loaded only here, because every command would read its long list of models.
  Effect.promise(async () => {
    const { firefoxPair } = await import('../firefox.ts');
    try {
      // `--locale` can name the source language too. It needs no model.
      return to.every((locale) => locale === from || firefoxPair(from, locale) !== undefined);
    } catch {
      // Not a locale. `init` says which one right after this.
      return false;
    }
  });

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
