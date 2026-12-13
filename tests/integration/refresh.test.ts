import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { FeedManager, loadDemoFixture } from '../../src/server/feeds';
import { JsonStore } from '../../src/server/store';

const root = path.resolve(__dirname, '../..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rzr-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('public refresh button', () => {
  it('polls once, then locks for everyone for 30 seconds', async () => {
    const m = new FeedManager(new JsonStore(dir), loadDemoFixture(root), { liveIntervalMs: 20000, enableLive: true });
    let polls = 0;
    (m as unknown as { pollLive: () => Promise<number> }).pollLive = async () => { polls++; return 600000; };
    const a = await m.manualRefresh();
    const b = await m.manualRefresh();
    expect(a.ok).toBe(true); expect(polls).toBe(1);
    expect(b.ok).toBe(false);
    expect(Date.parse(b.availableAt) - Date.now()).toBeGreaterThan(25000);
    expect(m.get('live')?.sync.refreshAvailableAt).toBe(a.availableAt);
    m.stop();
  });
  it('is refused when live polling is off', async () => {
    const m = new FeedManager(new JsonStore(dir), loadDemoFixture(root), { liveIntervalMs: 20000, enableLive: false });
    expect((await m.manualRefresh()).ok).toBe(false);
    m.stop();
  });
});
