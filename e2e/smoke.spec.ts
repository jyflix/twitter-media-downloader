import { expect, test } from '@playwright/test';

test('the web preview starts', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByText('Downloader').first()).toBeVisible();
  expect(errors).toEqual([]);
});
