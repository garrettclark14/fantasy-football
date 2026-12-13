/**
 * Live ESPN ingestion. One poll = league + current-round rosters/stats + NFL
 * scoreboards + play-by-play for in-progress games, normalized into an
 * IngestSnapshot. Throws on missing/invalid data — the caller keeps the last good
 * state and marks it stale. Nothing is ever invented to fill gaps.
 */
import type { SeasonConfig } from '../core/config';
import type { IngestSnapshot } from '../core/engine';
import type { NflGame, NflPlay } from '../core/types';
import { ESPN_LEAGUE_BASE, parseCorePlays, parseProSchedule, parseRegularSeason, parseScoreboard, parseScoringRules, parseTeamPeriods, parseTeams } from '../core/espn';
import { PRO_TEAM_ID_BY_ABBREV, PRO_TEAMS } from '../core/constants';
import { EspnClient } from './espnClient';

/* eslint-disable @typescript-eslint/no-explicit-any */
let scoreboardBlockedUntil = 0;
export async function pollEspn(client: EspnClient, config: SeasonConfig, now = new Date()): Promise<IngestSnapshot> {
  const base = ESPN_LEAGUE_BASE(config.season, config.leagueId);
  const league: any = await client.getJson(`${base}?view=mTeam&view=mSettings&view=mStatus&view=mSchedule&view=mMatchupScore`, { key: 'espn:league' });
  if (!league?.settings || !league?.teams) throw new Error('ESPN league response incomplete (missing settings/teams)');
  const rules = parseScoringRules(league.settings);
  const teams = parseTeams(league);
  const current: number = league.scoringPeriodId ?? league.status?.latestScoringPeriod;
  const allPost = config.rounds.flatMap((r) => r.scoringPeriods);
  // Fetch every postseason week that has begun (ESPN only returns rosters for started/current periods).
  const weeks = allPost.filter((w) => w <= current);
  const periods: IngestSnapshot['periods'] = {};
  for (const w of weeks) {
    const resp: any = await client.getJson(`${base}?view=mMatchup&view=mMatchupScore&scoringPeriodId=${w}`, { key: `espn:week${w}`, ttlMs: w < current ? 10 * 60 * 1000 : undefined });
    periods[String(w)] = parseTeamPeriods(resp, w, rules);
    if (Object.keys(periods[String(w)]).length !== teams.length) throw new Error(`ESPN week ${w} returned ${Object.keys(periods[String(w)]).length}/${teams.length} rosters`);
  }

  // NFL schedule/status for every postseason week (future weeks too, so the UI can show kickoff times).
  const nfl: Record<string, NflGame> = {};
  const proTeamGame: IngestSnapshot['proTeamGame'] = {};
  // Primary: ESPN's NFL scoreboard (scores, clock, red zone). Some cloud hosts get HTTP 403 from that
  // host; then fall back to the fantasy API's own pro schedule, which is served to us, and mark the games
  // as estimated. Fantasy scoring itself never depends on this.
  let proSchedule: any = null;
  const abbrevById: Record<number, string> = Object.fromEntries(Object.entries(PRO_TEAMS).map(([id, t]) => [Number(id), t.abbrev]));
  for (const w of allPost) {
    const ttl = w < current ? 30 * 60 * 1000 : w > current ? 60 * 60 * 1000 : undefined;
    let games: NflGame[] | null = null;
    try {
      // Once the scoreboard host refuses us (403), don't keep asking every poll: retry hourly.
      if (Date.now() < scoreboardBlockedUntil) throw new Error('NFL scoreboard skipped (blocked recently)');
      const sb: any = await client.getJson(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=${w}&dates=${config.season}`, { key: `nfl:scoreboard${w}`, ttlMs: ttl, retries: 1 });
      games = parseScoreboard(sb, w);
    } catch (err) {
      if (/HTTP 403/.test(String(err))) scoreboardBlockedUntil = Date.now() + 60 * 60 * 1000;
      try {
        proSchedule ??= await client.getJson(`https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${config.season}?view=proTeamSchedules_wl`, { key: 'espn:proSchedule', ttlMs: 5 * 60 * 1000 });
        games = parseProSchedule(proSchedule, w, abbrevById, now);
      } catch (e) {
        if (w === current) throw e; // need at least kickoff times for the current week
      }
    }
    if (!games) continue;
    proTeamGame[String(w)] = {};
    for (const g of games) {
      nfl[g.id] = g;
      for (const ab of [g.home, g.away]) { const id = PRO_TEAM_ID_BY_ABBREV[ab]; if (id != null) proTeamGame[String(w)][String(id)] = g.id; }
    }
  }

  // Play-by-play for in-progress (and just-finished) games with rostered players.
  const rostered = new Set<number>();
  for (const tp of Object.values(periods[String(current)] ?? {})) for (const p of tp.players) rostered.add(p.proTeamId);
  const plays: Record<string, NflPlay[]> = {};
  const live = Object.values(nfl).filter((g) => g.week === current && (g.state === 'in' || (g.state === 'post' && now.getTime() - Date.parse(g.kickoff) < 5 * 3600 * 1000)));
  for (const g of live) {
    const involved = [g.home, g.away].some((ab) => rostered.has(PRO_TEAM_ID_BY_ABBREV[ab] ?? -1));
    if (!involved) continue;
    try {
      const pr: any = await client.getJson(`https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${g.id}/competitions/${g.id}/plays?limit=400`, { key: `nfl:plays`, ttlMs: g.state === 'post' ? 10 * 60 * 1000 : undefined, retries: 1 });
      plays[g.id] = parseCorePlays(pr, g.id).slice(-80);
    } catch { /* play-by-play is optional: events fall back to "scoring update" */ }
  }

  return {
    mode: 'live', fetchedAt: now.toISOString(), teams, rules, currentScoringPeriod: current,
    periods, nfl, proTeamGame, plays, regularSeason: parseRegularSeason(league.schedule ?? []),
  };
}

/** Adaptive polling: fast while games are live, slow otherwise. */
export function nextInterval(nfl: Record<string, NflGame>, current: number, now: Date, liveMs: number): number {
  const games = Object.values(nfl).filter((g) => g.week === current);
  if (games.some((g) => g.state === 'in')) return liveMs;
  const until = (g: NflGame) => Date.parse(g.kickoff) - now.getTime();
  // Go to full live speed 10 minutes before kickoff so the first scores land right away.
  if (games.some((g) => g.state === 'pre' && until(g) < 10 * 60 * 1000 && until(g) > -3 * 3600 * 1000)) return liveMs;
  if (games.some((g) => g.state === 'pre' && until(g) < 60 * 60 * 1000 && until(g) > 0)) return 60 * 1000;
  // Just-finished games: keep checking every 2 min for late stat changes for 2 hours.
  if (games.some((g) => g.state === 'post' && now.getTime() - Date.parse(g.kickoff) < 6 * 3600 * 1000)) return 2 * 60 * 1000;
  return 10 * 60 * 1000;
}
