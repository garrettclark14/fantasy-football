/* Television mode: autonomous fullscreen broadcast with rotation + spotlight. */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLeague } from '../api';
import { activeMatchups, eventDescription, fmt, roundTitle, shortName, signed, team } from '../select';
import { MatchupCard, BiggestPlay, ActivityTicker, StatusPill } from '../components/Broadcast';
import { Scoreboard, WinProb, MatchupMeta, RosterTable, EventList } from '../components/Cast';
import { AlertOverlay, useAlertQueue } from '../components/Overlay';
import { Brand, StatusStrip, SimBanner } from '../components/Chrome';
import { ProLogo, PlayerHead } from '../components/Media';
import { BRAND } from '../brand';

export function TVMode() {
  const { state } = useLeague();
  const navigate = useNavigate();
  // TV mode usually opens in its own window; Home closes that window, or goes back to the dashboard.
  const goHome = () => { if (window.opener && !window.opener.closed) window.close(); else navigate('/league'); };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.fullscreenElement) goHome(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });
  const ms = useMemo(() => (state ? activeMatchups(state) : []), [state]);
  const [i, setI] = useState(0);
  const [spot, setSpot] = useState<{ id: string; until: number } | null>(null);
  const rotate = (state?.settings.tvRotateSeconds ?? 12) * 1000;
  const { current, dismiss } = useAlertQueue(state, {
    enabled: state?.settings.alertsEnabled ?? true, cooldownMs: (state?.settings.alertCooldownSeconds ?? 8) * 1000,
    onShow: (a) => { if (a.matchupId) setSpot({ id: a.matchupId, until: Date.now() + 15000 }); },
  });
  useEffect(() => { const t = setInterval(() => { if (!spot || Date.now() > spot.until) { setSpot(null); setI((x) => x + 1); } }, rotate); return () => clearInterval(t); }, [rotate, spot]);
  useEffect(() => { document.documentElement.classList.add('tv-root'); return () => document.documentElement.classList.remove('tv-root'); }, []);
  if (!state) return null;
  const featured = (spot && ms.find((m) => m.id === spot.id)) || ms[i % Math.max(1, ms.length)];
  const rt = roundTitle(state);
  const fsp = featured ? featured.scoringPeriods.filter((p) => p <= state.currentScoringPeriod).pop() ?? featured.scoringPeriods[0] : 0;
  const last = featured ? state.lastScorer.byMatchup[featured.id] : undefined;
  return (
    <div className={`tv ${state.settings.reducedMotion ? 'reduced-motion' : ''}`}>
      <SimBanner />
      <header className="tv-head">
        <Brand compact />
        <h1 className="display tv-title"><span className="chrome">{BRAND}</span> <span className="redmetal">REDZONE</span></h1>
        <div className="tv-week"><b className="display">{rt.weeks}</b><span>{rt.label}</span></div>
        <button className="tab tv-fs" onClick={goHome} title="Back to the dashboard (Esc)">← Home</button>
        <button className="tab tv-fs" onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {})}>Fullscreen</button>
      </header>
      <StatusStrip compact />
      <div className="tv-main">
        <div className="tv-grid">{ms.map((m) => <MatchupCard key={m.id} s={state} m={m} selected={featured?.id === m.id} />)}</div>
        {featured && (
          <section key={featured.id} className={`panel tv-feature ${featured.bracket === 'toilet' ? 'red' : 'gold'} ${spot ? 'spotlight' : ''}`}>
            <div className="tvf-label display">{spot ? 'SPOTLIGHT · ' : 'FEATURED · '}{featured.label.toUpperCase()} <StatusPill m={featured} s={state} /></div>
            <Scoreboard s={state} m={featured} size="lg" />
            <WinProb s={state} m={featured} />
            <MatchupMeta s={state} m={featured} />
            <div className="tv-rosters">
              {featured.sides.map((x) => x && <RosterTable key={x.teamId} s={state} teamId={x.teamId} sp={fsp} showBench={false} flashIds={new Set()} kickerOnly={featured.bracket === 'kicker'} />)}
            </div>
            {last && <div className="tv-last"><ProLogo proTeamId={last.proTeamId} size={36} /><PlayerHead playerId={last.playerId} position={last.position} proTeamId={last.proTeamId} name={last.playerName} size={44} /><span>LAST SCORER: <b>{shortName(last.playerName)}</b> · {eventDescription(last)} · {team(state, last.teamId)?.name}</span><b className="pos num">{signed(last.delta)}</b></div>}
          </section>
        )}
        <aside className="tv-side">
          <BiggestPlay s={state} variant="mobile" />
          <section className="panel tv-status">
            <div className="panel-head display"><span className="goldmetal">GLORY</span> &amp; <span className="redmetal">THRONE</span></div>
            {state.bracket.matchups.filter((m) => m.sides[0] && m.sides[1]).map((m) => (
              <div key={m.id} className="tvs-row"><span className={m.bracket === 'toilet' ? 'red' : 'gold'}>{m.id.startsWith('TB') ? 'TB' : m.id === 'KB-F' ? 'KB' : m.id === 'CH-3' ? '3RD' : 'CH'}</span><span>{team(state, m.sides[0]!.teamId)?.abbrev ?? ''} {fmt(m.sides[0]!.total, 1)}</span><span className="dim">–</span><span>{fmt(m.sides[1]!.total, 1)} {team(state, m.sides[1]!.teamId)?.abbrev ?? ''}</span><StatusPill m={m} s={state} /></div>
            ))}
          </section>
          <section className="panel tv-around">
            <div className="panel-head display"><span className="chrome">AROUND THE LEAGUE</span></div>
            <EventList s={state} empty="Scoring plays from the other matchups will appear here."
              events={state.events.filter((e) => e.starter && e.matchupId !== featured?.id && e.delta !== 0).slice(0, 14)} />
          </section>
        </aside>
      </div>
      <ActivityTicker s={state} />
      <AlertOverlay s={state} alert={current} onDismiss={dismiss} variant="tv" />
    </div>
  );
}
