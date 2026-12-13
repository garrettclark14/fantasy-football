import { Link } from 'react-router-dom';
import { useMemo } from 'react';
import type { BracketMatchup, LeagueState, ScoringEvent, BroadcastAlert } from '../../core/types';
import { bracketTone, eventDescription, fmt, gameFor, gameStatus, isRecent, recordText, shortName, signed, team } from '../select';
import { GoldenToilet, Icon, Trophy } from './Art';
import { PlayerHead, ProLogo, TeamLogo } from './Media';

export function StatusPill({ m, s }: { m: BracketMatchup; s: LeagueState }) {
  const sim = s.mode === 'simulation';
  if (m.status === 'live') {
    // Only flash LIVE while NFL games are actually being played; otherwise the round is simply underway.
    const playing = Object.values(s.nfl).some((g) => m.scoringPeriods.includes(g.week) && g.state === 'in');
    if (!sim && !playing) return <span className="pill prov" title="Round underway; no NFL games in progress right now">IN PROGRESS</span>;
    return <span className={`pill ${sim ? 'sim' : 'live'}`}>{sim ? 'SIM LIVE' : 'LIVE'}</span>;
  }
  if (m.status === 'final') return <span className="pill final">FINAL</span>;
  if (m.status === 'provisional') return <span className="pill prov" title="All games final; waiting for stat corrections / commissioner">PROVISIONAL</span>;
  if (m.status === 'tie-review') return <span className="pill stale">TIE · REVIEW</span>;
  if (m.status === 'upcoming') return <span className="pill upcoming">UPCOMING</span>;
  return <span className="pill upcoming">TBD</span>;
}

function liveClock(s: LeagueState, m: BracketMatchup): string {
  // latest NFL game clock among this matchup's starters' games in progress
  const sp = m.scoringPeriods.filter((p) => p <= s.currentScoringPeriod).pop();
  if (sp == null) return '';
  const games = Object.values(s.nfl).filter((g) => g.week === sp && g.state === 'in');
  if (!games.length) return `WEEK ${sp}`;
  const g = games.sort((a, b) => a.progress - b.progress)[0];
  return g.estimated ? `${games.length} NFL LIVE` : `Q${g.quarter} ${g.clock}`;
}

/** League RedZone matchup card (concept 01 center panel). */
export function MatchupCard({ s, m, selected, onSelect, flash }: { s: LeagueState; m: BracketMatchup; selected?: boolean; onSelect?: (id: string) => void; flash?: boolean }) {
  const tone = bracketTone(m);
  const [a, b] = m.sides;
  const last = s.lastScorer.byMatchup[m.id];
  const label = m.bracket === 'kicker' ? 'KICKER BOWL · 5TH PLACE' : m.bracket === 'third' ? 'THIRD PLACE' : tone === 'red' ? 'TOILET BOWL BRACKET' : 'CHAMPIONSHIP BRACKET';
  const side = (x: typeof a, align: 'l' | 'r') => {
    if (!x) return null;
    const t = team(s, x.teamId);
    const leading = m.leaderId === x.teamId;
    const max = Math.max(a?.projected ?? 0, b?.projected ?? 0, a?.total ?? 0, b?.total ?? 0, 1);
    return (
      <div className={`mc-side ${align} ${leading ? 'leading' : ''}`}>
        <div className="mc-team">
          {align === 'l' && <TeamLogo team={t} size={50} />}
          <div className="mc-name">
            <div className="mc-tname"><span className="seed">({x.seed})</span> {t?.name}</div>
            <div className="mc-rec">{recordText(t)}</div>
          </div>
          {align === 'r' && <TeamLogo team={t} size={50} />}
        </div>
        <div className="mc-score num">
          {align === 'r' && leading && <span className="lead-arrow">▶</span>}
          <span key={x.total} className="score-bump">{fmt(x.total)}</span>
          {align === 'l' && leading && <span className="lead-arrow l">◀</span>}
        </div>
        <div className="mc-bar"><i style={{ width: `${Math.min(100, (x.total / max) * 100)}%` }} className={leading ? 'lead' : ''} /></div>
        <div className="mc-proj">Proj: {fmt(x.projected)} · {x.playersRemaining} left</div>
      </div>
    );
  };
  return (
    <article className={`panel mcard ${tone} ${selected ? 'selected' : ''} ${flash ? 'flash-gold' : ''}`} onClick={() => onSelect?.(m.id)} tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onSelect?.(m.id); }} aria-label={`${label}: ${team(s, a?.teamId)?.name} vs ${team(s, b?.teamId)?.name}`} data-testid={`mcard-${m.id}`}>
      <header className="mc-head">
        <span className={`mc-label ${tone}`}>{label}</span>
        <span className="mc-status"><StatusPill m={m} s={s} /> <span className="mc-clock">{m.status === 'live' ? liveClock(s, m) : `WK ${m.scoringPeriods.join('–')}`}</span></span>
      </header>
      <div className="mc-body">{side(a, 'l')}{side(b, 'r')}</div>
      <div className="mc-weeks">
        {m.scoringPeriods.map((p) => <span key={p}>WK{p}: <b>{fmt(a?.byPeriod[String(p)] ?? 0)}</b> – <b>{fmt(b?.byPeriod[String(p)] ?? 0)}</b></span>)}
        <span className="mc-margin">Margin <b className="gold">{fmt(m.margin)}</b></span>
      </div>
      <footer className={`mc-last ${last && isRecent(last.detectedAt, 30000) ? 'flash-green' : ''}`}>
        {last ? (
          <>
            <ProLogo proTeamId={last.proTeamId} size={24} />
            <span className="ml-label">LAST SCORER:</span>
            <span className="ml-name">{shortName(last.playerName)} ({last.position})</span>
            <span className="ml-pts pos num">{signed(last.delta)} pts</span>
          </>
        ) : <span className="dim">No scoring yet this round</span>}
      </footer>
    </article>
  );
}

