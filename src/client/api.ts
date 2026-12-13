import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { LeagueState, SyncStatus } from '../core/types';

export type Feed = 'live' | 'sim';
export interface FeedState {
  feed: Feed;
  state: LeagueState | null;
  /** Previous state (for animations / diffing). */
  prev: LeagueState | null;
  error: string | null;
  sync: SyncStatus | null;
  connection: 'connecting' | 'streaming' | 'polling' | 'offline';
  lastFetchAt: number | null;
  simRunning: boolean;
  setFeed: (f: Feed) => void;
  refresh: () => void;
}

export function initialFeed(): Feed {
  const q = new URLSearchParams(window.location.search).get('feed');
  if (q === 'sim' || q === 'live') { sessionStorage.setItem('rz-feed', q); return q; }
  return (sessionStorage.getItem('rz-feed') as Feed) || 'live';
}

export function useFeed(): FeedState {
  const [feed, setFeedState] = useState<Feed>(initialFeed);
  const [state, setState] = useState<LeagueState | null>(null);
  const [prev, setPrev] = useState<LeagueState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [connection, setConnection] = useState<FeedState['connection']>('connecting');
  const [lastFetchAt, setLastFetchAt] = useState<number | null>(null);
  const [simRunning, setSimRunning] = useState(false);
  const etag = useRef<string | null>(null);
  const cur = useRef<LeagueState | null>(null);
  const inflight = useRef(false);

  const load = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const res = await fetch(`/api/state?feed=${feed}`, { headers: etag.current ? { 'If-None-Match': etag.current } : {} });
      setLastFetchAt(Date.now());
      if (res.status === 304) { setError(null); return; }
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? `HTTP ${res.status}`);
        setSync(body.sync ?? null);
        setSimRunning(!!body.simRunning);
        if (feed === 'sim') { cur.current = null; setState(null); }
        return;
      }
      etag.current = res.headers.get('ETag');
      setPrev(cur.current);
      cur.current = body as LeagueState;
      setState(body as LeagueState);
      setSync((body as LeagueState).sync);
      setSimRunning(feed === 'sim' ? true : simRunning);
      setError(null);
    } catch {
      setConnection('offline');
      setError('Cannot reach the RedZone server');
    } finally { inflight.current = false; }
  }, [feed, simRunning]);

  useEffect(() => {
    etag.current = null; cur.current = null; setState(null); setPrev(null); setConnection('connecting');
    void load();
    let es: EventSource | null = null;
    let poll: number | null = null;
    const startPolling = (ms: number) => { if (poll) window.clearInterval(poll); poll = window.setInterval(() => void load(), ms); };
    try {
      es = new EventSource(`/api/stream?feed=${feed}`);
      es.addEventListener('open', () => setConnection('streaming'));
      es.addEventListener('update', () => void load());
      es.addEventListener('error', () => setConnection('polling'));
    } catch { setConnection('polling'); }
    // Safety net: poll even when streaming (catches missed events, refreshes staleness)
    startPolling(feed === 'sim' ? 4000 : 10000);
    const onVis = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { es?.close(); if (poll) window.clearInterval(poll); document.removeEventListener('visibilitychange', onVis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed]);

  useEffect(() => { fetch('/api/health').then((r) => r.json()).then((h) => setSimRunning(!!h.simRunning)).catch(() => {}); }, [feed, state?.sequence]);

  const setFeed = (f: Feed) => {
    sessionStorage.setItem('rz-feed', f);
    const u = new URL(window.location.href);
    if (f === 'sim') u.searchParams.set('feed', 'sim'); else u.searchParams.delete('feed');
    window.history.replaceState(null, '', u.toString());
    setFeedState(f);
  };
  return { feed, state, prev, error, sync, connection, lastFetchAt, simRunning, setFeed, refresh: () => void load() };
}

export const FeedContext = createContext<FeedState | null>(null);
export function useLeague() {
  const c = useContext(FeedContext);
  if (!c) throw new Error('FeedContext missing');
  return c;
}

export async function adminCall<T = unknown>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/admin${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'redzone' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`);
  return data as T;
}
