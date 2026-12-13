import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../src/server/app';
import { FeedManager, loadDemoFixture } from '../../src/server/feeds';
import { JsonStore } from '../../src/server/store';

const root = path.resolve(__dirname, '../..');
let base = ''; let server: ReturnType<typeof createApp>; let manager: FeedManager; let dir = '';
const TOKEN = 'test-token-123456';
const H = { 'content-type': 'application/json', 'x-requested-with': 'redzone' };

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rz-'));
  manager = new FeedManager(new JsonStore(dir), loadDemoFixture(root), { liveIntervalMs: 60000, enableLive: false });
  server = createApp({ manager, adminToken: TOKEN, distDir: path.join(root, 'dist') });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { manager.stop(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

describe('HTTP API', () => {
  it('serves live state seeded from the real ESPN fixture, flagged stale, with ETag/304', async () => {
    const r = await fetch(`${base}/api/state`);
    expect(r.status).toBe(200);
    const s = await r.json();
    expect(s.mode).toBe('live'); expect(s.teams).toHaveLength(8); expect(s.sync.stale).toBe(true);
    const etag = r.headers.get('etag')!; expect(etag).toBeTruthy();
    expect((await fetch(`${base}/api/state`, { headers: { 'if-none-match': etag } })).status).toBe(304);
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
  });
  it('public refresh requires the same-origin header and respects the server switch', async () => {
    expect((await fetch(`${base}/api/refresh`, { method: 'POST' })).status).toBe(403);
    const r = await fetch(`${base}/api/refresh`, { method: 'POST', headers: { 'x-requested-with': 'redzone' } });
    expect(r.status).toBe(429); // live polling disabled in tests
  });
  it('sim feed is absent until started (no synthetic data leaks into live)', async () => {
    expect((await fetch(`${base}/api/state?feed=sim`)).status).toBe(404);
  });
  it('rejects admin calls without a session', async () => {
    expect((await fetch(`${base}/api/admin/overview`)).status).toBe(401);
    expect((await fetch(`${base}/api/admin/override`, { method: 'POST', headers: H, body: '{}' })).status).toBe(401);
  });
  it('rejects bad tokens, cross-site posts and rate-limits brute force', async () => {
    expect((await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: TOKEN }) })).status).toBe(403);
    expect((await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { ...H, origin: 'https://evil.example' }, body: JSON.stringify({ token: TOKEN }) })).status).toBe(403);
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await fetch(`${base}/api/admin/login`, { method: 'POST', headers: H, body: JSON.stringify({ token: 'wrong' }) })).status);
    expect(codes.slice(0, 5).every((c) => c === 401)).toBe(true); expect(codes[5]).toBe(429);
  });
  it('accepts the right token, requires reasons, and audits overrides', async () => {
    // fresh app so the rate limiter from the previous test does not apply
    const m2 = new FeedManager(new JsonStore(dir), loadDemoFixture(root), { liveIntervalMs: 60000, enableLive: false });
    const s2 = createApp({ manager: m2, adminToken: TOKEN, distDir: path.join(root, 'dist') });
    await new Promise<void>((r) => s2.listen(0, '127.0.0.1', r));
    const b2 = `http://127.0.0.1:${(s2.address() as AddressInfo).port}`;
    try {
      const login = await fetch(`${b2}/api/admin/login`, { method: 'POST', headers: H, body: JSON.stringify({ token: TOKEN }) });
      expect(login.status).toBe(200);
      const setCookie = login.headers.get('set-cookie')!;
      expect(setCookie).toMatch(/HttpOnly/); expect(setCookie).toMatch(/SameSite=Strict/);
      const cookie = setCookie.split(';')[0];
      const noReason = await fetch(`${b2}/api/admin/override`, { method: 'POST', headers: { ...H, cookie }, body: JSON.stringify({ feed: 'live', op: 'scoreAdjust', teamId: 6, scoringPeriodId: 14, delta: 1.5 }) });
      expect(noReason.status).toBe(400);
      const okr = await fetch(`${b2}/api/admin/override`, { method: 'POST', headers: { ...H, cookie }, body: JSON.stringify({ feed: 'live', op: 'scoreAdjust', teamId: 6, scoringPeriodId: 14, delta: 1.5, reason: 'ESPN stat correction' }) });
      expect(okr.status).toBe(200);
      const audit = fs.readFileSync(path.join(dir, 'audit.jsonl'), 'utf8');
      expect(audit).toMatch(/ESPN stat correction/);
    } finally { m2.stop(); s2.close(); }
  });
  it('persists state across a restart (refresh persistence)', async () => {
    const m3 = new FeedManager(new JsonStore(dir), loadDemoFixture(root), { liveIntervalMs: 60000, enableLive: false });
    expect(m3.get('live')?.teams).toHaveLength(8);
    m3.stop();
  });
});
