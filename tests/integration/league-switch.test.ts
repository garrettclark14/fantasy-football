import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { FeedManager, loadDemoFixture } from '../../src/server/feeds';
import { JsonStore } from '../../src/server/store';
import { DEFAULT_CONFIG } from '../../src/core/config';

const root = path.resolve(__dirname, '../..');
const dirs: string[] = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rzl-')); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const opts = { liveIntervalMs: 60000, enableLive: false };

describe('setting up a different league', () => {
  it('with no league configured, shows the setup message and keeps the demo for the simulator', () => {
    const m = new FeedManager(new JsonStore(tmp()), null, { ...opts, baseConfig: DEFAULT_CONFIG, demoFixture: loadDemoFixture(root) });
    expect(m.get('live')).toBeNull();
    expect(m.liveSync.lastError).toMatch(/npm run setup/);
    m.startSim('kickoff');
    expect(m.get('sim')?.teams).toHaveLength(8);
    m.stop();
  });
  it('ignores saved state, settings and overrides from another league', () => {
    const dir = tmp();
    const demo = loadDemoFixture(root);
    const a = new FeedManager(new JsonStore(dir), demo, opts);
    expect(a.get('live')?.teams).toHaveLength(8);
    a.config.reconcileHours = 5; a.saveConfig();
    a.overrides.live.finalizedRounds = [1]; a.saveOverrides();
    a.rebuild('live');
    const other = { ...DEFAULT_CONFIG, leagueId: 424242, season: 2026, leagueName: 'Other League' };
    const b = new FeedManager(new JsonStore(dir), null, { ...opts, baseConfig: other });
    expect(b.get('live')).toBeNull();
    expect(b.config.reconcileHours).toBe(DEFAULT_CONFIG.reconcileHours);
    expect(b.overrides.live.finalizedRounds).toEqual([]);
    const c = new FeedManager(new JsonStore(dir), demo, opts);
    expect(c.config.reconcileHours).toBe(5);
    expect(c.overrides.live.finalizedRounds).toEqual([1]);
  });
});
