import { test, expect } from '@playwright/test';

test('live feed never shows simulation labels; sim feed always does', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('DEMOLAND', { exact: false }).first()).toBeVisible();
  await expect(page.locator('.sim-banner')).toHaveCount(0);
  await page.goto('/?feed=sim');
  await expect(page.locator('.sim-banner').first()).toContainText('NOT actual league scores');
});

test('no horizontal overflow on key pages', async ({ page }) => {
  for (const p of ['/', '/?feed=sim', '/league?feed=sim', '/brackets?feed=sim', '/standings', '/awards?feed=sim', '/teams/6', '/history']) {
    await page.goto(p);
    await page.waitForTimeout(600);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, p).toBeLessThanOrEqual(1);
  }
});

test('admin is protected', async ({ page, request }) => {
  expect((await request.get('/api/admin/overview')).status()).toBe(401);
  await page.goto('/admin');
  await expect(page.locator('input[type="password"]')).toBeVisible();
  await page.locator('input[type="password"]').fill('wrong-token');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/invalid/i)).toBeVisible();
});

test('state survives a browser refresh', async ({ page }) => {
  await page.goto('/standings');
  await expect(page.getByText('Gridiron Gang').first()).toBeVisible();
  await page.reload();
  await expect(page.getByText('Gridiron Gang').first()).toBeVisible();
});
