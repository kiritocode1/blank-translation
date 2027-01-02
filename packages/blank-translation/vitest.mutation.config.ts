import { defineConfig, type ViteUserConfig } from 'vitest/config';

// `pnpm mutation` breaks the pure code in thousands of small ways, and each one should fail a test. Only tests that
// need no process, file or build, because every one of them runs hundreds of times.
const config: ViteUserConfig = defineConfig({
  test: {
    include: [
      ...['check', 'check-rules', 'damage', 'entries', 'hostile', 'local', 'locales', 'meaning'],
      ...['message', 'model', 'next-step', 'react', 'sentences', 'split', 'terms', 'translate'],
    ].map((name) => `test/${name}.test.ts`),
  },
});
export default config;
