/* Matchup Cast: head-to-head scoreboard + Rosters / Scoring / Plays / Game Flow / Stats tabs. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BracketMatchup, LeagueState, PlayerLine, ScoringEvent } from '../../core/types';
import { bench, eventDescription, fmt, gameFor, gameStatus, isRecent, matchupLine, players, recordText, shortName, signed, starters, team, viewPeriod } from '../select';
import { PlayerHead, ProLogo, TeamLogo } from './Media';
import { StatusPill } from './Broadcast';
import { Icon } from './Art';

export type CastTab = 'rosters' | 'scoring' | 'plays' | 'flow' | 'stats';

export function WinProb({ s, m }: { s: LeagueState; m: BracketMatchup }) {
  const [a, b] = m.sides;
  if (!a || !b) return null;
  const wp = m.winProbability;
  const pa = wp ? wp[String(a.teamId)] : m.status === 'final' || m.status === 'provisional' ? (m.leaderId === a.teamId ? 1 : 0) : 0.5;
  const pct = Math.round(pa * 100);
  return (
    <div className="winprob" title="Model estimate from current scores, ESPN projections and players remaining">
      <span className="wp-a num">{pct}%</span>
      <div className="wp-bar"><i className="wp-left" style={{ width: `${pct}%` }} /><span className="wp-label">WIN PROBABILITY</span><i className="wp-right" style={{ width: `${100 - pct}%` }} /></div>
      <span className="wp-b num">{100 - pct}%</span>
      {m.bracket === 'toilet' && <span className="sr-only">In the toilet bowl, the lower score advances.</span>}
      {s.mode === 'simulation' && <span className="sr-only">Simulation</span>}
    </div>
  );
}

export function Scoreboard({ s, m, size = 'md' }: { s: LeagueState; m: BracketMatchup; size?: 'md' | 'lg' }) {
  const [a, b] = m.sides;
  if (!a || !b) return <div className="scoreboard tbd">{m.sources[0]} vs {m.sources[1]}</div>;
  const ta = team(s, a.teamId), tb = team(s, b.teamId);
  return (
    <div className={`scoreboard ${size} ${m.bracket}`}>
      <div className={`sb-side l ${m.leaderId === a.teamId ? 'leading' : ''}`}>
        <TeamLogo team={ta} size={size === 'lg' ? 78 : 58} ring={m.bracket === 'toilet' ? 'red' : 'gold'} />
        <div className="sb-info">
          <div className="sb-name display">{ta?.name}</div>
          <div className="sb-rec">{recordText(ta)} · #{a.seed} seed</div>
          <div className="sb-score num" key={a.total}><span className="score-bump">{fmt(a.total)}</span></div>
          <div className="sb-proj">Proj: {fmt(a.projected)}</div>
        </div>
      </div>
      <div className="sb-vs"><span className="vs display">VS</span><StatusPill m={m} s={s} /></div>
      <div className={`sb-side r ${m.leaderId === b.teamId ? 'leading' : ''}`}>
        <div className="sb-info">
          <div className="sb-name display">{tb?.name}</div>
          <div className="sb-rec">{recordText(tb)} · #{b.seed} seed</div>
          <div className="sb-score num" key={b.total}><span className="score-bump">{fmt(b.total)}</span></div>
          <div className="sb-proj">Proj: {fmt(b.projected)}</div>
        </div>
        <TeamLogo team={tb} size={size === 'lg' ? 78 : 58} ring={m.bracket === 'toilet' ? 'red' : 'gold'} />
      </div>
    </div>
  );
}

export function MatchupMeta({ s, m }: { s: LeagueState; m: BracketMatchup }) {
  const [a, b] = m.sides;
  if (!a || !b) return null;
  return (
    <div className="mmeta">
      {m.scoringPeriods.map((p, i) => <div key={p}><span className="dim">WEEK {i + 1} (NFL {p})</span><b className="num">{fmt(a.byPeriod[String(p)] ?? 0)} – {fmt(b.byPeriod[String(p)] ?? 0)}</b></div>)}
      <div><span className="dim">MARGIN</span><b className="num gold">{fmt(m.margin)}</b></div>
      <div><span className="dim">PLAYERS LEFT</span><b className="num">{a.playersRemaining} – {b.playersRemaining}</b></div>
      {m.bracket === 'kicker' && <div className="mmeta-note gold">KICKER BOWL: only each team's starting kicker scores</div>}
      {m.bracket === 'third' && <div className="mmeta-note gold">Winner finishes 3rd</div>}
      {m.bracket === 'toilet' && <div className="mmeta-note red">{m.round === 1 ? 'Loser advances to the Toilet Bowl final' : 'Lower score takes the throne'}</div>}
      {m.note && <div className="mmeta-note gold">{m.note}</div>}
    </div>
  );
}

function RosterRow({ s, p, sp, flashIds }: { s: LeagueState; p: PlayerLine; sp: number; flashIds: Set<number> }) {
  const g = gameFor(s, sp, p.proTeamId);
  const st = gameStatus(g);
  const hot = s.events.find((e) => e.playerId === p.playerId && e.scoringPeriodId === sp && e.starter);
  const recentBig = hot && isRecent(hot.detectedAt, 5 * 60 * 1000) && hot.delta >= 6;
  return (
    <tr className={`rrow ${flashIds.has(p.playerId) ? 'flash-row' : ''} ${st.state === 'in' ? 'playing' : ''}`} data-player={p.playerId}>
      <td className="rpos">{p.slot === 'BE' ? 'BN' : p.slot}</td>
      <td className="rhead"><PlayerHead playerId={p.playerId} position={p.position} proTeamId={p.proTeamId} name={p.name} size={30} /></td>
      <td className="rpro"><ProLogo proTeamId={p.proTeamId} size={20} /></td>
      <td className="rname">
        <div className="rn">{shortName(p.name)}{p.injuryStatus && !['ACTIVE', 'NORMAL'].includes(p.injuryStatus) && <span className="inj">{p.injuryStatus === 'QUESTIONABLE' ? 'Q' : p.injuryStatus === 'INJURY_RESERVE' ? 'IR' : p.injuryStatus.slice(0, 1)}</span>}</div>
        <div className="rg">{matchupLine(g, p.proTeam)} <span className={`gs ${st.state}`}>{st.state === 'in' ? `· ${st.text}` : st.state === 'post' ? '· Final' : ''}</span></div>
      </td>
      <td className="rpts num">{recentBig && <Icon name="fire" size={14} className="hot" />}<span className={p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}>{fmt(p.points)}</span><div className="rproj">{p.projected != null ? fmt(p.projected, 1) : ''}</div></td>
    </tr>
  );
}

export function RosterTable({ s, teamId, sp, showBench, flashIds, title, kickerOnly = false }: { s: LeagueState; teamId: number; sp: number; showBench: boolean; flashIds: Set<number>; title?: string; kickerOnly?: boolean }) {
  const ps = players(s, teamId, sp);
  const st = kickerOnly ? starters(ps).filter((p) => p.slot === 'K') : starters(ps), bn = kickerOnly ? [] : bench(ps);
  const total = st.reduce((a, p) => a + p.points, 0);
  return (
    <div className="roster">
      <div className="roster-title display">{title ?? team(s, teamId)?.name}</div>
      {ps.length === 0 ? <div className="dim pad">Lineup for NFL week {sp} not available from ESPN yet.</div> : (
        <table className="rtable">
          <tbody>
            {st.map((p) => <RosterRow key={p.playerId} s={s} p={p} sp={sp} flashIds={flashIds} />)}
            <tr className="rtotal"><td colSpan={4}>TOTAL</td><td className="num pos">{fmt(total)}</td></tr>
            {showBench && bn.map((p) => <RosterRow key={p.playerId} s={s} p={p} sp={sp} flashIds={flashIds} />)}
          </tbody>
        </table>
      )}
    </div>
  );
}

function useFlash(s: LeagueState, m: BracketMatchup): Set<number> {
  const [ids, setIds] = useState<Set<number>>(new Set());
  const seen = useRef<string | null>(null);
  useEffect(() => {
    const evs = s.events.filter((e) => e.matchupId === m.id);
    const newest = evs[0]?.id ?? null;
    if (seen.current && newest && newest !== seen.current) {
      const fresh: number[] = [];
      for (const e of evs) { if (e.id === seen.current) break; fresh.push(e.playerId); }
      setIds(new Set(fresh));
      const t = setTimeout(() => setIds(new Set()), 4000);
      seen.current = newest;
      return () => clearTimeout(t);
    }
    seen.current = newest;
  }, [s.events, m.id]);
  return ids;
}

export function EventList({ s, events, empty }: { s: LeagueState; events: ScoringEvent[]; empty: string }) {
  if (!events.length) return <div className="dim pad">{empty}</div>;
  return (
    <ul className="evlist">
      {events.map((e) => (
        <li key={e.id} className={`ev ${e.kind}`}>
          <span className="ev-clock">{e.clock ?? (e.kind === 'correction' ? 'CORR' : 'UPD')}</span>
          <ProLogo proTeamId={e.proTeamId} size={22} />
          <span className="ev-text"><b>{e.playerName}</b> <span className="dim">({team(s, e.teamId)?.name}{e.starter ? '' : ' · bench'})</span> — {e.play?.verified ? e.play.typeText : eventDescription(e)}
            {e.kind === 'play' && <span className="vbadge" title="Matched to an official NFL play">✓ play</span>}
            {e.kind === 'update' && <span className="ubadge" title="Fantasy points changed; exact play could not be verified">stat update</span>}
          </span>
          <span className={`ev-pts num ${e.delta >= 0 ? 'pos' : 'neg'}`}>{signed(e.delta)}</span>
        </li>
      ))}
    </ul>
  );
}

export function GameFlow({ s, m }: { s: LeagueState; m: BracketMatchup }) {
  const [a, b] = m.sides;
  const data = useMemo(() => {
    if (!a || !b) return null;
    const evs = s.events.filter((e) => e.matchupId === m.id && e.starter).slice().reverse();
    let ta = 0, tb = 0;
    // anchor on current totals: events list may be truncated, so start from the difference
    const sumA = evs.filter((e) => e.teamId === a.teamId).reduce((x, e) => x + e.delta, 0);
    const sumB = evs.filter((e) => e.teamId === b.teamId).reduce((x, e) => x + e.delta, 0);
    ta = a.total - sumA; tb = b.total - sumB;
    const pts = [{ a: ta, b: tb }];
    for (const e of evs) { if (e.teamId === a.teamId) ta += e.delta; else tb += e.delta; pts.push({ a: ta, b: tb }); }
    return pts;
  }, [s.events, m.id, a, b]);
  if (!a || !b || !data) return null;
  if (data.length < 2) return <div className="dim pad">Game flow builds as points are scored during the round.</div>;
  const W = 600, H = 200, max = Math.max(1, ...data.map((d) => Math.max(d.a, d.b))), min = Math.min(0, ...data.map((d) => Math.min(d.a, d.b)));
  const x = (i: number) => (i / (data.length - 1)) * W;
  const y = (v: number) => H - ((v - min) / (max - min)) * (H - 10) - 5;
  const path = (k: 'a' | 'b') => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join(' ');
  const leadChanges = data.slice(1).filter((d, i) => Math.sign(d.a - d.b) !== Math.sign(data[i].a - data[i].b) && data[i].a !== data[i].b).length;
  return (
    <div className="flow">
      <svg viewBox={`0 0 ${W} ${H}`} className="flow-svg" role="img" aria-label="Cumulative score over the round">
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="rgba(255,255,255,.07)" />)}
        <path d={path('a')} fill="none" stroke="#39ff6a" strokeWidth="2.5" />
        <path d={path('b')} fill="none" stroke="#ff4040" strokeWidth="2.5" />
      </svg>
      <div className="flow-legend"><span className="pos">■ {team(s, a.teamId)?.name}</span><span className="neg">■ {team(s, b.teamId)?.name}</span><span className="dim">{data.length - 1} scoring events · {leadChanges} lead changes</span></div>
    </div>
  );
}

function teamStats(s: LeagueState, teamId: number, m: BracketMatchup) {
  const out = { byPos: {} as Record<string, number>, bench: 0, best: null as PlayerLine | null, yds: 0, tds: 0, rec: 0 };
  for (const sp of m.scoringPeriods) for (const p of players(s, teamId, sp)) {
    const st = p.stats ?? {};
    if (['BE', 'IR'].includes(p.slot)) { out.bench += p.points; continue; }
    out.byPos[p.position] = (out.byPos[p.position] ?? 0) + p.points;
    if (!out.best || p.points > out.best.points) out.best = p;
    out.yds += (st['3'] ?? 0) + (st['24'] ?? 0) + (st['42'] ?? 0);
    out.tds += (st['4'] ?? 0) + (st['25'] ?? 0) + (st['43'] ?? 0);
    out.rec += st['53'] ?? 0;
  }
  return out;
}

export function StatsTab({ s, m }: { s: LeagueState; m: BracketMatchup }) {
  const [a, b] = m.sides;
  if (!a || !b) return null;
  const A = teamStats(s, a.teamId, m), B = teamStats(s, b.teamId, m);
  const rows: [string, string, string][] = [
    ['Projected', fmt(a.projected), fmt(b.projected)],
    ['Players remaining', String(a.playersRemaining), String(b.playersRemaining)],
    ...(['QB', 'RB', 'WR', 'TE', 'K', 'D/ST'] as const).map((p) => [`${p} points`, fmt(A.byPos[p] ?? 0), fmt(B.byPos[p] ?? 0)] as [string, string, string]),
    ['Bench points (not counted)', fmt(A.bench), fmt(B.bench)],
    ['Scrimmage + passing yards', String(Math.round(A.yds)), String(Math.round(B.yds))],
    ['Offensive touchdowns', String(A.tds), String(B.tds)],
    ['Receptions', String(A.rec), String(B.rec)],
    ['Top performer', A.best ? `${shortName(A.best.name)} ${fmt(A.best.points)}` : '—', B.best ? `${shortName(B.best.name)} ${fmt(B.best.points)}` : '—'],
  ];
  return (
    <table className="stats-table">
      <thead><tr><th>{team(s, a.teamId)?.name}</th><th></th><th>{team(s, b.teamId)?.name}</th></tr></thead>
      <tbody>{rows.map(([k, x, y]) => <tr key={k}><td className="num">{x}</td><td className="dim">{k}</td><td className="num">{y}</td></tr>)}</tbody>
    </table>
  );
}

export function MatchupCast({ s, m, initialTab = 'rosters', layout = 'side' }: { s: LeagueState; m: BracketMatchup; initialTab?: CastTab; layout?: 'side' | 'mobile' }) {
  const [tab, setTab] = useState<CastTab>(initialTab);
  const [showBench, setShowBench] = useState(false);
  const sp = viewPeriod(s, m);
  const [weekSel, setWeekSel] = useState<number | null>(null);
  const week = weekSel ?? sp;
  const flash = useFlash(s, m);
  const [a, b] = m.sides;
  const evs = s.events.filter((e) => e.matchupId === m.id);
  const tabs: [CastTab, string][] = layout === 'mobile' ? [['rosters', 'Rosters'], ['plays', 'Plays'], ['flow', 'Game Flow'], ['stats', 'Stats']] : [['rosters', 'Rosters'], ['scoring', 'Scoring'], ['plays', 'Plays'], ['flow', 'Game Flow'], ['stats', 'Statistics']];
  return (
    <div className={`cast ${layout}`}>
      <div className="tabs" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'rosters' && a && b && (
        <>
          <div className="week-switch">
            {m.scoringPeriods.map((p) => <button key={p} className={`wk ${week === p ? 'on' : ''}`} onClick={() => setWeekSel(p)} disabled={p > s.currentScoringPeriod}>NFL WK {p}</button>)}
            <label className="bench-toggle"><input type="checkbox" checked={showBench} onChange={(e) => setShowBench(e.target.checked)} /> Bench</label>
          </div>
          <div className="rosters">
            <RosterTable s={s} teamId={a.teamId} sp={week} showBench={showBench} flashIds={flash} kickerOnly={m.bracket === 'kicker'} />
            <RosterTable s={s} teamId={b.teamId} sp={week} showBench={showBench} flashIds={flash} kickerOnly={m.bracket === 'kicker'} />
          </div>
        </>
      )}
      {tab === 'scoring' && <EventList s={s} events={evs.filter((e) => e.starter)} empty="No starter scoring yet in this matchup." />}
      {tab === 'plays' && <EventList s={s} events={evs} empty="Plays and stat changes for both rosters will appear here (bench included, marked)." />}
      {tab === 'flow' && <GameFlow s={s} m={m} />}
      {tab === 'stats' && <StatsTab s={s} m={m} />}
    </div>
  );
}
