import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { overlayStyles } from '../src/editor/ui/styles.generated.ts';

// The editor ships its CSS as a string. `pnpm build` writes it from styles.css; this catches a stale copy.
test('the generated editor styles match styles.css', async () => {
  const css = await readFile(join(import.meta.dirname, '../src/editor/ui/styles.css'), 'utf8');
  expect(overlayStyles()).toBe(css);
});
