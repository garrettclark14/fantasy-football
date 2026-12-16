/* Concepts 02 + 03 — mobile All Games and Individual Matchup. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLeague } from '../api';
import { activeMatchups, bracketTone, eventDescription, fmt, matchup, roundTitle, shortName, signed, team } from '../select';
import type { BracketMatchup, LeagueState } from '../../core/types';
import { TeamLogo, ProLogo, PlayerHead } from '../components/Media';
import { BiggestPlay, Highlights, StatusPill, alertMeta } from '../components/Broadcast';
import { MatchupCast, MatchupMeta, Scoreboard, WinProb, EventList } from '../components/Cast';
import { GoldenToilet, Icon, Trophy } from '../components/Art';

function MiniCard({ s, m, onClick }: { s: LeagueState; m: BracketMatchup; onClick: () => void }) {
  const [a, b] = m.sides;
  const tone = bracketTone(m);
  return (
    <button className={`mini panel ${tone}`} onClick={onClick} data-testid={`mini-${m.id}`}>
      <div className="mini-head"><span className={`mc-label ${tone}`}>{m.bracket === 'kicker' ? 'KICKER BOWL' : m.bracket === 'third' ? '3RD PLACE' : tone === 'gold' ? 'CHAMPIONSHIP' : 'TOILET BOWL'}</span><StatusPill m={m} s={s} /></div>
      <div className="mini-body">
        <TeamLogo team={team(s, a?.teamId)} size={38} />
        <span className={`num ${m.leaderId === a?.teamId ? 'lead' : ''}`}>{fmt(a?.total)}</span>
        <span className={`num ${m.leaderId === b?.teamId ? 'lead' : ''}`}>{fmt(b?.total)}</span>
        <TeamLogo team={team(s, b?.teamId)} size={38} />
      </div>
      <div className="mini-bars"><i style={{ width: `${a && b ? (a.total / Math.max(1, a.total + b.total)) * 100 : 50}%` }} /></div>
    </button>
  );
}

export function MobileAllGames() {
  const { state } = useLeague();
  const nav = useNavigate();
  const [tab, setTab] = useState<'feed' | 'plays'>('feed');
  if (!state) return null;
  const ms = activeMatchups(state);
  const rt = roundTitle(state);
  const featured = ms.find((m) => m.sides.some((x) => x?.teamId === 6)) ?? ms[0];
  return (
    <div className="m-all">
      <div className="m-bracket-links">
        <Link to="/glory" className="panel gold m-blink"><Trophy size={36} /><div><b className="display goldmetal">CHAMPIONSHIP</b><span>4 TEAMS · GLORY AWAITS</span></div><Icon name="chevron" /></Link>
        <Link to="/throne" className="panel red m-blink"><GoldenToilet size={36} /><div><b className="display redmetal">TOILET BOWL</b><span>4 TEAMS · AVOID THE THRONE</span></div><Icon name="chevron" /></Link>
      </div>
      <div className="m-rz-head">
        <Icon name="redzone" size={30} className="red" />
        <span className="display"><span className="chrome">LEAGUE </span><span className="redmetal">REDZONE</span></span>
        <div className="m-week"><b className="display">{rt.weeks}</b><span>{rt.label}</span></div>
      </div>
      <div className="m-grid">{ms.map((m) => <MiniCard key={m.id} s={state} m={m} onClick={() => nav(`/matchup/${m.id}`)} />)}</div>
      <BiggestPlay s={state} variant="mobile" />
      <div className="tabs">
        <button className={`tab ${tab === 'feed' ? 'on' : ''}`} onClick={() => setTab('feed')}>Live Feed</button>
        <button className={`tab ${tab === 'plays' ? 'on' : ''}`} onClick={() => setTab('plays')}>Scoring</button>
      </div>
      {tab === 'feed' ? <Highlights s={state} limit={6} title="LIVE FEED" /> : <section className="panel"><EventList s={state} events={state.events.filter((e) => e.starter).slice(0, 15)} empty="No scoring yet." /></section>}
      {featured && (
        <Link to={`/matchup/${featured.id}`} className={`panel ${featured.bracket === 'toilet' ? 'red' : 'gold'} m-featured`}>
          <div className="mf-head"><span className={`mc-label ${bracketTone(featured)}`}>{featured.label.toUpperCase()}</span><StatusPill m={featured} s={state} /></div>
          <Scoreboard s={state} m={featured} />
          <WinProb s={state} m={featured} />
          <FeaturedFooter s={state} m={featured} />
        </Link>
      )}
    </div>
  );
}

function FeaturedFooter({ s, m }: { s: LeagueState; m: BracketMatchup }) {
  const e = s.lastScorer.byMatchup[m.id];
  const tops = m.sides.flatMap((x) => (x ? (s.periods[String(Math.min(s.currentScoringPeriod, m.scoringPeriods[m.scoringPeriods.length - 1]))]?.[String(x.teamId)]?.players ?? []) : []))
    .filter((p) => !['BE', 'IR'].includes(p.slot)).sort((x, y) => y.points - x.points).slice(0, 3);
  return (
    <div className="mf-foot">
      <div className="mf-last"><div className="mf-lab display gold">LAST SCORER</div>
        {e ? <div className="mf-lastrow"><ProLogo proTeamId={e.proTeamId} size={30} /><PlayerHead playerId={e.playerId} position={e.position} proTeamId={e.proTeamId} name={e.playerName} size={40} /><div><b>{shortName(e.playerName)} ({e.position})</b><div className="dim">{eventDescription(e)}</div><div className="pos num">{signed(e.delta)} pts</div></div></div> : <div className="dim">No scoring yet</div>}
      </div>
      <div className="mf-hl"><div className="mf-lab display gold">TOP PERFORMERS</div>
        {tops.length ? tops.map((p) => <div key={p.playerId} className="mf-top"><Icon name="up" size={12} className="green" /> {shortName(p.name)}: <b className="num">{fmt(p.points)}</b></div>) : <div className="dim">—</div>}
      </div>
    </div>
  );
}

export function MobileMatchup() {
  const { state } = useLeague();
  const { id } = useParams();
  const nav = useNavigate();
  const ms = useMemo(() => (state ? activeMatchups(state) : []), [state]);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 260);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  if (!state) return null;
  const m = matchup(state, id) ?? ms[0];
  if (!m) return <div className="pad">No matchup.</div>;
  const idx = ms.findIndex((x) => x.id === m.id);
  const go = (d: number) => { if (idx < 0 || !ms.length) return; nav(`/matchup/${ms[(idx + d + ms.length) % ms.length].id}`, { replace: true }); };
  const [a, b] = m.sides;
  return (
    <div className="m-matchup" onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={(e) => { const t = touch.current; if (!t) return; const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y; if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1); touch.current = null; }}>
      <div className={`m-mhead panel ${m.bracket === 'toilet' ? 'red' : 'gold'}`}>
        <button className="arrow" onClick={() => go(-1)} aria-label="Previous matchup"><Icon name="back" size={26} /></button>
        <div className="m-mtitle"><div className={`display ${m.bracket === 'toilet' ? 'redmetal' : 'goldmetal'}`}>{m.label.toUpperCase()}</div><div className="m-msub">WEEK {m.scoringPeriods.join(' – ')} · <StatusPill m={m} s={state} /></div></div>
        <button className="arrow" onClick={() => go(1)} aria-label="Next matchup"><Icon name="chevron" size={26} /></button>
      </div>
      <div className={`panel ${m.bracket === 'toilet' ? 'red' : 'gold'} m-score`}>
        <Scoreboard s={state} m={m} />
        <WinProb s={state} m={m} />
        <MatchupMeta s={state} m={m} />
      </div>
      {stuck && a && b && (
        <div className="sticky-score" aria-hidden="true">
          <TeamLogo team={team(state, a.teamId)} size={26} /><span className="num">{fmt(a.total)}</span>
          <span className="dim">–</span><span className="num">{fmt(b.total)}</span><TeamLogo team={team(state, b.teamId)} size={26} />
        </div>
      )}
      <MatchupCast key={m.id} s={state} m={m} layout="mobile" />
      <BiggestPlay s={state} variant="mobile" />
      <section className="panel gold last-play">
        <div className="panel-head display"><Icon name="target" size={20} className="gold" /><span className="goldmetal">LAST SCORING PLAY</span></div>
        {state.lastScorer.byMatchup[m.id] ? (() => { const e = state.lastScorer.byMatchup[m.id]; return (
          <div className="ls-body"><ProLogo proTeamId={e.proTeamId} size={44} /><PlayerHead playerId={e.playerId} position={e.position} proTeamId={e.proTeamId} name={e.playerName} size={52} />
            <div className="ls-text"><div className="ls-name display">{e.playerName} ({e.position})</div><div className="ls-desc">{eventDescription(e)}</div><div className="dim">{e.clock ?? ''} · {team(state, e.teamId)?.name}</div></div>
            <div className="ls-pts num pos">{signed(e.delta)}</div></div>); })() : <div className="bg-empty">Waiting for the first score.</div>}
      </section>
      <section className="panel red m-feed">
        <div className="panel-head display"><Icon name="redzone" size={20} className="red" /><span className="redmetal">LIVE SCORING FEED</span></div>
        <EventList s={state} events={state.events.filter((e) => e.matchupId === m.id).slice(0, 12)} empty="Scoring plays for this matchup appear here." />
      </section>
      <section className="panel m-alerts">
        {state.alerts.filter((x) => x.matchupId === m.id).slice(0, 4).map((x) => { const mm = alertMeta(x); return <div key={x.id} className="m-alert"><b className={mm.cls}>{mm.label}</b> {x.message}</div>; })}
      </section>
    </div>
  );
}

export function MatchupDrawerList({ onPick }: { onPick?: () => void }) {
  const { state } = useLeague();
  const { id } = useParams();
  if (!state) return null;
  const ms = activeMatchups(state);
  const groups: [string, BracketMatchup[], string][] = [['CHAMPIONSHIP', ms.filter((m) => m.bracket === 'championship' || m.bracket === 'third'), 'gold'], ['TOILET BOWL', ms.filter((m) => m.bracket === 'toilet' || m.bracket === 'kicker'), 'red']];
  return (
    <div className="drawer-matchups">
      <Link to="/league" onClick={onPick} className="drawer-all display"><Icon name="redzone" size={22} /> ALL GAMES</Link>
      {groups.map(([label, list, tone]) => (
        <div key={label}>
          <div className={`drawer-group display ${tone}`}>{label}</div>
          {list.map((m) => {
            const recent = state.lastScorer.byMatchup[m.id];
            const hot = recent && Date.now() - Date.parse(recent.detectedAt) < 60000;
            return (
              <Link key={m.id} to={`/matchup/${m.id}`} onClick={onPick} className={`drawer-m panel ${tone} ${id === m.id ? 'on' : ''}`}>
                {hot && <span className="hot-dot" title="Recent scoring" />}
                <div className="dm-logos"><TeamLogo team={team(state, m.sides[0]?.teamId)} size={30} /><span className="dim">vs</span><TeamLogo team={team(state, m.sides[1]?.teamId)} size={30} /></div>
                <div className="dm-score num">{fmt(m.sides[0]?.total)} - {fmt(m.sides[1]?.total)}</div>
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
}
