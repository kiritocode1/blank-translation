import { countUp, expect, test, whileEdited } from './shared.ts';

test('translates server and client components before any script runs', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false, ...(baseURL ? { baseURL } : {}) });
  await page.goto('/pl');
  await expect(page).toHaveTitle('Skrzynka zespołu');
  await expect(page.locator('h1')).toHaveText('Dzień dobry, Ada');
  await expect(page.locator('#server a').first()).toHaveAttribute('href', '#guide');
  await expect(page.locator('#client')).toHaveText('Masz 1 nieprzeczytaną wiadomość.');
  await expect(page.getByRole('searchbox')).toHaveAttribute('placeholder', 'Szukaj wiadomości');
  await page.close();
});

test('works after hydration and after changing the language', async ({ page }) => {
  await page.goto('/en');
  await countUp(page, ['You have 1 unread message.', 'You have 2 unread messages.']);
  await page.getByRole('link', { name: '日本語' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.locator('h1')).toHaveText('おはよう、Ada');
  await countUp(page, ['未読メッセージ1件があります。', '未読メッセージ2件があります。']);
  await page.goto('/ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('sends each page only its own translations', async ({ page, request }) => {
  const inbox = await (await request.get('/pl')).text();
  const settings = await (await request.get('/pl/settings')).text();
  expect(inbox).toContain('Odbierz');
  expect(inbox).not.toContain('Włącz powiadomienia');
  expect(settings).toContain('Włącz powiadomienia');
  // It shows after a click, so it is in the script and must not be in the page.
  expect(settings).not.toContain('Wyłącz powiadomienia');
  expect(settings).not.toContain('Odbierz');

  await page.goto('/pl');
  await page.getByRole('link', { name: 'Ustawienia' }).click();
  await expect(page.locator('h1')).toHaveText('Ustawienia');
  await page.getByRole('button').first().click();
  await expect(page.getByRole('button', { name: 'Wyłącz powiadomienia e-mail' })).toBeVisible();
});

test('shows an edited translation at once', async ({ page }, { project }) => {
  test.skip(project.name !== 'next-dev', 'development only');
  await page.goto('/pl');
  await expect(page.locator('h1')).toHaveText('Dzień dobry, Ada');
  await whileEdited(
    page.getByRole('button', { name: 'Odbierz' }),
    '../examples/next/locales/pl.json',
    '"Odbierz"',
    '"Pobierz"',
    async () => {
      await expect(page.getByRole('button', { name: 'Pobierz' })).toBeVisible({ timeout: 15_000 });
    },
  );
  await expect(page.getByRole('button', { name: 'Odbierz' })).toBeVisible({ timeout: 15_000 });
});

test('shows edited source text at once', async ({ page }, { project }) => {
  test.skip(project.name !== 'next-dev', 'development only');
  await page.goto('/pl');
  await expect(page.locator('h1')).toHaveText('Dzień dobry, Ada');
  await whileEdited(
    page.locator('h1'),
    '../examples/next/app/[locale]/page.tsx',
    'Good morning',
    'Good evening',
    async () => {
      // There is no Polish for the new text yet, so the source text shows.
      await expect(page.locator('h1')).toHaveText('Good evening, Ada', { timeout: 15_000 });
    },
  );
  await expect(page.locator('h1')).toHaveText('Dzień dobry, Ada', { timeout: 15_000 });
});

test('the editor lists the texts of the page and opens a picked one', async ({ page }, {
  project,
}) => {
  test.skip(project.name !== 'next-dev', 'development only');
  await page.goto('/ja');
  await expect(page.locator('h1')).toHaveText('おはよう、Ada');
  const editor = page.locator('[data-blank-translation-editor]');
  await editor.getByRole('button', { name: 'Translations' }).click();
  const panel = editor.getByRole('region', { name: 'Translation editor' });
  await expect(panel.getByRole('heading', { name: 'Texts' })).toBeVisible();
  await expect(panel.getByRole('button', { name: '設定' })).toBeVisible();

  // The pick layer covers the page, so the click goes to the point of the link, not to the link.
  await editor.getByRole('button', { name: 'Pick a text' }).click();
  const box = await page.getByRole('link', { name: '設定' }).boundingBox();
  if (!box) throw new Error('The settings link has no box');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(panel.getByRole('heading', { name: '設定' })).toBeVisible();
  await expect(panel.getByRole('textbox', { name: 'Translation' })).toHaveValue('設定');
  await panel.getByRole('tab', { name: 'Source' }).click();
  await expect(panel.getByText('Settings', { exact: true })).toBeVisible();
});

test('a production build has no editor', async ({ page }, { project }) => {
  test.skip(project.name !== 'next', 'production only');
  await page.goto('/ja');
  await expect(page.locator('h1')).toHaveText('おはよう、Ada');
  await expect(page.locator('[data-blank-translation-editor]')).toHaveCount(0);
});

test('the page shows the draft of an open text, also one a server component rendered', async ({
  page,
}, { project }) => {
  test.skip(project.name !== 'next-dev', 'development only');
  await page.goto('/ja');
  const text = page.locator('#server');
  await expect(text).toHaveText('初めてですか？ 先にガイドを読んで、チームを招待してみてね。');
  const editor = page.locator('[data-blank-translation-editor]');
  await editor.getByRole('button', { name: 'Translations' }).click();
  await editor.getByRole('button', { name: 'Pick a text' }).click();
  const box = await text.boundingBox();
  if (!box) throw new Error('The text has no box');
  await page.mouse.click(box.x + 20, box.y + box.height / 2);

  const field = editor.getByRole('textbox', { name: 'Translation' });
  await field.fill('ようこそ！<x0>ガイド</x0>を読んでね。');
  await expect(text).toHaveText('ようこそ！ガイドを読んでね。');
  await expect(text.getByRole('link', { name: 'ガイド' })).toHaveAttribute('href', '#guide');

  await editor.getByRole('button', { name: 'Close' }).click();
  await expect(text).toHaveText('初めてですか？ 先にガイドを読んで、チームを招待してみてね。');
});
