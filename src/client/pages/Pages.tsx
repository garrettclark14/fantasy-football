import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLeague } from '../api';
import { activeMatchups, fmt, players, recordText, starters, team, bench, shortName } from '../select';
import type { BracketMatchup, LeagueState } from '../../core/types';
import { BracketTree, MatchupCard, StatusPill } from '../components/Broadcast';
import { MatchupMeta, Scoreboard, WinProb } from '../components/Cast';
import { GoldenToilet, Trophy } from '../components/Art';
import { PlayerHead, ProLogo, TeamLogo } from '../components/Media';
import { activeMatchupForTeam } from '../../core/bracket';
import { Ceremony } from '../components/Ceremony';
import { ALERT_RULES } from '../../core/alerts';

const useGo = () => { const nav = useNavigate(); return (id: string) => nav(`/matchup/${id}`); };

export function PlayoffCentral() {
  const { state } = useLeague(); const go = useGo();
  if (!state) return null;
  return (
    <div className="page">
      <h1 className="page-title display"><span className="chrome">PLAYOFF</span> <span className="redmetal">CENTRAL</span></h1>
      <p className="page-sub">Two brackets. Glory or disgrace. Each round is cumulative scoring over two NFL weeks; nothing advances until every game is final and stat corrections are reconciled.</p>
      <div className="pc-grid">
        <section className="panel gold pc-block">
          <div className="panel-head display"><span className="goldmetal">ROAD TO GLORY</span><span className="sub">WINNERS ADVANCE</span></div>
          <div className="pc-body"><Trophy size={120} /><BracketTree s={state} kind="championship" onSelect={go} /></div>
          <Link to="/glory" className="pc-more">Open Road to Glory →</Link>
        </section>
        <section className="panel red pc-block">
          <div className="panel-head display"><span className="redmetal">ROAD TO THE THRONE</span><span className="sub">LOSERS ADVANCE</span></div>
          <div className="pc-body"><GoldenToilet size={120} /><BracketTree s={state} kind="toilet" onSelect={go} /></div>
          <Link to="/throne" className="pc-more">Open Road to the Throne →</Link>
        </section>
      </div>
      <RoundStatus s={state} />
    </div>
  );
}

function RoundStatus({ s }: { s: LeagueState }) {
  return (
    <section className="panel round-status">
      <div className="panel-head display"><span className="chrome">POSTSEASON STATUS</span></div>
      <table className="standings">
        <thead><tr><th className="l">Matchup</th><th>Weeks</th><th>Status</th><th className="l">Result</th></tr></thead>
        <tbody>{s.bracket.matchups.map((m) => (
          <tr key={m.id}><td className="l">{m.label}</td><td>{m.scoringPeriods.join(', ')}</td><td><StatusPill m={m} s={s} /></td>
            <td className="l">{m.winnerId ? `${team(s, m.winnerId)?.name} def. ${team(s, m.loserId)?.name}${m.bracket === 'toilet' && m.round === 1 ? ` — ${team(s, m.loserId)?.name} advances to the Toilet Bowl final` : ''}` : m.sides[0] && m.sides[1] ? `${team(s, m.sides[0].teamId)?.name} vs ${team(s, m.sides[1].teamId)?.name}` : `${m.sources[0]} vs ${m.sources[1]}`}{m.note ? ` (${m.note})` : ''}</td></tr>
        ))}</tbody>
      </table>
    </section>
  );
}

function MatchupFeature({ s, m }: { s: LeagueState; m: BracketMatchup }) {
  const go = useGo();
  return (
    <section className={`panel ${m.bracket === 'toilet' ? 'red' : 'gold'} feature`} onClick={() => go(m.id)}>
      <div className="panel-head display"><span>{m.label.toUpperCase()}</span><span className="sub"><StatusPill m={m} s={s} /></span></div>
      {m.sides[0] && m.sides[1] ? <><Scoreboard s={s} m={m} /><WinProb s={s} m={m} /><MatchupMeta s={s} m={m} /></> : <div className="pad dim">{m.sources[0]} vs {m.sources[1]} — decided when round 1 is official.</div>}
    </section>
  );
}

