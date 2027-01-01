import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { initCommand } from '../src/cli/init.ts';
import type { SetupModel } from '../src/cli/setup-model.ts';

let root = '';
let log: string[] = [];
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bt-init-model-'));
  log = [];
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ dependencies: { vite: '8.4.6', 'blank-translation': '0.5.0' } }),
  );
  await mkdir(join(root, 'bin'));
  // Only the stand-in below, never the Claude Code or the keys of this computer.
  vi.stubEnv('PATH', join(root, 'bin'));
  vi.stubEnv('CODEX_API_KEY', undefined);
  vi.stubEnv('ANTHROPIC_API_KEY', undefined);
  vi.stubEnv('AI_GATEWAY_API_KEY', undefined);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

const program = (name: string, command: string) => async (exitCode: number) => {
  const path = join(root, 'bin', name);
  await writeFile(path, `#!/bin/sh\n[ "$1 $2" = "${command}" ] && exit ${exitCode}\nexit 9\n`);
  await chmod(path, 0o755);
};
const claude = program('claude', 'auth status');
const codex = program('codex', 'login status');
const init = async (model?: SetupModel, locales = ['pl']) => {
  await initCommand({
    root,
    log: (line) => log.push(line),
    sourceLocale: 'en',
    locales,
    ...(model ? { model } : {}),
  });
  return { setup: await readFile(join(root, 'translation.ts'), 'utf8'), said: log.join('\n') };
};

describe.skipIf(process.platform === 'win32')('the model that init chooses', () => {
  test('Claude Code when it is signed in, with nothing to install and no key to find', async () => {
    await claude(0);
    await writeFile(join(root, '.env.local'), 'ANTHROPIC_API_KEY=sk-test\n');
    const { setup, said } = await init();
    expect(setup).toContain("import { claudeCode } from 'blank-translation/claude';");
    expect(setup).toContain('model: claudeCode(),');
    expect(said).toContain('Found Claude Code, signed in');
    expect(said).not.toContain('_API_KEY');
    expect(said).not.toContain('Install');
  });

  test('Codex when only Codex is signed in, also with a key', async () => {
    await claude(1);
    await codex(0);
    await writeFile(join(root, '.env.local'), 'ANTHROPIC_API_KEY=sk-test\n');
    const { setup, said } = await init();
    expect(setup).toContain("import { codex } from 'blank-translation/codex';");
    expect(setup).toContain('model: codex(),');
    expect(said).toContain('Found Codex, signed in');
    expect(said).not.toContain('_API_KEY');
    expect(said).not.toContain('Install');
  });

  test('Codex with its own key needs no sign-in, but it must be installed', async () => {
    await writeFile(join(root, '.env.local'), 'CODEX_API_KEY=sk-test\n');
    expect((await init()).setup).toContain('localModel()');
    await rm(join(root, 'translation.ts'));
    log = [];
    await program('codex', '--version ')(0);
    const { setup, said } = await init();
    expect(setup).toContain('model: codex(),');
    expect(said).toContain('Found Codex and CODEX_API_KEY');
    expect(said).not.toContain('sk-test');
  });

  test('Claude Code when both are signed in, and it says how to take Codex', async () => {
    await claude(0);
    await codex(0);
    const { setup, said } = await init();
    expect(setup).toContain('model: claudeCode(),');
    expect(said).toContain('--model codex');
  });

  test('a named Codex that is signed out says how to sign in', async () => {
    await claude(0);
    await codex(1);
    const { setup, said } = await init('codex');
    expect(setup).toContain('model: codex(),');
    expect(said).toContain('codex login');
  });

  test('the Claude API when both are signed out and there is a key', async () => {
    await claude(1);
    await codex(1);
    await writeFile(join(root, '.env.local'), 'OTHER=1\nANTHROPIC_API_KEY="sk-test"\n');
    const { setup, said } = await init();
    expect(setup).toContain('model: claudeApi(),');
    expect(said).toContain('Found ANTHROPIC_API_KEY');
    expect(said).toContain('npm install @anthropic-ai/sdk');
    expect(said).not.toContain('sk-test');
    expect(said).not.toContain('Put ANTHROPIC_API_KEY');
  });

  test('this computer without an account or a key, with nothing left to install', async () => {
    await writeFile(join(root, '.env.local'), 'ANTHROPIC_API_KEY=\n# ANTHROPIC_API_KEY=old\n');
    const { setup, said } = await init();
    expect(setup).toContain("import { localModel } from 'blank-translation/local';");
    expect(setup).toContain('model: localModel(),');
    expect(said).toContain('translates on this computer');
    expect(said).not.toContain('Install');
    expect(said).not.toContain('_API_KEY');
  });

  test('this computer, also when the source language is named as a target', async () => {
    expect((await init(undefined, ['en', 'pl'])).setup).toContain('model: localModel(),');
  });

  test('the AI Gateway with its key, or when no small model knows a language', async () => {
    await writeFile(join(root, '.env.local'), 'AI_GATEWAY_API_KEY=test\n');
    const withKey = await init();
    expect(withKey.setup).toContain("model: aiSdk('anthropic/claude-haiku-5-5'),");
    expect(withKey.said).toContain('Found AI_GATEWAY_API_KEY');
    expect(withKey.said).not.toContain('Put AI_GATEWAY_API_KEY');

    await rm(join(root, 'translation.ts'));
    await rm(join(root, '.env.local'));
    log = [];
    const welsh = await init(undefined, ['pl', 'cy']);
    expect(welsh.setup).toContain('aiSdk(');
    expect(welsh.said).toContain('npm install ai');
    expect(welsh.said).toContain('Put AI_GATEWAY_API_KEY in .env.local');
  });

  test('a named OpenCode, and what it needs when it is not installed', async () => {
    const without = await init('opencode');
    expect(without.setup).toContain("import { opencode } from 'blank-translation/opencode';");
    expect(without.setup).toContain('model: opencode(),');
    expect(without.said).toContain('Install OpenCode');

    await rm(join(root, 'translation.ts'));
    log = [];
    await program('opencode', '--version ')(0);
    expect((await init('opencode')).said).not.toContain('Install');
  });

  test('a named model wins, and says what it still needs', async () => {
    await claude(1);
    const { setup, said } = await init('claude-code');
    expect(setup).toContain('model: claudeCode(),');
    expect(said).toContain('claude auth login');
  });

  test('a setup file that exists keeps its model', async () => {
    await claude(0);
    await writeFile(join(root, 'translation.ts'), 'export const bt = {};');
    const { setup, said } = await init();
    expect(setup).toBe('export const bt = {};');
    expect(said).not.toContain('Claude');
    expect(said).not.toContain('_API_KEY');
  });

  test.each([
    ["import { aiSdk } from 'blank-translation/ai-sdk';", 'npm install ai'],
    ["import { claudeApi } from 'blank-translation/claude';", 'npm install @anthropic-ai/sdk'],
    [
      "import { localModel } from 'blank-translation/local';\nlocalModel({ engine: 'nllb' });",
      'npm install @huggingface/transformers',
    ],
    ["import { localModel } from 'blank-translation/local';\nlocalModel();", undefined],
    ["import { claudeCode } from 'blank-translation/claude';", undefined],
  ])('names the package that an existing setup file needs: %s', async (code, command) => {
    await writeFile(join(root, 'translation.ts'), code);
    const { said } = await init();
    if (command) expect(said).toContain(command);
    else expect(said).not.toContain('npm install');
  });
});
