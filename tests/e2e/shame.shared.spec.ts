import { test, expect, type Page } from '@playwright/test';

/** Record every AudioContext the page makes, so sound on/off can be checked. */
async function watchAudio(page: Page) {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    const made: AudioContext[] = [];
    (window as unknown as { __ac: AudioContext[] }).__ac = made;
    window.AudioContext = class extends Orig { constructor(o?: AudioContextOptions) { super(o); made.push(this); } } as typeof AudioContext;
  });
}
const audio = (page: Page) => page.evaluate(() => (window as unknown as { __ac: AudioContext[] }).__ac.map((c) => c.state));

/** Rewrite the league state the page receives. */
async function patchState(page: Page, fn: (s: any) => any) { // eslint-disable-line @typescript-eslint/no-explicit-any
  await page.route('**/api/state**', async (route) => {
    const res = await route.fetch();
    if (res.status() !== 200) return route.fulfill({ response: res });
    const body = fn(await res.json());
    await route.fulfill({ response: res, json: body, headers: { ...res.headers(), etag: `"patched-${Date.now()}"` } });
  });
}

test('homepage is the Wall of Shame with the loser as real text', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/espncdn|Failed to load resource/.test(m.text())) errors.push(m.text()); if (m.type() === 'warning') errors.push(m.text()); });
  await page.goto('/?feed=sim');
  await expect(page.locator('.shame-screen canvas')).toBeVisible();
  await expect(page.locator('#shame-title')).toContainText(/week \d+ loser/i);
  await expect(page.locator('.shame-losers li').first()).toContainText(/pts/);
  await expect(page.locator('.shame-screen canvas')).toHaveAttribute('data-scene', /defeat|can/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('ENTER LEAGUE SITE goes to the moved homepage', async ({ page }) => {
  await page.goto('/?feed=sim');
  await page.getByRole('link', { name: 'ENTER LEAGUE SITE' }).click();
  await expect(page).toHaveURL(/\/league/);
});

test('REPLAY SHAME restarts from scene 1 mid-animation', async ({ page }) => {
  await page.goto('/?feed=sim');
  const canvas = page.locator('.shame-screen canvas');
  await expect(canvas).toHaveAttribute('data-scene', 'puncture', { timeout: 10_000 });
  await page.getByRole('button', { name: 'REPLAY SHAME' }).click();
  await expect(canvas).toHaveAttribute('data-scene', 'defeat');
  await expect(canvas).toHaveAttribute('data-scene', 'can', { timeout: 6_000 });
});

test('sound is off by default; the audio context starts on the first click and mutes immediately', async ({ page }) => {
  await watchAudio(page);
  await page.goto('/?feed=sim');
  const btn = page.getByRole('button', { name: /8-BIT SOUND FX/ });
  await expect(btn).toHaveText('8-BIT SOUND FX: OFF');
  expect(await audio(page)).toEqual([]);
  await btn.click();
  await expect(btn).toHaveText('8-BIT SOUND FX: ON');
  await expect.poll(() => audio(page)).toEqual(['running']);
  await btn.press('Enter'); // keyboard works too
  await expect(btn).toHaveText('8-BIT SOUND FX: OFF');
  await expect.poll(() => audio(page)).toEqual(['suspended']);
  await page.getByRole('link', { name: 'ENTER LEAGUE SITE' }).click();
  await expect.poll(() => audio(page)).toEqual(['closed']); // cleaned up when leaving
});

test('pauses while the tab is hidden', async ({ page }) => {
  await page.goto('/?feed=sim');
  const canvas = page.locator('.shame-screen canvas');
  await expect(canvas).toHaveAttribute('data-scene', 'defeat');
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  const a = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  await page.waitForTimeout(1200);
  expect(await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL())).toBe(a);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300);
  expect(await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL())).not.toBe(a);
});

test('reduced motion shows the final scene as a still image', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?feed=sim');
  await expect(page.locator('.shame-screen canvas')).toHaveAttribute('data-scene', 'shame');
  await expect(page.getByRole('button', { name: 'REPLAY SHAME' })).toHaveCount(0);
  await expect(page.getByText(/shown as a still image/)).toBeVisible();
});

test('no data: NO LOSER YET with the Enter button, never a blank page', async ({ page }) => {
  await page.route('**/api/state**', (r) => r.fulfill({ status: 503, json: { error: 'No ESPN data yet' } }));
  await page.goto('/');
  await expect(page.getByText('NO LOSER YET')).toBeVisible();
  await expect(page.getByRole('link', { name: 'ENTER LEAGUE SITE' })).toBeVisible();
});

test('loading shows INSERT COIN...', async ({ page }) => {
  await page.route('**/api/state**', async () => { /* never answers */ });
  await page.goto('/');
  await expect(page.getByText('INSERT COIN...')).toBeVisible();
});

test('very long team names and ties stay inside the page', async ({ page }) => {
  const long = 'The Extremely Long Team Name That Absolutely Refuses To End Under Any Circumstances FC';
  await patchState(page, (s) => {
    for (const t of s.teams) t.name = `${long} ${t.id}`;
    // Finish week 14 and make two of its teams tie for last.
    for (const g of Object.values(s.nfl) as any[]) if (g.week === 14) g.state = 'post'; // eslint-disable-line @typescript-eslint/no-explicit-any
    const sides = s.bracket.matchups.filter((m: any) => m.scoringPeriods.includes(14)).flatMap((m: any) => m.sides).filter(Boolean); // eslint-disable-line @typescript-eslint/no-explicit-any
    const low = Math.min(...sides.map((x: any) => x.byPeriod['14'])) - 1; // eslint-disable-line @typescript-eslint/no-explicit-any
    sides[0].byPeriod['14'] = low; sides[1].byPeriod['14'] = low;
    return s;
  });
  await page.goto('/?feed=sim');
  await expect(page.locator('#shame-title')).toContainText('week 14');
  await expect(page.locator('.shame-losers li')).toHaveCount(2);
  await expect(page.locator('.shame-card-title')).toContainText('TIED');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