function BracketSlot({ s, m, idx }: { s: LeagueState; m: BracketMatchup; idx: 0 | 1 }) {
  const x = m.sides[idx];
  const t = team(s, x?.teamId);
  const won = m.winnerId != null && m.winnerId === x?.teamId;
  const lost = m.loserId != null && m.loserId === x?.teamId;
  return (
    <div className={`bslot ${won ? 'won' : ''} ${lost ? 'lost' : ''} ${m.leaderId === x?.teamId && m.status === 'live' ? 'leading' : ''}`}>
      {x ? <><TeamLogo team={t} size={24} /><span className="bs-seed">({x.seed})</span><span className="bs-name">{t?.name}</span><span className="bs-score num">{x.total ? fmt(x.total) : ''}</span></>
        : <span className="bs-tbd">{m.sources[idx]}</span>}
    </div>
  );
}

/** Interactive bracket: semis -> final, both brackets. Clicking a matchup opens it. */
export function BracketTree({ s, kind, onSelect, compact }: { s: LeagueState; kind: 'championship' | 'toilet'; onSelect?: (id: string) => void; compact?: boolean }) {
  const ms = s.bracket.matchups.filter((m) => m.bracket === kind);
  const r1 = ms.filter((m) => m.round === 1);
  const f = ms.find((m) => m.round === 2)!;
  const extra = s.bracket.matchups.find((m) => m.id === (kind === 'championship' ? 'CH-3' : 'KB-F'));
  const champ = kind === 'championship' ? s.bracket.champion : s.bracket.toiletChampion;
  return (
    <div className={`btree ${kind} ${compact ? 'compact' : ''}`}>
      <div className="bt-col">
        {r1.map((m) => (
          <button key={m.id} className={`bmatch ${m.status}`} onClick={() => onSelect?.(m.id)} aria-label={`Open ${m.label}`}>
            <BracketSlot s={s} m={m} idx={0} /><BracketSlot s={s} m={m} idx={1} />
          </button>
        ))}
      </div>
      <div className="bt-lines" aria-hidden="true"><i /><i /></div>
      <div className="bt-col final">
        <button className={`bmatch ${f.status}`} onClick={() => onSelect?.(f.id)} aria-label={`Open ${f.label}`}>
          <BracketSlot s={s} m={f} idx={0} /><BracketSlot s={s} m={f} idx={1} />
        </button>
        {champ != null && <div className={`bt-champ ${kind}`}>{kind === 'championship' ? 'CHAMPION' : 'TOILET CHAMP'}: <b>{team(s, champ)?.name}</b></div>}
        {extra && (
          <>
            <div className="bt-extra-label display">{kind === 'championship' ? '3RD PLACE' : 'KICKER BOWL · 5TH'}</div>
            <button className={`bmatch extra ${extra.status}`} onClick={() => onSelect?.(extra.id)} aria-label={`Open ${extra.label}`}>
              <BracketSlot s={s} m={extra} idx={0} /><BracketSlot s={s} m={extra} idx={1} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function BracketsPanel({ s, onSelect }: { s: LeagueState; onSelect?: (id: string) => void }) {
  return (
    <section className="panel brackets-panel">
      <div className="panel-head display"><span className="chrome">PLAYOFF BRACKETS</span></div>
      <div className="bp-block gold">
        <div className="bp-title display goldmetal">CHAMPIONSHIP BRACKET</div>
        <div className="bp-row"><div className="bp-art"><Trophy size={74} /></div><BracketTree s={s} kind="championship" onSelect={onSelect} compact /></div>
      </div>
      <div className="bp-block red">
        <div className="bp-title display redmetal">TOILET BOWL BRACKET</div>
        <div className="bp-row"><div className="bp-art"><GoldenToilet size={74} /></div><BracketTree s={s} kind="toilet" onSelect={onSelect} compact /></div>
      </div>
    </section>
  );
}

export function StandingsTable({ s, compact }: { s: LeagueState; compact?: boolean }) {
  const rows = [...s.teams].sort((a, b) => a.seed - b.seed);
  return (
    <section className="panel standings-panel">
      <div className="panel-head display"><span className="chrome">LEAGUE STANDINGS</span><span className="sub">REGULAR SEASON</span></div>
      <table className="standings">
        <thead><tr><th>#</th><th className="l">TEAM</th><th>REC</th><th>PF</th>{!compact && <th>PA</th>}</tr></thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id}>
              <td className={t.seed <= 4 ? 'gold' : 'red'}>{t.seed}</td>
              <td className="l"><Link to={`/teams/${t.id}`} className="st-team"><TeamLogo team={t} size={20} /><span>{t.name}</span></Link></td>
              <td>{recordText(t)}</td><td className="num">{fmt(t.record.pointsFor)}</td>{!compact && <td className="num">{fmt(t.record.pointsAgainst)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function BiggestPlay({ s, variant = 'wide' }: { s: LeagueState; variant?: 'wide' | 'mobile' }) {
  const bp = s.biggestPlay.starter;
  const e = bp?.event;
  const t = team(s, e?.teamId);
  return (
    <section className={`panel gold biggest ${variant}`} data-testid="biggest-play">
      <div className="bg-title display"><Icon name="bolt" size={26} className="gold" /><span className="goldmetal">{bp?.label === 'scoring-update' ? 'BIGGEST SCORING UPDATE' : 'BIGGEST PLAY OF THE DAY'}</span></div>
      {e ? (
        <div className="bg-body">
          <PlayerHead playerId={e.playerId} position={e.position} proTeamId={e.proTeamId} name={e.playerName} size={variant === 'mobile' ? 64 : 78} />
          <div className="bg-text">
            <div className="bg-name display">{e.playerName} ({e.position})</div>
            <div className="bg-team">{t?.name}</div>
            <div className="bg-desc">{bp!.label === 'verified-play' ? e.play?.typeText : 'Scoring change (play not verified)'}{e.clock ? ` · ${e.clock}` : ''}</div>
          </div>
          <ProLogo proTeamId={e.proTeamId} size={42} />
          <div className="bg-pts"><div className="num pos">{signed(e.delta)}</div><div className="bg-unit">FANTASY PTS</div></div>
        </div>
      ) : <div className="bg-empty">No qualifying plays yet today. Day boundary: midnight ET. Starters only{s.biggestPlay.bench ? '' : ''}.</div>}
      {s.biggestPlay.bench && variant === 'wide' && (
        <div className="bg-bench">Bench award: <b>{s.biggestPlay.bench.event.playerName}</b> {signed(s.biggestPlay.bench.event.delta)} ({team(s, s.biggestPlay.bench.event.teamId)?.name})</div>
      )}
    </section>
  );
}

const ALERT_ICON: Record<string, { icon: string; cls: string; label: string }> = {
  LEAD_CHANGE: { icon: 'up', cls: 'green', label: 'LEAD CHANGE' }, HEATING_UP: { icon: 'fire', cls: 'orange', label: 'HEATING UP' },
  TOUCHDOWN: { icon: 'target', cls: 'red', label: 'TOUCHDOWN' }, TOILET_WATCH: { icon: 'warn', cls: 'red', label: 'TOILET WATCH' },
  BENCH_REGRET: { icon: 'skull', cls: 'red', label: 'BENCH REGRET' }, UPSET_ALERT: { icon: 'bolt', cls: 'gold', label: 'UPSET ALERT' },
  NAIL_BITER: { icon: 'warn', cls: 'gold', label: 'NAIL-BITER' }, CHOKE_ALERT: { icon: 'down', cls: 'red', label: 'CHOKE ALERT' },
  COMEBACK_ALERT: { icon: 'up', cls: 'green', label: 'COMEBACK' }, BIGGEST_PLAY: { icon: 'bolt', cls: 'gold', label: 'BIGGEST PLAY' },
  MATCHUP_FINAL: { icon: 'shield', cls: 'steel', label: 'FINAL' }, ADVANCEMENT_CLINCHED: { icon: 'trophy', cls: 'gold', label: 'ADVANCES' },
  SAFE_FROM_TOILET: { icon: 'shield', cls: 'green', label: 'SAFE' }, TOILET_BOWL_CHAMPION: { icon: 'trophy', cls: 'red', label: 'TOILET CHAMP' },
  LEAGUE_CHAMPION: { icon: 'trophy', cls: 'gold', label: 'CHAMPION' },
};
export function alertMeta(a: BroadcastAlert) { return ALERT_ICON[a.type] ?? { icon: 'bolt', cls: 'gold', label: a.title }; }

export function Highlights({ s, limit = 5, title = 'LEAGUE HIGHLIGHTS' }: { s: LeagueState; limit?: number; title?: string }) {
  const items = s.alerts.slice(0, limit);
  return (
    <section className="panel gold highlights">
      <div className="panel-head display"><Icon name="trophy" size={22} className="gold" /><span className="chrome">{title}</span></div>
      <ul className="hl-list">
        {items.length === 0 && <li className="dim">Highlights appear here as games unfold. Every alert has a defined trigger (see Awards → Alert rules).</li>}
        {items.map((a) => { const m = alertMeta(a); return (
          <li key={a.id}><Icon name={m.icon} size={16} className={`hl-ic ${m.cls}`} /><b className={`hl-lab ${m.cls}`}>{m.label}:</b><span className="hl-msg">{a.message}</span></li>
        ); })}
      </ul>
    </section>
  );
}

export function LastScorerPanel({ s, e, title = 'LAST SCORER' }: { s: LeagueState; e?: ScoringEvent; title?: string }) {
  return (
    <section className="panel gold last-scorer">
      <div className="panel-head display"><span className="chrome">{title}</span></div>
      {e ? (
        <div className="ls-body">
          <ProLogo proTeamId={e.proTeamId} size={56} />
          <PlayerHead playerId={e.playerId} position={e.position} proTeamId={e.proTeamId} name={e.playerName} size={64} />
          <div className="ls-text">
            <div className="ls-name display">{e.playerName} ({e.position})</div>
            <div className="ls-desc">{eventDescription(e)}{e.clock ? ` | ${e.clock}` : ''}</div>
            <div className="ls-team dim">{team(s, e.teamId)?.name}</div>
          </div>
          <div className="ls-pts num pos">{signed(e.delta)} pts</div>
        </div>
      ) : <div className="bg-empty">Waiting for the first score.</div>}
    </section>
  );
}

/** Horizontal live activity feed (concept 01 bottom). */
export function ActivityTicker({ s }: { s: LeagueState }) {
  const items = useMemo(() => s.events.filter((e) => e.starter && Math.abs(e.delta) >= 0.5).slice(0, 16), [s.events]);
  return (
    <section className="ticker" aria-label="Live activity feed">
      <div className="tk-label display"><Icon name="redzone" size={26} className="red" /><span className="redmetal">LIVE ACTIVITY FEED</span></div>
      <div className="tk-track">
        <div className={`tk-items ${items.length > 4 ? 'scrolling' : ''}`}>
          {(items.length > 4 ? [...items, ...items] : items).map((e, i) => (
            <div key={`${e.id}-${i}`} className="tk-item">
              <ProLogo proTeamId={e.proTeamId} size={34} />
              <div className="tk-text">
                <div className="tk-clock">{e.clock ?? (e.kind === 'correction' ? 'Stat correction' : 'Update')}</div>
                <div className="tk-name">{shortName(e.playerName)} ({e.proTeam})</div>
                <div className="tk-desc">{eventDescription(e)}</div>
              </div>
              <div className={`tk-pts num ${e.delta >= 0 ? 'pos' : 'neg'}`}>{signed(e.delta)}</div>
            </div>
          ))}
          {items.length === 0 && <div className="tk-empty dim">No scoring events yet. Plays will stream here during NFL games.</div>}
        </div>
      </div>
    </section>
  );
}

export function GameChip({ s, sp, proTeamId, proTeam }: { s: LeagueState; sp: number; proTeamId: number; proTeam: string }) {
  const g = gameFor(s, sp, proTeamId);
  const st = gameStatus(g);
  return <span className={`gchip ${st.state}`}>{st.text || proTeam}</span>;
}
