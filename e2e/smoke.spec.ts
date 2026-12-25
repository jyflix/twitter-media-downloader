import { expect } from '@playwright/test';

import { test } from './support/save';

test('the web preview starts', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByText('X Downloader').first()).toBeVisible();
  expect(errors).toEqual([]);
});