export function RoadToGlory() {
  const { state } = useLeague(); const go = useGo();
  if (!state) return null;
  const ms = state.bracket.matchups.filter((m) => m.bracket !== 'toilet');
  return (
    <div className="page glory">
      <div className="road-hero gold"><Trophy size={150} /><div><h1 className="display goldmetal">ROAD TO GLORY</h1><p>Four teams. Two rounds. One champion. Winners advance on cumulative two-week scoring.</p></div></div>
      <section className="panel gold pad"><BracketTree s={state} kind="championship" onSelect={go} /></section>
      <div className="feature-grid">{ms.map((m) => <MatchupFeature key={m.id} s={state} m={m} />)}</div>
      <Link to="/ceremony/champion" className="tab on cer-link">{state.bracket.champion ? 'Replay the championship ceremony' : 'Championship ceremony (unlocks when decided)'}</Link>
    </div>
  );
}

const THRONE_LINES = [
  'Unlike a normal bracket, losing is how you climb here.',
  'Round 1 winners escape. Round 1 losers get a two-week audition for the throne.',
  'In the final, the LOWER cumulative score is crowned. Choose your bench wisely.',
];
export function RoadToThrone() {
  const { state } = useLeague(); const go = useGo();
  if (!state) return null;
  const ms = state.bracket.matchups.filter((m) => m.bracket === 'toilet');
  const scenarios = ms.filter((m) => m.round === 1 && m.status === 'live' && m.sides[0] && m.sides[1]).map((m) => {
    const trail = m.sides[0]!.total < m.sides[1]!.total ? m.sides[0]! : m.sides[1]!;
    return `${team(state, trail.teamId)?.name} trails by ${fmt(m.margin)} — if it holds, they advance to the Toilet Bowl Championship.`;
  });
  return (
    <div className="page throne">
      <div className="road-hero red"><GoldenToilet size={150} /><div><h1 className="display redmetal">ROAD TO THE THRONE</h1>{THRONE_LINES.map((l) => <p key={l}>{l}</p>)}</div></div>
      <section className="panel red pad"><BracketTree s={state} kind="toilet" onSelect={go} /></section>
      {scenarios.length > 0 && <section className="panel red pad"><div className="display red" style={{ fontSize: 22 }}>ELIMINATION SCENARIOS</div>{scenarios.map((x) => <p key={x}>{x}</p>)}</section>}
      <div className="feature-grid">{ms.map((m) => <MatchupFeature key={m.id} s={state} m={m} />)}</div>
      <Link to="/ceremony/toilet" className="tab on cer-link red">{state.bracket.toiletChampion ? 'Replay the Toilet Bowl ceremony' : 'Toilet Bowl ceremony (unlocks when decided)'}</Link>
    </div>
  );
}

export function Matchups() {
  const { state } = useLeague(); const go = useGo();
  if (!state) return null;
  const rounds = [1, 2].map((r) => state.bracket.matchups.filter((m) => m.round === r));
  return (
    <div className="page">
      <h1 className="page-title display"><span className="chrome">GAME</span> <span className="redmetal">CENTER</span></h1>
      {rounds.map((list, i) => (
        <section key={i}>
          <h2 className="display section-title">{i === 0 ? 'ROUND 1 · NFL WEEKS 14–15' : 'ROUND 2 · NFL WEEKS 16–17'}</h2>
          <div className="redzone-grid wide">{list.map((m) => m.sides[0] && m.sides[1] ? <MatchupCard key={m.id} s={state} m={m} onSelect={go} /> : (
            <div key={m.id} className={`panel ${m.bracket === 'toilet' ? 'red' : 'gold'} pad`}><b className="display">{m.label}</b><div className="dim">{m.sources[0]} vs {m.sources[1]}</div></div>))}</div>
        </section>
      ))}
    </div>
  );
}

