import { test, expect } from '@playwright/test';

const STORAGE_KEY = 'ai-suite-consent';

for (const route of ['/summarizer', '/chatbot']) {
  test.describe(`consent gate — ${route}`, () => {
    test('asks first, and calls no API before or after the visitor agrees', async ({
      page,
      context,
    }) => {
      const apiRequests: string[] = [];
      page.on('request', (req) => {
        if (new URL(req.url()).pathname.startsWith('/api/')) apiRequests.push(req.url());
      });

      await page.goto(route, { waitUntil: 'networkidle' });
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('link', { name: /privacy policy/i })).toHaveAttribute(
        'href',
        '/datenschutz#english'
      );
      expect(apiRequests).toHaveLength(0);

      // Not dismissible without choosing.
      await page.keyboard.press('Escape');
      await expect(dialog).toBeVisible();

      await dialog.getByRole('button', { name: /agree/i }).click();
      await expect(dialog).toBeHidden();
      // Agreeing opens the tool; nothing is sent until the visitor uses it,
      // and no session cookie is set.
      expect(apiRequests).toHaveLength(0);
      expect((await context.cookies()).filter((c) => c.name.startsWith('sb-'))).toEqual([]);

      // Remembered on reload.
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test('declining returns home and stores nothing', async ({ page }) => {
      await page.goto(route);
      await page.getByRole('button', { name: /decline/i }).click();
      await expect(page).toHaveURL('/');
      expect(await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)).toBeNull();
    });
  });
}

test('the home page sets no session cookie', async ({ page, context }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  const names = (await context.cookies()).map((c) => c.name);
  expect(names.filter((n) => n.startsWith('sb-'))).toEqual([]);
});
