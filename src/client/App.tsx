import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { FeedContext, useFeed, useLeague } from './api';
import { Brand, NAV, SimBanner, StatusStrip, TopNav } from './components/Chrome';
import { Icon } from './components/Art';
import { AlertOverlay, useAlertQueue } from './components/Overlay';
import { Dashboard } from './pages/Dashboard';
import { MatchupDrawerList, MobileAllGames, MobileMatchup } from './pages/Mobile';
import { Awards, CeremonyPage, History, Matchups, PlayoffCentral, RedZonePage, RoadToGlory, RoadToThrone, Standings, TeamHQ, Teams } from './pages/Pages';
import { TVMode } from './pages/TV';
import { Admin } from './pages/Admin';
import { ShamePage } from './pages/Shame';
import { BRAND } from './brand';

function useIsMobile() {
  const q = '(max-width: 900px)';
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, []);
  return m;
}

function Loading() {
  const { error, sync, feed, setFeed } = useLeague();
  return (
    <div className="loading">
      <h1 className="display"><span className="chrome">{BRAND}</span> <span className="redmetal">REDZONE</span></h1>
      {error ? <>
        <p className="red">{feed === 'sim' ? 'The simulated game day is not running.' : error}</p>
        {sync?.lastError && <p className="dim">Last ESPN error: {sync.lastError}</p>}
        {feed === 'sim' ? <p><button className="tab on" onClick={() => setFeed('live')}>Back to the live league</button> or start a simulation from <Link className="gold" to="/admin">Admin</Link>.</p> : <p className="dim">Retrying automatically. No scores are shown until real data arrives.</p>}
      </> : <p className="dim">Connecting to the broadcast…</p>}
    </div>
  );
}

function MobileShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const { state } = useLeague();
  useEffect(() => setOpen(false), [loc.pathname]);
  const unread = state?.alerts.filter((a) => Date.now() - Date.parse(a.createdAt) < 10 * 60 * 1000).length ?? 0;
  return (
    <div className="mshell">
      <header className="m-top">
        <button className="m-icon" aria-label="Open matchups menu" aria-expanded={open} onClick={() => setOpen(true)}><Icon name="menu" size={30} /></button>
        <Brand compact />
        <Link to="/awards" className="m-icon bell" aria-label={`${unread} recent alerts`}><Icon name="bell" size={26} />{unread > 0 && <i className="dot" />}</Link>
      </header>
      <SimBanner />
      <StatusStrip compact />
      <div className={`drawer-scrim ${open ? 'open' : ''}`} onClick={() => setOpen(false)} />
      <nav className={`drawer ${open ? 'open' : ''}`} aria-label="Matchups and sections" aria-hidden={!open}>
        <MatchupDrawerList onPick={() => setOpen(false)} />
        <div className="drawer-links">
          {[['/league', 'football', 'League'], ['/redzone', 'redzone', 'RedZone'], ['/brackets', 'trophy', 'Brackets'], ['/standings', 'standings', 'Standings'], ['/teams', 'teams', 'Teams'], ['/awards', 'awards', 'Awards'], ['/history', 'history', 'History'], ['/tv', 'tv', 'TV Mode'], ['/admin', 'gear', 'Commissioner']].map(([to, ic, l]) => (
            to === '/tv'
              ? <a key={to} href={`/tv${location.search}`} target="_blank" rel="opener" className="drawer-link"><Icon name={ic} size={22} /> {l}</a>
              : <Link key={to} to={to} className="drawer-link"><Icon name={ic} size={22} /> {l}</Link>
          ))}
        </div>
      </nav>
      <main className="m-main">{children}</main>
      <nav className="m-tabs" aria-label="Primary">
        {NAV.filter((n) => ['/', '/league', '/brackets', '/teams', '/standings', '/awards'].includes(n.to)).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `m-tab ${isActive ? 'on' : ''}`}><Icon name={n.icon} size={24} /><span>{n.label}</span></NavLink>
        ))}
      </nav>
    </div>
  );
}

function DesktopShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="dshell">
      <TopNav />
      <SimBanner />
      <StatusStrip />
      {children}
    </div>
  );
}

function Routed() {
  const f = useLeague();
  const mobile = useIsMobile();
  const loc = useLocation();
  const { current, dismiss } = useAlertQueue(f.state, { enabled: (f.state?.settings.alertsEnabled ?? true) && !loc.pathname.startsWith('/tv'), cooldownMs: (f.state?.settings.alertCooldownSeconds ?? 8) * 1000 });
  if (loc.pathname.startsWith('/tv')) return f.state ? <TVMode /> : <Loading />;
  // The homepage handles its own loading and no-data states ("INSERT COIN...", "NO LOSER YET").
  const content = loc.pathname === '/' ? <ShamePage /> : !f.state ? (loc.pathname.startsWith('/admin') ? <Admin /> : <Loading />) : (
    <Routes>
      <Route path="/" element={<ShamePage />} />
      <Route path="/league" element={mobile ? <MobileAllGames /> : <Dashboard />} />
      <Route path="/redzone" element={mobile ? <MobileAllGames /> : <RedZonePage />} />
      <Route path="/matchup/:id" element={mobile ? <MobileMatchup /> : <Dashboard />} />
      <Route path="/matchups" element={<Matchups />} />
      <Route path="/brackets" element={<PlayoffCentral />} />
      <Route path="/glory" element={<RoadToGlory />} />
      <Route path="/throne" element={<RoadToThrone />} />
      <Route path="/teams" element={<Teams />} />
      <Route path="/teams/:id" element={<TeamHQ />} />
      <Route path="/standings" element={<Standings />} />
      <Route path="/awards" element={<Awards />} />
      <Route path="/history" element={<History />} />
      <Route path="/ceremony/:kind" element={<CeremonyPage />} />
      <Route path="/admin" element={<Admin />} />
      <Route path="*" element={<div className="page">Page not found. <Link to="/league" className="gold">Back to the broadcast</Link></div>} />
    </Routes>
  );
  const Shell = mobile ? MobileShell : DesktopShell;
  return (
    <Shell>
      {content}
      {f.state && <AlertOverlay s={f.state} alert={current} onDismiss={dismiss} />}
    </Shell>
  );
}

export function App() {
  const feed = useFeed();
  return (
    <FeedContext.Provider value={feed}>
      <div className={`app ${feed.state?.settings.reducedMotion && false ? 'reduced-motion' : ''}`}>
        <div className="stadium"><div className="haze" /></div>
        <Routed />
      </div>
    </FeedContext.Provider>
  );
}