export function Teams() {
  const { state } = useLeague();
  if (!state) return null;
  return (
    <div className="page">
      <h1 className="page-title display"><span className="chrome">TEAM</span> <span className="redmetal">HEADQUARTERS</span></h1>
      <div className="team-grid">
        {[...state.teams].sort((a, b) => a.seed - b.seed).map((t) => (
          <Link key={t.id} to={`/teams/${t.id}`} className={`panel ${t.seed <= 4 ? 'gold' : 'red'} team-tile`}>
            <TeamLogo team={t} size={72} />
            <div><div className="display tt-name">{t.name}</div><div className="dim">{t.owner} · #{t.seed} seed · {recordText(t)}</div><div className="tt-bracket">{t.seed <= 4 ? 'Road to Glory' : 'Road to the Throne'}</div></div>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function TeamHQ() {
  const { state } = useLeague(); const { id } = useParams(); const go = useGo();
  if (!state) return null;
  const t = team(state, Number(id));
  if (!t) return <div className="page">Team not found.</div>;
  const weeks = state.regularSeason.filter((g) => g.homeId === t.id || g.awayId === t.id).sort((a, b) => a.period - b.period)
    .map((g) => { const home = g.homeId === t.id; const pf = home ? g.homePoints : g.awayPoints; const pa = home ? g.awayPoints : g.homePoints; return { week: g.period, pf, pa, opp: home ? g.awayId : g.homeId, w: pf > pa }; });
  const post = Object.keys(state.periods).map(Number).sort((a, b) => a - b).map((sp) => ({ sp, total: state.periods[String(sp)]?.[String(t.id)] }));
  const cur = activeMatchupForTeam(state.bracket, t.id);
  const sp = state.currentScoringPeriod;
  const ps = players(state, t.id, Math.max(...Object.keys(state.periods).map(Number).filter((x) => x <= sp), 14));
  const best = weeks.length ? weeks.reduce((m, w) => (w.pf > m.pf ? w : m)) : null;
  const worst = weeks.length ? weeks.reduce((m, w) => (w.pf < m.pf ? w : m)) : null;
  const max = Math.max(...weeks.map((w) => w.pf), 1);
  const status = cur ? (cur.bracket === 'toilet' ? (cur.round === 2 ? 'In the Toilet Bowl Championship' : 'Fighting to escape the Toilet Bowl') : cur.round === 2 ? 'Playing for the championship' : 'Championship semifinal') : '';
  return (
    <div className="page team-hq">
      <div className={`panel ${t.seed <= 4 ? 'gold' : 'red'} hq-head`}>
        <TeamLogo team={t} size={110} ring={t.seed <= 4 ? 'gold' : 'red'} />
        <div><h1 className="display chrome">{t.name}</h1><div className="hq-meta">{t.owner} · #{t.seed} seed · {recordText(t)} · PF {fmt(t.record.pointsFor)} · PA {fmt(t.record.pointsAgainst)}</div><div className={`hq-status ${t.seed <= 4 ? 'gold' : 'red'}`}>{status}</div></div>
        {cur && <button className="tab on" onClick={() => go(cur.id)}>Current matchup →</button>}
      </div>
      <div className="hq-grid">
        <section className="panel">
          <div className="panel-head display"><span className="chrome">CURRENT ROSTER</span><span className="sub">ESPN · NFL WEEK {ps.length ? Math.min(sp, 17) : '—'}</span></div>
          <table className="rtable hq-roster"><tbody>
            {[...starters(ps), ...bench(ps)].map((p) => (
              <tr key={p.playerId} className={['BE', 'IR'].includes(p.slot) ? 'benchrow' : ''}><td className="rpos">{p.slot === 'BE' ? 'BN' : p.slot}</td><td><PlayerHead playerId={p.playerId} position={p.position} proTeamId={p.proTeamId} name={p.name} size={30} /></td><td><ProLogo proTeamId={p.proTeamId} size={20} /></td><td className="rname"><div className="rn">{p.name}</div><div className="rg">{p.position} · {p.proTeam}{p.injuryStatus && !['ACTIVE', 'NORMAL'].includes(p.injuryStatus) ? ` · ${p.injuryStatus}` : ''}</div></td><td className="rpts num">{fmt(p.points)}<div className="rproj">{p.projected != null ? `proj ${fmt(p.projected, 1)}` : ''}</div></td></tr>
            ))}
          </tbody></table>
        </section>
        <section className="panel">
          <div className="panel-head display"><span className="chrome">WEEKLY SCORING</span><span className="sub">2026 REGULAR SEASON (ESPN)</span></div>
          <div className="bars">{weeks.map((w) => (
            <div key={w.week} className="bar-row"><span className="dim">W{w.week}</span><div className="bar"><i className={w.w ? 'win' : 'loss'} style={{ width: `${(w.pf / max) * 100}%` }} /></div><span className="num">{fmt(w.pf)}</span><span className={w.w ? 'pos' : 'neg'}>{w.w ? 'W' : 'L'}</span><span className="dim small">vs {shortName(team(state, w.opp)?.name ?? '')}</span></div>
          ))}</div>
          {post.some((p) => p.total) && <div className="pad">{post.filter((p) => p.total).map((p) => <div key={p.sp}>Postseason NFL week {p.sp}: <b className="num">{fmt(p.total!.officialTotal ?? p.total!.computedTotal)}</b></div>)}</div>}
          <div className="hq-best pad">{best && <div>Best week: <b className="pos">W{best.week} · {fmt(best.pf)}</b></div>}{worst && <div>Worst week: <b className="neg">W{worst.week} · {fmt(worst.pf)}</b></div>}<div className="dim small">Historical seasons ({state.league.season - 5}–{state.league.season - 1}) are not yet imported; nothing is shown rather than guessed.</div></div>
        </section>
      </div>
    </div>
  );
}

type SortKey = 'seed' | 'name' | 'wins' | 'pf' | 'pa' | 'diff' | 'avg' | 'high' | 'low';
export function Standings() {
  const { state } = useLeague();
  const [key, setKey] = useState<SortKey>('seed');
  const [dir, setDir] = useState<1 | -1>(1);
  const rows = useMemo(() => {
    if (!state) return [];
    return state.teams.map((t) => {
      const games = state.regularSeason.filter((g) => g.homeId === t.id || g.awayId === t.id).map((g) => (g.homeId === t.id ? g.homePoints : g.awayPoints));
      const last3 = state.regularSeason.filter((g) => g.homeId === t.id || g.awayId === t.id).sort((a, b) => b.period - a.period).slice(0, 3).map((g) => (g.homeId === t.id ? g.homePoints : g.awayPoints));
      return { t, seed: t.seed, name: t.name, wins: t.record.wins, pf: t.record.pointsFor, pa: t.record.pointsAgainst, diff: t.record.pointsFor - t.record.pointsAgainst,
        avg: games.length ? games.reduce((a, b) => a + b, 0) / games.length : 0, high: Math.max(...games, 0), low: games.length ? Math.min(...games) : 0, trend: last3.length ? last3.reduce((a, b) => a + b, 0) / last3.length : 0 };
    });
  }, [state]);
  if (!state) return null;
  const sorted = [...rows].sort((a, b) => { const x = a[key], y = b[key]; return (typeof x === 'string' ? x.localeCompare(String(y)) : (x as number) - (y as number)) * dir; });
  const th = (k: SortKey, l: string) => <th onClick={() => { if (key === k) setDir((d) => (d === 1 ? -1 : 1)); else { setKey(k); setDir(k === 'seed' || k === 'name' || k === 'pa' ? 1 : -1); } }} className={`sortable ${key === k ? 'on' : ''}`} aria-sort={key === k ? (dir === 1 ? 'ascending' : 'descending') : 'none'}>{l}{key === k ? (dir === 1 ? ' ▲' : ' ▼') : ''}</th>;
  return (
    <div className="page">
      <h1 className="page-title display"><span className="chrome">STANDINGS &amp;</span> <span className="redmetal">STATISTICS</span></h1>
      <section className="panel">
        <table className="standings big">
          <thead><tr>{th('seed', 'Seed')}{th('name', 'Team')}{th('wins', 'W-L')}{th('pf', 'PF')}{th('pa', 'PA')}{th('diff', 'Diff')}{th('avg', 'Avg')}{th('high', 'High')}{th('low', 'Low')}<th>Last 3 avg</th></tr></thead>
          <tbody>{sorted.map((r) => (
            <tr key={r.t.id}><td className={r.seed <= 4 ? 'gold' : 'red'}>{r.seed}</td><td className="l"><Link to={`/teams/${r.t.id}`} className="st-team"><TeamLogo team={r.t} size={22} />{r.name}</Link></td><td>{recordText(r.t)}</td>
              <td className="num">{fmt(r.pf)}</td><td className="num">{fmt(r.pa)}</td><td className={`num ${r.diff >= 0 ? 'pos' : 'neg'}`}>{r.diff >= 0 ? '+' : ''}{fmt(r.diff)}</td><td className="num">{fmt(r.avg)}</td><td className="num">{fmt(r.high)}</td><td className="num">{fmt(r.low)}</td>
              <td className={`num ${r.trend >= r.avg ? 'pos' : 'neg'}`}>{fmt(r.trend)} {r.trend >= r.avg ? '▲' : '▼'}</td></tr>
          ))}</tbody>
        </table>
        <div className="pad dim small">Source: ESPN league schedule results, 2026 regular season (weeks 1–13). Seeds reflect the postseason bracket.</div>
      </section>
    </div>
  );
}

export function Awards() {
  const { state } = useLeague();
  const [showRules, setShowRules] = useState(false);
  if (!state) return null;
  return (
    <div className="page">
      <h1 className="page-title display"><span className="goldmetal">LEAGUE</span> <span className="chrome">AWARDS</span></h1>
      <div className="award-grid">
        {state.awards.map((a) => (
          <section key={a.id} className={`panel ${['toilet-watch', 'biggest-choke', 'bench-regret'].includes(a.id) ? 'red' : 'gold'} award`}>
            <div className="aw-title display">{a.title}</div>
            {a.teamId && <TeamLogo team={team(state, a.teamId)} size={48} />}
            <div className="aw-value num">{a.value ?? '—'}</div>
            <div className="aw-detail">{a.detail ?? 'Not yet awarded'}</div>
            <div className="aw-desc dim">{a.description}</div>
          </section>
        ))}
      </div>
      <button className="tab" onClick={() => setShowRules((v) => !v)}>{showRules ? 'Hide' : 'Show'} broadcast alert rules</button>
      {showRules && <section className="panel pad"><table className="standings"><tbody>{Object.entries(ALERT_RULES).map(([k, v]) => <tr key={k}><td className="l"><b>{v.title}</b></td><td className="l dim">{v.criteria}</td></tr>)}</tbody></table></section>}
    </div>
  );
}

export function History() {
  const { state } = useLeague();
  if (!state) return null;
  const empty = (what: string) => <div className="pad dim">No verified {what} records yet. Past champions can be added by the commissioner (Admin → History); nothing is invented.</div>;
  return (
    <div className="page">
      <h1 className="page-title display"><span className="chrome">LEAGUE</span> <span className="redmetal">HISTORY</span></h1>
      <div className="pc-grid">
        <section className="panel gold">
          <div className="panel-head display"><span className="goldmetal">HALL OF FAME</span><span className="sub">LEAGUE CHAMPIONS</span></div>
          <div className="pad center"><Trophy size={110} /></div>
          {state.history.hallOfFame.length ? state.history.hallOfFame.map((h, i) => <div key={i} className="hof-row"><b className="display gold">{h.season}</b><span>{h.teamName}</span><span className="dim">{h.owner}</span><span className="num">{h.score ?? ''}</span>{h.note && <span className="pill sim">{h.note}</span>}</div>) : empty('champion')}
        </section>
        <section className="panel red">
          <div className="panel-head display"><span className="redmetal">HALL OF SHAME</span><span className="sub">TOILET BOWL CHAMPIONS</span></div>
          <div className="pad center"><GoldenToilet size={110} /></div>
          {state.history.hallOfShame.length ? state.history.hallOfShame.map((h, i) => <div key={i} className="hof-row"><b className="display red">{h.season}</b><span>{h.teamName}</span><span className="dim">{h.owner}</span><span className="num">{h.score ?? ''}</span>{h.note && <span className="pill sim">{h.note}</span>}</div>) : empty('Toilet Bowl')}
        </section>
      </div>
    </div>
  );
}

export function CeremonyPage() {
  const { state } = useLeague(); const { kind } = useParams();
  if (!state) return null;
  return <Ceremony s={state} kind={kind === 'toilet' ? 'toilet' : 'champion'} />;
}

export function RedZonePage() {
  const { state } = useLeague(); const go = useGo();
  if (!state) return null;
  return (
    <div className="page">
      <h1 className="page-title display"><span className="chrome">LEAGUE</span> <span className="redmetal">REDZONE</span></h1>
      <div className="redzone-grid wide">{activeMatchups(state).map((m) => <MatchupCard key={m.id} s={state} m={m} onSelect={go} />)}</div>
      <p className="dim"><a href={`/tv${window.location.search}`} target="_blank" rel="opener" className="gold">Open TV mode in a new window →</a> for a fullscreen auto-rotating broadcast.</p>
    </div>
  );
}
