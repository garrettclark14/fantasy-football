/* Header, navigation, status strip and simulation banner. */
import { NavLink, Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useLeague } from '../api';
import { roundTitle, timeAgo } from '../select';
import { Icon } from './Art';
import { BRAND, brandSubParts } from '../brand';

export const NAV = [
  { to: '/', label: 'Home', icon: 'home', end: true },
  { to: '/league', label: 'League', icon: 'football' },
  { to: '/redzone', label: 'RedZone', icon: 'redzone' },
  { to: '/brackets', label: 'Brackets', icon: 'trophy' },
  { to: '/matchups', label: 'Matchups', icon: 'vs' },
  { to: '/teams', label: 'Teams', icon: 'teams' },
  { to: '/standings', label: 'Standings', icon: 'standings' },
  { to: '/awards', label: 'Awards', icon: 'awards' },
  { to: '/history', label: 'History', icon: 'history' },
];

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className={`brand ${compact ? 'compact' : ''}`} aria-label={`${BRAND} RedZone home`}>
      <span className="crown" aria-hidden="true">
        <svg viewBox="0 0 60 20" width="60" height="20"><defs><linearGradient id="crownG" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff0b0" /><stop offset="1" stopColor="#c58b14" /></linearGradient></defs><path d="M4 18 2 4l12 8 8-10 8 10 8-10 8 10 12-8-2 14z" fill="url(#crownG)" /></svg>
      </span>
      <span className="brand-line1 display"><span className="chrome">{BRAND}</span></span>
      {brandSubParts()[1] && <span className="brand-line2 display">{brandSubParts()[0] && <span className="chrome">{brandSubParts()[0]}&nbsp;</span>}<span className="redmetal">{brandSubParts()[1]}</span></span>}
      {!compact && <span className="brand-tag">FANTASY FOOTBALL LEAGUE</span>}
    </Link>
  );
}

export function TopNav() {
  const { state } = useLeague();
  const rt = state ? roundTitle(state) : null;
  return (
    <header className="topbar">
      <Brand />
      <nav className="mainnav" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `navtab ${isActive ? 'on' : ''}`}>
            <Icon name={n.icon} size={26} /><span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
      {rt && (
        <div className="weekbox">
          <div className="display wb1">{rt.weeks}</div>
          <div className="wb2">{rt.label}</div>
        </div>
      )}
      <a href={`/tv${typeof window !== 'undefined' ? window.location.search : ''}`} target="_blank" rel="opener" className="gear" aria-label="Open TV mode in a new window" title="TV mode (opens a new window)"><Icon name="tv" size={28} /></a>
      <Link to="/admin" className="gear" aria-label="Commissioner settings"><Icon name="gear" size={28} /></Link>
    </header>
  );
}

/** Public "refresh now" button. One shared 30 s cooldown on the server, shown to everyone. */
export function RefreshButton({ availableAt }: { availableAt?: string | null }) {
  const [busy, setBusy] = useState(false);
  const [localUntil, setLocalUntil] = useState(0);
  const [, tick] = useState(0);
  const until = Math.max(localUntil, availableAt ? Date.parse(availableAt) : 0);
  const wait = Math.ceil((until - Date.now()) / 1000);
  useEffect(() => { if (wait <= 0) return; const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, [wait > 0]);
  const go = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/refresh', { method: 'POST', headers: { 'X-Requested-With': 'redzone' } });
      const body = await res.json().catch(() => ({}));
      if (body?.availableAt) setLocalUntil(Date.parse(body.availableAt));
    } catch { setLocalUntil(Date.now() + 10000); }
    finally { setBusy(false); }
  };
  const label = busy ? 'Refreshing…' : wait > 0 ? `Refresh in ${wait}s` : '↻ Refresh scores';
  return <button className="refresh-btn" onClick={go} disabled={busy || wait > 0} title="Pull the latest scores from ESPN now. Anyone can press it; then it rests for 30 seconds for everyone.">{label}</button>;
}

/** Freshness / connection / mode strip — always visible so data is never silently stale. */
export function StatusStrip({ compact = false }: { compact?: boolean }) {
  const { state, sync, feed, connection, error, simRunning, setFeed } = useLeague();
  const [, force] = useState(0);
  useEffect(() => { const t = setInterval(() => force((x) => x + 1), 5000); return () => clearInterval(t); }, []);
  const s = state?.sync ?? sync;
  const stale = s?.stale ?? true;
  const live = (s?.liveGames ?? 0) > 0;
  return (
    <div className={`status-strip ${stale ? 'is-stale' : ''} ${compact ? 'compact' : ''}`} role="status" aria-live="polite">
      {feed === 'sim' ? <span className="pill sim">SIMULATION</span> : live && !stale ? <span className="pill live">LIVE</span> : <span className="pill upcoming">ESPN</span>}
      <span className="ss-item">Synced <b>{timeAgo(s?.lastSuccessAt)}</b></span>
      {!compact && <span className="ss-item">{s?.liveGames ?? 0} NFL games live</span>}
      {!compact && <span className="ss-item">Next check {s?.nextPollAt ? timeAgo(s.nextPollAt).replace(' ago', '').replace(/^-/, '') : '—'}</span>}
      <span className={`ss-item conn ${connection}`}>{connection === 'streaming' ? '● Streaming' : connection === 'polling' ? '◐ Polling' : connection === 'offline' ? '○ Offline' : '… Connecting'}</span>
      {stale && <span className="pill stale">Stale data</span>}
      {!compact && state && Object.values(state.nfl).some((g) => g.estimated) && <span className="ss-item dim" title="ESPN's NFL scoreboard is unreachable from the server, so NFL game status comes from ESPN Fantasy's schedule. Fantasy scores are unaffected.">NFL clock unavailable</span>}
      {(s?.lastError || error) && <span className="ss-err" title={s?.lastError ?? error ?? ''}>{error ?? s?.lastError}</span>}
      {s && !s.reconciliation.ok && <span className="ss-err">Score mismatch vs ESPN on {s.reconciliation.mismatches.length} team-week(s)</span>}
      <span className="ss-spacer" />
      {feed === 'live' && <RefreshButton availableAt={s?.refreshAvailableAt} />}
      {(simRunning || feed === 'sim') && (
        <button className="feed-toggle" onClick={() => setFeed(feed === 'sim' ? 'live' : 'sim')}>
          {feed === 'sim' ? 'Switch to LIVE league' : 'Watch simulated game day'}
        </button>
      )}
    </div>
  );
}

export function SimBanner() {
  const { feed, state } = useLeague();
  if (feed !== 'sim') return null;
  return (
    <div className="sim-banner" role="note">
      SIMULATED GAME DAY — synthetic NFL plays on real rosters. These are NOT actual league scores.
      {state?.simulation?.clock ? <span> · {state.simulation.clock}</span> : null}
    </div>
  );
}
