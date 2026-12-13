import { describe, it, expect } from 'vitest';
import { EspnClient } from '../../src/server/espnClient';

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const fast = { minGapMs: 0, sleep: async () => {} };

describe('EspnClient', () => {
  it('dedupes concurrent requests for the same URL', async () => {
    let calls = 0;
    const c = new EspnClient({ ...fast, fetchImpl: (async () => { calls++; await new Promise((r) => setTimeout(r, 10)); return ok({ a: 1 }); }) as typeof fetch });
    const [a, b] = await Promise.all([c.getJson('https://x.test/a'), c.getJson('https://x.test/a')]);
    expect(a).toEqual({ a: 1 }); expect(b).toEqual({ a: 1 }); expect(calls).toBe(1);
  });
  it('serves from cache within TTL', async () => {
    let calls = 0;
    const c = new EspnClient({ ...fast, fetchImpl: (async () => { calls++; return ok({ n: calls }); }) as typeof fetch });
    await c.getJson('https://x.test/b', { ttlMs: 60000 });
    const second = await c.getJson('https://x.test/b', { ttlMs: 60000 });
    expect(second).toEqual({ n: 1 }); expect(calls).toBe(1);
  });
  it('retries 5xx with backoff then succeeds', async () => {
    let calls = 0; const sleeps: number[] = [];
    const c = new EspnClient({ minGapMs: 0, sleep: async (ms) => { sleeps.push(ms); }, fetchImpl: (async () => { calls++; return calls < 3 ? new Response('x', { status: 503 }) : ok({ fine: true }); }) as typeof fetch });
    expect(await c.getJson('https://x.test/c', { key: 'league' })).toEqual({ fine: true });
    expect(calls).toBe(3); expect(sleeps.length).toBe(2); expect(sleeps[1]).toBeGreaterThan(sleeps[0] - 400);
    expect(c.endpoints.league.ok).toBe(true);
  });
  it('does not hammer on 4xx (e.g. private league / 401)', async () => {
    let calls = 0;
    const c = new EspnClient({ ...fast, fetchImpl: (async () => { calls++; return new Response('no', { status: 401 }); }) as typeof fetch });
    await expect(c.getJson('https://x.test/d', { key: 'league' })).rejects.toThrow(/401/);
    expect(calls).toBe(1); expect(c.endpoints.league).toMatchObject({ ok: false, status: 401 });
  });
  it('retries 429 and surfaces a network outage as an error (never fake data)', async () => {
    let calls = 0;
    const c = new EspnClient({ ...fast, fetchImpl: (async () => { calls++; throw new TypeError('fetch failed'); }) as typeof fetch });
    await expect(c.getJson('https://x.test/e', { retries: 2, key: 'sb' })).rejects.toThrow('fetch failed');
    expect(calls).toBe(3); expect(c.endpoints.sb.ok).toBe(false);
    let n = 0;
    const c2 = new EspnClient({ ...fast, fetchImpl: (async () => { n++; return n === 1 ? new Response('slow down', { status: 429 }) : ok({ ok: 1 }); }) as typeof fetch });
    expect(await c2.getJson('https://x.test/f')).toEqual({ ok: 1 }); expect(n).toBe(2);
  });
  it('spaces requests (throttle)', async () => {
    let t = 0; const waits: number[] = [];
    const c = new EspnClient({ minGapMs: 350, now: () => t, sleep: async (ms) => { waits.push(ms); t += ms; }, fetchImpl: (async () => ok({})) as typeof fetch });
    await c.getJson('https://x.test/1'); await c.getJson('https://x.test/2'); await c.getJson('https://x.test/3');
    expect(waits).toEqual([350, 350]);
  });
});
