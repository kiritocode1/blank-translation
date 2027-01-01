import { readFile } from 'node:fs/promises';
import { countUp, expect, replaceFile, test, whileEdited } from './shared.ts';

test('starts in the source language and changes without a reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('Good morning, Ada');
  await page.getByRole('button', { name: 'Polski' }).click();
  await expect(page.locator('h1')).toHaveText('Dzień dobry, Ada');
  await countUp(page, [
    'Masz 1 nieprzeczytaną wiadomość.',
    'Masz 2 nieprzeczytane wiadomości.',
    'Masz 3 nieprzeczytane wiadomości.',
    'Masz 4 nieprzeczytane wiadomości.',
    'Masz 5 nieprzeczytanych wiadomości.',
  ]);
  await page.getByRole('button', { name: 'العربية' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('sends no source text of the locale files to the browser', async ({ page }, { project }) => {
  test.skip(project.name !== 'vite', 'production only');
  await page.goto('/');
  const file = page.waitForResponse((response) => /\/pl-.*\.js$/.test(response.url()));
  await page.getByRole('button', { name: 'Polski' }).click();
  const code = await (await file).text();
  expect(code).toContain('Szukaj');
  expect(code).not.toContain('Search messages');
});

test('shows edited source text at once', async ({ page }, { project }) => {
  test.skip(project.name !== 'vite-dev', 'development only');
  await page.goto('/');
  await whileEdited(
    page.getByRole('button', { name: 'Switch role' }),
    '../examples/vite/src/inbox.tsx',
    'Switch role',
    'Change role',
    async () => {
      await expect(page.getByRole('button', { name: 'Change role' })).toBeVisible();
    },
  );
  await expect(page.getByRole('button', { name: 'Switch role' })).toBeVisible();
});

test('a save in the editor keeps the page and shows the new words', async ({ page, problems }, {
  project,
}) => {
  test.skip(project.name !== 'vite-dev', 'development only');
  const file = '../examples/vite/locales/pl.json';
  const original = await readFile(file, 'utf8');
  await page.goto('/');
  await page.getByRole('button', { name: 'Polski' }).click();
  const other = await page.context().newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Polski' }).click();
  await expect(other.getByRole('button', { name: 'Odbierz' }).first()).toBeVisible();
  const loads: string[] = [];
  other.on('load', () => loads.push('load of the other tab'));
  page.on('load', () => loads.push('load'));
  try {
    const editor = page.locator('[data-blank-translation-editor]');
    await editor.getByRole('button', { name: 'Translations' }).click();
    await editor.getByRole('button', { name: 'Odbierz' }).click();
    await editor.getByRole('textbox', { name: 'Translation' }).fill('Pobierz');
    const saved = page.waitForResponse((response) => response.url().includes('/api/save'));
    await editor.getByRole('textbox', { name: 'Translation' }).press('ControlOrMeta+Enter');
    expect((await saved).ok()).toBe(true);
    expect(await readFile(file, 'utf8')).toContain('"Pobierz"');
    // The text closes, and its draft with it. Vite sees the changed file within this time.
    await expect(editor.getByRole('heading', { name: 'Texts' })).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(page.getByRole('button', { name: 'Pobierz' }).first()).toBeVisible();
    await expect(page.locator('h1')).toHaveText('Dzień dobry, Ada');
    await expect(other.getByRole('button', { name: 'Pobierz' }).first()).toBeVisible();
    await expect(other.locator('h1')).toHaveText('Dzień dobry, Ada');
    expect(loads).toEqual([]);
    expect(problems).toEqual([]);
  } finally {
    await other.close();
    await replaceFile(file, original);
  }
  // That was an edit by hand, which reloads the page into its first language.
  // Vite runs the example's entry again just before, so the first language can show before the reload.
  await expect.poll(() => loads).toEqual(['load']);
  await expect(page.locator('h1')).toHaveText('Good morning, Ada');
  await page.getByRole('button', { name: 'Polski' }).click();
  await expect(page.getByRole('button', { name: 'Odbierz' }).first()).toBeVisible();
  // React warns about the second root that this makes.
  problems.length = 0;
});
