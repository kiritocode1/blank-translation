import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { build } from 'vite';
import { describe, expect, test } from 'vitest';

// What users import and download, read from dist. `pnpm check` builds first. Alone: `pnpm build`, then the test.
const dist = join(import.meta.dirname, '../dist');
/** In bytes, minified and compressed with brotli. */
const LIMIT = 2450;
const built = existsSync(join(dist, 'index.d.ts'));

/** `message-60ea006d.d.ts` is `message.d.ts`: the hash changes with the content. */
const withoutHash = (text: string) => text.replace(/-[0-9a-f]{8}(?=\.(d\.ts|js))/g, '');

describe.skipIf(!built)('the public types', () => {
  // A change here is a change for users, so it needs a changeset. Update with `pnpm build && pnpm vitest run -u`.
  const files = built ? readdirSync(dist).filter((name) => name.endsWith('.d.ts')) : [];

  test('each name is there once', () => {
    expect(new Set(files.map(withoutHash)).size).toBe(files.length);
  });

  test.each(files.map((file) => [withoutHash(file), file]))('%s', async (name, file) => {
    const code = withoutHash(readFileSync(join(dist, file), 'utf8'))
      .replace(/\/\*[\s\S]*?\*\/\n?/g, '')
      .replace(/^\s*\/\/.*\n/gm, '')
      .replace(/^[ \t]*\n/gm, '');
    await expect(code).toMatchFileSnapshot(`public-api/${name}`);
  });
});

test.skipIf(!built)(
  'blank-translation/react stays small in the browser, without React',
  async () => {
    const result = await build({
      configFile: false,
      logLevel: 'silent',
      // As the plugins set it in a build, which leaves out the code for the in-app editor.
      define: { 'process.env.BLANK_TRANSLATION_EDITOR': '""' },
      build: {
        write: false,
        minify: true,
        lib: { entry: join(dist, 'react.js'), formats: ['es'] },
        rollupOptions: { external: /^react/ },
      },
    });
    const [output] = [result].flat();
    const script = output && 'output' in output ? output.output[0].code : '';
    // Raise the limit only for something that users get in return, and change the number in README.md with it.
    expect(brotliCompressSync(script).length).toBeLessThanOrEqual(LIMIT);
  },
);
