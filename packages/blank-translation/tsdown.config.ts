import { defineConfig, type UserConfig } from 'tsdown';

const config: UserConfig = defineConfig({
  entry: {
    index: 'src/index.ts',
    'ai-sdk': 'src/ai-sdk.ts',
    claude: 'src/claude.ts',
    codex: 'src/codex.ts',
    opencode: 'src/opencode.ts',
    local: 'src/local.ts',
    editor: 'src/editor/index.ts',
    react: 'src/react/client.ts',
    'react-server': 'src/react/react-server.ts',
    'react-provider': 'src/react/provider.ts',
    'react-marker': 'src/react/marker.ts',
    server: 'src/react/server.ts',
    request: 'src/react/request-missing.ts',
    vite: 'src/vite.ts',
    next: 'src/next.ts',
    'next-loader': 'src/next-loader.ts',
    cli: 'src/cli/main.ts',
  },
  platform: 'neutral',
  target: 'es2023',
  dts: true,
  // Next to dist/local.js, which reads it from there.
  copy: ['src/firefox.wasm'],
  // Bundlers must see these as separate modules: one is a client boundary, the app replaces the other.
  // Effect is compiled into the command's file. No entry that an app imports may contain it: see
  // test/boundary.test.ts. Users install 0.4 MB instead of 62 MB, and no Effect type is public.
  deps: { neverBundle: [/^blank-translation\//, /^node:/], alwaysBundle: [/^effect/] },
  publint: { level: 'error' },
  attw: { profile: 'esm-only', level: 'error' },
});
export default config;
