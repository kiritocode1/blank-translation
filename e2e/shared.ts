import { readFile, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { test as base, expect, type Locator, type Page } from '@playwright/test';

export { expect };

/** Fails a test on any error in the browser. Hydration mismatches are reported there. */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(message.text());
      });
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Waits until React owns `element`. In development the server HTML shows before React hydrates it,
 * and on a slow machine long after the load event. A test that changes the page or a source file
 * before then gets a hydration mismatch that a person would never see. React keeps its fiber on each
 * element under a key that starts with `__reactFiber$`.
 */
export async function hydrated(element: Locator): Promise<void> {
  await expect
    .poll(
      () =>
        element.evaluate((node) =>
          Object.keys(node).some((key) => key.startsWith('__reactFiber$')),
        ),
      { message: 'React has not hydrated the element' },
    )
    .toBe(true);
}

/** Counts up in a language where the link stands first or the word changes, and checks that React keeps the link. */
export async function countUp(page: Page, texts: readonly string[]): Promise<void> {
  const text = page.locator('#client');
  const link = text.locator('a');
  await expect(text).toHaveText(texts[0] ?? '');
  // The mark must go on the element React hydrated, or React reports it as a mismatch.
  await hydrated(link);
  await link.evaluate((element) => element.setAttribute('data-same', 'yes'));
  for (const expected of texts.slice(1)) {
    await page.locator('section button').first().click();
    await expect(text).toHaveText(expected);
  }
  await expect(link).toHaveAttribute('data-same', 'yes');
  await link.click();
  await expect(page).toHaveURL(/#unread$/);
}

/**
 * Replaces a file in one step. A dev server that reads a file while it is written in place can find it empty
 * and answer with an error.
 */
export async function replaceFile(path: string, content: string): Promise<void> {
  const ready = join(dirname(path), `.${basename(path)}.tmp`);
  await writeFile(ready, content);
  await rename(ready, path);
}

/**
 * Changes a source file while the test runs, and always puts it back. It waits until React owns
 * `watched`, the element the test expects to change: a client component can hydrate after the rest
 * of the page.
 */
export async function whileEdited(
  watched: Locator,
  path: string,
  from: string,
  to: string,
  run: () => Promise<void>,
) {
  await hydrated(watched);
  const original = await readFile(path, 'utf8');
  if (!original.includes(from)) throw new Error(`${path} does not contain "${from}"`);
  await replaceFile(path, original.replace(from, to));
  try {
    await run();
  } finally {
    await replaceFile(path, original);
  }
}
