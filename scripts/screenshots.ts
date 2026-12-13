/**
 * Visual QA: captures every key screen at the required resolutions.
 * Usage: npm run screenshots -- [baseUrl] [outDir]
 * Requires a running server (npm run demo) and Chrome / Playwright Chromium.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:8787';
const out = process.argv[3] ?? 'docs/screenshots';
const only = process.env.ONLY?.split(',');
fs.mkdirSync(out, { recursive: true });

const shots: { name: string; path: string; w: number; h: number; full?: boolean; wait?: number }[] = [
  { name: 'desktop-1920-dashboard-sim', path: '/?feed=sim', w: 1920, h: 1080 },
  { name: 'desktop-2560-dashboard-sim', path: '/?feed=sim', w: 2560, h: 1440 },
  { name: 'desktop-1440-dashboard-sim', path: '/?feed=sim', w: 1440, h: 900, full: true },
  { name: 'desktop-1920-dashboard-live', path: '/?feed=live', w: 1920, h: 1080 },
  { name: 'mobile-390-allgames-sim', path: '/?feed=sim', w: 390, h: 844, full: true },
  { name: 'mobile-430-matchup-sim', path: '/matchup/CH-R1-2?feed=sim', w: 430, h: 932, full: true },
  { name: 'mobile-390-matchup-sim', path: '/matchup/CH-R1-2?feed=sim', w: 390, h: 844 },
  { name: 'desktop-1920-tv-sim', path: '/tv?feed=sim', w: 1920, h: 1080 },
  { name: 'desktop-1920-brackets-sim', path: '/brackets?feed=sim', w: 1920, h: 1080, full: true },
  { name: 'desktop-1920-throne-sim', path: '/throne?feed=sim', w: 1920, h: 1080, full: true },
  { name: 'desktop-1920-team-live', path: '/teams/6?feed=live', w: 1920, h: 1080, full: true },
  { name: 'desktop-1920-standings-live', path: '/standings?feed=live', w: 1920, h: 1080 },
  { name: 'desktop-1920-awards-sim', path: '/awards?feed=sim', w: 1920, h: 1080, full: true },
  { name: 'desktop-1920-ceremony-champion-sim', path: '/ceremony/champion?feed=sim', w: 1920, h: 1080, wait: 2500 },
  { name: 'desktop-1920-ceremony-toilet-sim', path: '/ceremony/toilet?feed=sim', w: 1920, h: 1080, wait: 2500 },
  { name: 'mobile-390-drawer-sim', path: '/matchup/TB-R1-1?feed=sim', w: 390, h: 844 },
];

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' }).catch(() => chromium.launch());
for (const s of shots) {
  if (only && !only.some((o) => s.name.includes(o))) continue;
  const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 1, isMobile: s.w < 600, hasTouch: s.w < 600 });
  const page = await ctx.newPage();
  await page.goto(base + s.path, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(s.wait ?? 1500);
  if (s.name.includes('drawer')) { await page.click('button[aria-label="Open matchups menu"]'); await page.waitForTimeout(500); }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.screenshot({ path: `${out}/${s.name}.png`, fullPage: !!s.full });
  console.log(`${s.name}.png  ${s.w}x${s.h}${overflow > 0 ? `  ⚠ horizontal overflow ${overflow}px` : ''}`);
  await ctx.close();
}
await browser.close();
