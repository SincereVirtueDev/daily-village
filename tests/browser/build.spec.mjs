import { test, expect } from '@playwright/test';

test('the built client loads and starts the puzzle on mobile', async ({ page }) => {
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('http://127.0.0.1:4175/');
  await expect(page.locator('#mode')).toContainText('Practice');
  await expect(page.locator('#board button')).toHaveCount(25);
  expect(failures).toEqual([]);
});
