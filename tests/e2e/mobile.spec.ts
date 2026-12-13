import { test, expect } from '@playwright/test';

test('mobile all-games, drawer, and matchup swipe', async ({ page }) => {
  await page.goto('/?feed=sim');
  await expect(page.locator('.m-tabs')).toBeVisible();
  await page.getByLabel('Open matchups menu').click();
  await expect(page.locator('.drawer.open')).toBeVisible();
  await page.goto('/matchup/CH-R1-2?feed=sim');
  await expect(page.getByText('End Zone Dancers').first()).toBeVisible();
  const url1 = page.url();
  await page.locator('button[aria-label*="Next"]').first().click();
  await expect(page).not.toHaveURL(url1);
});
