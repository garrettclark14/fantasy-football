/** Deterministic league awards computed only from data we actually have. */
import type { AwardEntry, LeagueState, ScoringEvent } from './types';
import { STARTER_SLOTS } from './constants';
import { r2 } from './scoring';

type S = Pick<LeagueState, 'teams' | 'periods' | 'regularSeason' | 'bracket' | 'biggestPlay' | 'events' | 'meta'>;

export function computeAwards(s: S): AwardEntry[] {
  const out: AwardEntry[] = [];
  const tname = (id: number) => s.teams.find((t) => t.id === id)?.name ?? '—';
  const periodsWithPoints = Object.keys(s.periods).map(Number)
    .filter((sp) => Object.values(s.periods[String(sp)]).some((tp) => tp.players.some((p) => p.points !== 0)))
    .sort((a, b) => b - a);
  const latest = periodsWithPoints[0];

  const bp = s.biggestPlay.starter;
  out.push({ id: 'play-of-the-day', title: 'Play of the Day', description: 'Highest-scoring verified play by a starter today',
    teamId: bp?.event.teamId ?? null, playerId: bp?.event.playerId ?? null,
    value: bp ? `+${bp.event.delta.toFixed(2)}` : null,
    detail: bp ? `${bp.event.playerName} · ${bp.event.play?.typeText ?? 'scoring update'}${bp.label === 'scoring-update' ? ' (scoring update, play not verified)' : ''}` : null });

  if (latest != null) {
    const tps = Object.values(s.periods[String(latest)]);
    let mvp: { name: string; pts: number; teamId: number; playerId: number } | null = null;
    let bench = null as { name: string; pts: number; teamId: number; playerId: number } | null;
    for (const tp of tps) for (const p of tp.players) {
      const c = { name: p.name, pts: p.points, teamId: tp.teamId, playerId: p.playerId };
      if (STARTER_SLOTS.has(p.slot)) { if (!mvp || p.points > mvp.pts) mvp = c; }
      else if (p.slot === 'BE') { if (!bench || p.points > bench.pts) bench = c; }
    }
    const totals = tps.map((tp) => ({ teamId: tp.teamId, total: tp.officialTotal ?? tp.computedTotal }));
    const hi = totals.reduce((m, t) => (t.total > m.total ? t : m), totals[0]);
    // Toilet Watch only considers teams playing in the Road to the Throne this week.
    const toiletIds = new Set(s.bracket.matchups.filter((m) => m.bracket === 'toilet' && m.scoringPeriods.includes(latest)).flatMap((m) => m.sides.map((x) => x?.teamId)).filter((x): x is number => x != null));
    const toiletTotals = totals.filter((t) => toiletIds.has(t.teamId));
    const lo = toiletTotals.length ? toiletTotals.reduce((m, t) => (t.total < m.total ? t : m), toiletTotals[0]) : null;
    out.push({ id: 'weekly-mvp', title: 'Weekly MVP', description: `Top-scoring starter, NFL week ${latest}`, teamId: mvp?.teamId ?? null, playerId: mvp?.playerId ?? null, value: mvp ? mvp.pts.toFixed(2) : null, detail: mvp?.name ?? null });
    out.push({ id: 'high-score', title: 'Highest-Scoring Team', description: `NFL week ${latest}`, teamId: hi?.teamId ?? null, playerId: null, value: hi ? hi.total.toFixed(2) : null, detail: hi ? tname(hi.teamId) : null });
    out.push({ id: 'bench-regret', title: 'Bench Regret', description: `Most points left on a bench, NFL week ${latest}`, teamId: bench?.teamId ?? null, playerId: bench?.playerId ?? null, value: bench ? bench.pts.toFixed(2) : null, detail: bench ? `${bench.name} (${tname(bench.teamId)})` : null });
    out.push({ id: 'toilet-watch', title: 'Toilet Watch', description: `Lowest score among Toilet Bowl teams, NFL week ${latest}`, teamId: lo?.teamId ?? null, playerId: null, value: lo ? lo.total.toFixed(2) : null, detail: lo ? tname(lo.teamId) : null });
  } else {
    for (const [id, title] of [['weekly-mvp', 'Weekly MVP'], ['high-score', 'Highest-Scoring Team'], ['bench-regret', 'Bench Regret'], ['toilet-watch', 'Toilet Watch']]) {
      out.push({ id, title, description: 'Awarded once postseason games produce points', teamId: null, playerId: null, value: null, detail: null });
    }
  }

  // Comeback / choke from live tracking memory (postseason)
  const mem = s.meta.alertMemory;
  let comeback: { teamId: number; v: number; m: string } | null = null;
  let choke = null as { teamId: number; v: number; m: string } | null;
  for (const m of s.bracket.matchups) {
    if (m.status !== 'final' || !m.winnerId || !m.loserId) continue;
    const trailW = Number(mem[`maxtrail:${m.id}:${m.winnerId}`] ?? 0);
    const leadL = Number(mem[`maxlead:${m.id}:${m.loserId}`] ?? 0);
    if (trailW > 0 && (!comeback || trailW > comeback.v)) comeback = { teamId: m.winnerId, v: trailW, m: m.id };
    if (leadL > 0 && (!choke || leadL > choke.v)) choke = { teamId: m.loserId, v: leadL, m: m.id };
  }
  out.push({ id: 'biggest-comeback', title: 'Biggest Comeback', description: 'Largest deficit overcome in a decided postseason matchup', teamId: comeback?.teamId ?? null, playerId: null, value: comeback ? `${comeback.v.toFixed(2)}` : null, detail: comeback ? tname(comeback.teamId) : null });
  out.push({ id: 'biggest-choke', title: 'Biggest Choke', description: 'Largest lead blown in a decided postseason matchup', teamId: choke?.teamId ?? null, playerId: null, value: choke ? `${choke.v.toFixed(2)}` : null, detail: choke ? tname(choke.teamId) : null });

  // Season-long from ESPN regular-season results
  if (s.regularSeason.length) {
    const withM = s.regularSeason.map((g) => ({ ...g, margin: r2(Math.abs(g.homePoints - g.awayPoints)) }));
    const close = withM.reduce((m, g) => (g.margin < m.margin ? g : m));
    const blow = withM.reduce((m, g) => (g.margin > m.margin ? g : m));
    const fmt = (g: typeof close) => {
      const w = g.homePoints >= g.awayPoints ? [g.homeId, g.homePoints, g.awayId, g.awayPoints] : [g.awayId, g.awayPoints, g.homeId, g.homePoints];
      return `Week ${g.period}: ${tname(w[0])} ${w[1].toFixed(2)} – ${tname(w[2])} ${w[3].toFixed(2)}`;
    };
    out.push({ id: 'closest-matchup', title: 'Closest Matchup', description: '2026 regular season', teamId: null, playerId: null, value: close.margin.toFixed(2), detail: fmt(close) });
    out.push({ id: 'biggest-blowout', title: 'Biggest Blowout', description: '2026 regular season', teamId: null, playerId: null, value: blow.margin.toFixed(2), detail: fmt(blow) });
  }
  return out;
}

export function lastScorers(events: ScoringEvent[]) {
  const byMatchup: Record<string, ScoringEvent> = {};
  const byTeam: Record<string, ScoringEvent> = {};
  for (const e of events) { // newest first
    if (!e.starter || e.delta <= 0) continue;
    if (e.matchupId && !byMatchup[e.matchupId]) byMatchup[e.matchupId] = e;
    if (!byTeam[String(e.teamId)]) byTeam[String(e.teamId)] = e;
  }
  return { byMatchup, byTeam };
}
