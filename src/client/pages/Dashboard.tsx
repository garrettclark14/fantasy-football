/* Concept 01 — Desktop Master Dashboard. */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLeague } from '../api';
import { activeMatchups, matchup, isRecent } from '../select';
import { ActivityTicker, BiggestPlay, BracketsPanel, Highlights, LastScorerPanel, MatchupCard, StandingsTable } from '../components/Broadcast';
import { MatchupCast, Scoreboard, WinProb, MatchupMeta } from '../components/Cast';
import { BRAND } from '../brand';

export function Hero() {
  const { state, feed } = useLeague();
  const live = (state?.sync.liveGames ?? 0) > 0;
  return (
    <div className="hero">
      <div className="hero-helmet" aria-hidden="true" />
      <h1 className="hero-title display"><span className="chrome">{BRAND}</span> <span className="redmetal">REDZONE</span></h1>
      <div className="hero-tag">EVERY MATCHUP. EVERY PLAYER. EVERY POINT.</div>
      {feed === 'sim' ? <span className="pill sim hero-pill">SIMULATION</span> : live ? <span className="pill live hero-pill">LIVE</span> : <span className="pill upcoming hero-pill">{state?.currentRound ? 'BETWEEN GAMES' : 'PRE-GAME'}</span>}
    </div>
  );
}

export function Dashboard() {
  const { state } = useLeague();
  const { id } = useParams();
  const nav = useNavigate();
  const ms = useMemo(() => (state ? activeMatchups(state) : []), [state]);
  const [sel, setSel] = useState<string | null>(id ?? null);
  useEffect(() => { if (id) setSel(id); }, [id]);
  if (!state) return null;
  const selected = matchup(state, sel) ?? ms.find((m) => m.sides.some((x) => x?.teamId === 6)) ?? ms[0];
  const pick = (mid: string) => { setSel(mid); nav(`/matchup/${mid}`, { replace: true }); };
  const flashFor = (mid: string) => { const e = state.lastScorer.byMatchup[mid]; return !!e && e.delta >= 6 && isRecent(e.detectedAt, 6000); };
  return (
    <div className="dash">
      <aside className="dash-left">
        <BracketsPanel s={state} onSelect={pick} />
        <StandingsTable s={state} compact={false} />
      </aside>
      <main className="dash-center">
        <Hero />
        <section className="redzone-grid" aria-label="League RedZone">
          {ms.map((m) => <MatchupCard key={m.id} s={state} m={m} selected={selected?.id === m.id} onSelect={pick} flash={flashFor(m.id)} />)}
        </section>
        <div className="dash-row">
          <BiggestPlay s={state} />
          <Highlights s={state} />
        </div>
      </main>
      <aside className="dash-right">
        {selected && (
          <section className={`panel cast-panel ${selected.bracket === 'toilet' ? 'red' : 'gold'}`} aria-label="Matchup cast">
            <div className="cast-head"><span className="ch-on display">MATCHUP CAST</span><a className="ch-off display" href={`/matchup/${selected.id}`} onClick={(e) => { e.preventDefault(); nav(`/matchups`); }}>GAME CENTER</a></div>
            <Scoreboard s={state} m={selected} />
            <WinProb s={state} m={selected} />
            <MatchupMeta s={state} m={selected} />
            <MatchupCast key={selected.id} s={state} m={selected} />
          </section>
        )}
        {selected && <LastScorerPanel s={state} e={state.lastScorer.byMatchup[selected.id]} />}
      </aside>
      <div className="dash-bottom"><ActivityTicker s={state} /></div>
    </div>
  );
}
