/**
 * Normalizes raw ESPN responses into our model. Pure functions so they can be unit
 * tested from captured fixtures and reused by the Node server and the Worker.
 */
import type { NflGame, NflPlay, PlayerLine, ScoringRules, Team, TeamPeriod } from './types';
import { POSITION_BY_ID, PRO_TEAMS, SLOT_BY_ID, STARTER_SLOTS } from './constants';
import { positionSlotKey, r2, scoreStats } from './scoring';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = any;

export const ESPN_LEAGUE_BASE = (season: number, leagueId: number) =>
  `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;

export function parseScoringRules(settings: Raw): ScoringRules {
  const s = settings?.scoringSettings ?? settings;
  if (!s?.scoringItems?.length) throw new Error('ESPN response missing scoringSettings.scoringItems');
  return {
    items: s.scoringItems.map((i: Raw) => ({ statId: i.statId, points: i.points, pointsOverrides: i.pointsOverrides ?? {} })),
    tieRule: s.matchupTieRule ?? 'NONE',
    playoffTieRule: s.playoffMatchupTieRule ?? 'NONE',
  };
}

export function parseTeams(league: Raw): Team[] {
  const members: Raw[] = league.members ?? [];
  if (!Array.isArray(league.teams) || league.teams.length === 0) throw new Error('ESPN response missing teams');
  return league.teams.map((t: Raw) => {
    const ownerId = t.owners?.[0] ?? t.ownerId;
    const m = members.find((x) => x.id === ownerId);
    const first = (m?.firstName ?? '').trim();
    const last = (m?.lastName ?? '').trim();
    const rec = t.record?.overall ?? t.record ?? {};
    return {
      id: t.id,
      name: String(t.name ?? `${t.location ?? ''} ${t.nickname ?? ''}`).trim(),
      abbrev: t.abbrev ?? '',
      logo: t.logo ?? null,
      owner: [first, last].filter(Boolean).join(' ') || 'Unknown owner',
      ownerFirst: first,
      seed: t.playoffSeed ?? 0,
      divisionId: t.divisionId ?? 0,
      record: {
        wins: rec.wins ?? 0, losses: rec.losses ?? 0, ties: rec.ties ?? 0,
        pointsFor: r2(rec.pointsFor ?? 0), pointsAgainst: r2(rec.pointsAgainst ?? 0),
        streakType: rec.streakType, streakLength: rec.streakLength,
      },
    } satisfies Team;
  });
}

export function parseRegularSeason(schedule: Raw[]) {
  return (schedule ?? [])
    .filter((m) => m.playoffTierType === 'NONE' && m.home && m.away)
    .map((m) => ({
      id: m.id, period: m.matchupPeriodId,
      homeId: m.home.teamId, homePoints: r2(m.home.totalPoints ?? 0),
      awayId: m.away.teamId, awayPoints: r2(m.away.totalPoints ?? 0),
    }));
}

/** Official per-team totals for one scoring period, from schedule pointsByScoringPeriod. */
export function officialTotals(schedule: Raw[], scoringPeriodId: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of schedule ?? []) {
    for (const side of [m.home, m.away]) {
      const v = side?.pointsByScoringPeriod?.[String(scoringPeriodId)];
      if (side && v != null) out[String(side.teamId)] = r2(v);
    }
  }
  return out;
}

function playerLineFromEntry(e: Raw, scoringPeriodId: number, rules: ScoringRules): PlayerLine {
  const p = e.playerPoolEntry?.player ?? e.player ?? {};
  const posId = p.defaultPositionId;
  const position = POSITION_BY_ID[posId] ?? 'WR';
  const stats: Raw[] = p.stats ?? [];
  const actual = stats.find((s) => s.scoringPeriodId === scoringPeriodId && s.statSourceId === 0 && s.statSplitTypeId === 1);
  const proj = stats.find((s) => s.scoringPeriodId === scoringPeriodId && s.statSourceId === 1 && s.statSplitTypeId === 1);
  const raw = actual?.stats as Record<string, number> | undefined;
  const computed = raw ? scoreStats(raw, rules.items, positionSlotKey(posId)) : 0;
  return {
    playerId: e.playerId ?? p.id,
    name: p.fullName ?? 'Unknown',
    position,
    proTeamId: p.proTeamId ?? 0,
    proTeam: PRO_TEAMS[p.proTeamId ?? 0]?.abbrev ?? 'FA',
    slot: SLOT_BY_ID[e.lineupSlotId] ?? 'BE',
    injuryStatus: p.injuryStatus ?? e.injuryStatus ?? null,
    points: computed,
    projected: proj ? r2(proj.appliedTotal ?? 0) : null,
    stats: raw ? { ...raw } : undefined,
  };
}

/**
 * Parse an mMatchup/mMatchupScore response fetched with scoringPeriodId=N into
 * TeamPeriod rows for every team that has a roster for that period.
 */
export function parseTeamPeriods(resp: Raw, scoringPeriodId: number, rules: ScoringRules): Record<string, TeamPeriod> {
  const official = officialTotals(resp.schedule ?? [], scoringPeriodId);
  const out: Record<string, TeamPeriod> = {};
  for (const m of resp.schedule ?? []) {
    for (const side of [m.home, m.away]) {
      const roster = side?.rosterForCurrentScoringPeriod;
      if (!side || !roster?.entries) continue;
      const players = roster.entries.map((e: Raw) => playerLineFromEntry(e, scoringPeriodId, rules));
      out[String(side.teamId)] = buildTeamPeriod(side.teamId, scoringPeriodId, players, official[String(side.teamId)] ?? null);
    }
  }
  // Teams on a bye in ESPN's own playoff schedule still have rosters under `teams`.
  for (const t of resp.teams ?? []) {
    if (out[String(t.id)] || !t.roster?.entries) continue;
    const players = t.roster.entries.map((e: Raw) => playerLineFromEntry(e, scoringPeriodId, rules));
    out[String(t.id)] = buildTeamPeriod(t.id, scoringPeriodId, players, official[String(t.id)] ?? null);
  }
  return out;
}

export function buildTeamPeriod(teamId: number, scoringPeriodId: number, players: PlayerLine[], officialTotal: number | null): TeamPeriod {
  const starters = players.filter((p) => STARTER_SLOTS.has(p.slot));
  const computedTotal = r2(starters.reduce((a, p) => a + p.points, 0));
  const anyProj = starters.some((p) => p.projected != null);
  const projectedTotal = anyProj ? r2(starters.reduce((a, p) => a + (p.projected ?? 0), 0)) : null;
  return { teamId, scoringPeriodId, players, officialTotal, computedTotal, projectedTotal };
}

const PERIOD_PROGRESS = (q: number, clockSec: number) => Math.min(1, Math.max(0, ((q - 1) * 900 + (900 - clockSec)) / 3600));

export function parseScoreboard(sb: Raw, week: number): NflGame[] {
  return (sb?.events ?? []).map((ev: Raw) => {
    const comp = ev.competitions?.[0] ?? {};
    const home = comp.competitors?.find((c: Raw) => c.homeAway === 'home');
    const away = comp.competitors?.find((c: Raw) => c.homeAway === 'away');
    const st = ev.status ?? comp.status ?? {};
    const state = (st.type?.state ?? 'pre') as NflGame['state'];
    const q = st.period ?? 0;
    const clockSec = st.clock ?? 0;
    return {
      id: String(ev.id), week,
      home: home?.team?.abbreviation ?? '?', away: away?.team?.abbreviation ?? '?',
      homeScore: Number(home?.score ?? 0), awayScore: Number(away?.score ?? 0),
      state, detail: st.type?.shortDetail ?? st.type?.detail ?? '', clock: st.displayClock ?? '',
      quarter: q, kickoff: ev.date,
      progress: state === 'post' ? 1 : state === 'pre' ? 0 : PERIOD_PROGRESS(Math.min(q, 4), clockSec),
      possession: comp.situation?.possession ?? null, redZone: !!comp.situation?.isRedZone,
    } satisfies NflGame;
  });
}

/**
 * Fallback NFL schedule/status from ESPN Fantasy's own pro-team schedule (view=proTeamSchedules_wl).
 * It has kickoff times and whether stats are official, but no NFL score or clock, so games are marked
 * `estimated` and the UI shows them as such. In-progress is inferred from kickoff time.
 */
export function parseProSchedule(resp: Raw, week: number, abbrevById: Record<number, string>, now: Date): NflGame[] {
  const out = new Map<string, NflGame>();
  for (const t of resp?.settings?.proTeams ?? []) {
    for (const g of t.proGamesByScoringPeriod?.[String(week)] ?? []) {
      const id = String(g.id);
      if (out.has(id)) continue;
      const kick = Number(g.date);
      const elapsed = now.getTime() - kick;
      const state: NflGame['state'] = g.statsOfficial ? 'post' : elapsed < 0 ? 'pre' : elapsed < 4.5 * 3600 * 1000 ? 'in' : 'post';
      out.set(id, {
        id, week, home: abbrevById[g.homeProTeamId] ?? '?', away: abbrevById[g.awayProTeamId] ?? '?',
        homeScore: 0, awayScore: 0, state,
        detail: state === 'in' ? 'In progress' : state === 'post' ? (g.statsOfficial ? 'Final' : 'Ending') : '',
        clock: '', quarter: 0, kickoff: new Date(kick).toISOString(),
        progress: state === 'post' ? 1 : state === 'pre' ? 0 : Math.min(0.95, elapsed / (3.2 * 3600 * 1000)),
        possession: null, redZone: false, estimated: true,
      });
    }
  }
  return [...out.values()];
}

export function parseCorePlays(resp: Raw, gameId: string): NflPlay[] {
  return (resp?.items ?? []).map((p: Raw) => ({
    id: String(p.id), gameId,
    text: p.text ?? '', typeId: String(p.type?.id ?? ''), typeText: p.type?.text ?? '',
    yards: Number(p.statYardage ?? 0), scoringPlay: !!p.scoringPlay, scoreValue: Number(p.scoreValue ?? 0),
    quarter: p.period?.number ?? 0, clock: p.clock?.displayValue ?? '', wallclock: p.wallclock ?? null,
    teamAbbrev: null,
    participants: (p.participants ?? []).map((x: Raw) => ({
      type: x.type, athleteId: String(x.athleteId ?? (x.athlete?.$ref ?? '').match(/athletes\/(-?\d+)/)?.[1] ?? ''),
    })),
  }));
}
