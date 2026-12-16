import { test, expect } from '@playwright/test';

test('desktop dashboard shows brackets, standings, 4 matchups and the Matchup Cast', async ({ page }) => {
  await page.goto('/league?feed=sim');
  await expect(page.locator('.mcard')).toHaveCount(4);
  await expect(page.getByText('CHAMPIONSHIP BRACKET').first()).toBeVisible();
  await expect(page.getByText('TOILET BOWL BRACKET').first()).toBeVisible();
  await expect(page.getByText('LEAGUE STANDINGS')).toBeVisible();
  await expect(page.getByText('MATCHUP CAST')).toBeVisible();
  for (const tab of ['Scoring', 'Plays', 'Game Flow', 'Statistics', 'Rosters']) {
    const t = page.getByRole('tab', { name: tab, exact: true }).first();
    await t.click();
    await expect(t).toHaveAttribute('aria-selected', 'true');
  }
});

test('clicking a matchup card routes the Matchup Cast to it', async ({ page }) => {
  await page.goto('/league?feed=sim');
  await page.locator('.mcard').nth(3).click();
  await expect(page).toHaveURL(/\/matchup\//);
});

test('top navigation reaches every section', async ({ page }) => {
  await page.goto('/');
  for (const [label, url] of [['LEAGUE', /\/league/], ['BRACKETS', /brackets/], ['STANDINGS', /standings/], ['AWARDS', /awards/], ['HISTORY', /history/], ['TEAMS', /teams/]] as const) {
    await page.getByRole('link', { name: label }).first().click();
    await expect(page).toHaveURL(url);
  }
});

test('TV mode renders the broadcast without page scroll', async ({ page }) => {
  await page.goto('/tv?feed=sim');
  await expect(page.locator('.tv-grid .mcard')).toHaveCount(4);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(sw).toBeLessThanOrEqual(1);
});
