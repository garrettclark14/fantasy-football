/**
 * Centralized, polite ESPN HTTP client: response cache, in-flight request
 * de-duplication, a global rate limit, timeouts, and retries with exponential
 * backoff + jitter. Only this module talks to ESPN; browsers never do.
 */
import type { SyncEndpointStatus } from '../core/types';

interface CacheEntry { at: number; ttl: number; data: unknown }
export interface FetchOpts { ttlMs?: number; key?: string; retries?: number; timeoutMs?: number }

export class EspnClient {
  private cache = new Map<string, CacheEntry>();
  private inflight = new Map<string, Promise<unknown>>();
  private nextSlot = 0;
  readonly endpoints: Record<string, SyncEndpointStatus> = {};
  requestCount = 0;

  constructor(private opts: { cookie?: string; minGapMs?: number; fetchImpl?: typeof fetch; now?: () => number; sleep?: (ms: number) => Promise<void> } = {}) {}

  private get fetchImpl() { return this.opts.fetchImpl ?? fetch; }
  private now() { return this.opts.now ? this.opts.now() : Date.now(); }
  private sleep(ms: number) { return this.opts.sleep ? this.opts.sleep(ms) : new Promise<void>((r) => setTimeout(r, ms)); }

  /** Global spacing between requests (default 350 ms) so we never burst ESPN. */
  private async throttle() {
    const gap = this.opts.minGapMs ?? 350;
    const now = this.now();
    const wait = Math.max(0, this.nextSlot - now);
    this.nextSlot = Math.max(now, this.nextSlot) + gap;
    if (wait > 0) await this.sleep(wait);
  }

  async getJson<T = unknown>(url: string, o: FetchOpts = {}): Promise<T> {
    const key = o.key ?? url;
    const hit = this.cache.get(url);
    if (hit && this.now() - hit.at < hit.ttl) return hit.data as T;
    const pending = this.inflight.get(url);
    if (pending) return pending as Promise<T>;
    const p = this.fetchWithRetry(url, key, o).finally(() => this.inflight.delete(url));
    this.inflight.set(url, p);
    return p as Promise<T>;
  }

  private async fetchWithRetry(url: string, key: string, o: FetchOpts): Promise<unknown> {
    const retries = o.retries ?? 3;
    let lastErr: unknown = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (attempt > 0) await this.sleep(Math.min(30000, 1000 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 400));
      await this.throttle();
      const t0 = this.now();
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), o.timeoutMs ?? 20000);
      try {
        this.requestCount++;
        const headers: Record<string, string> = { accept: 'application/json', 'user-agent': 'redzone/1.0 (private league scoreboard)' };
        // Private leagues: send the league member's ESPN cookies, but only to ESPN's fantasy API.
        if (this.opts.cookie && new URL(url).hostname.endsWith('fantasy.espn.com')) headers.cookie = this.opts.cookie;
        const res = await this.fetchImpl(url, { signal: ac.signal, headers });
        if (!res.ok) {
          this.endpoints[key] = { ok: false, at: new Date().toISOString(), ms: this.now() - t0, status: res.status, error: `HTTP ${res.status}` };
          // 4xx other than 429 won't fix themselves; don't hammer.
          if (res.status >= 400 && res.status < 500 && res.status !== 429) throw Object.assign(new Error(`HTTP ${res.status} from ${new URL(url).host}`), { fatal: true });
          throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
        }
        const data = await res.json();
        this.endpoints[key] = { ok: true, at: new Date().toISOString(), ms: this.now() - t0, status: res.status, error: null };
        if (o.ttlMs) this.cache.set(url, { at: this.now(), ttl: o.ttlMs, data });
        return data;
      } catch (e) {
        lastErr = e;
        const msg = e instanceof Error ? (e.name === 'AbortError' ? 'timeout' : e.message) : String(e);
        this.endpoints[key] = { ok: false, at: new Date().toISOString(), ms: this.now() - t0, status: this.endpoints[key]?.status ?? null, error: msg };
        if ((e as { fatal?: boolean }).fatal) break;
      } finally { clearTimeout(timer); }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  clearCache() { this.cache.clear(); }
}
