/**
 * Works out RedZone's two brackets from an ESPN league's settings.
 * RedZone runs a 4-team championship (two semifinals, then a final) and a 4-team Toilet Bowl
 * (losers advance) over two rounds. Each round can be one or two NFL weeks, as ESPN has it.
 */
import type { BracketRoundConfig } from '../core/config';
import type { LeagueFixture } from '../core/fixture';

export interface PlayoffPlan { rounds: BracketRoundConfig[]; championship: [number, number][]; toilet: [number, number][]; warnings: string[] }

/* eslint-disable @typescript-eslint/no-explicit-any */
export function planPlayoffs(fx: (LeagueFixture & { scheduleSettings?: any }) | null, fallbackRounds: BracketRoundConfig[]): PlayoffPlan {
  const warnings: string[] = [];
  const championship: [number, number][] = [[1, 4], [2, 3]];
  let toilet: [number, number][] = [[5, 8], [6, 7]];
  let rounds = fallbackRounds;
  if (!fx) return { rounds, championship, toilet, warnings: ['Playoff weeks are the default (weeks 14-15, then 16-17). Check them in redzone.config.json.'] };

  const ss = fx.scheduleSettings ?? {};
  const periods: Record<string, number[]> = ss.matchupPeriods ?? {};
  const regular = Number(ss.matchupPeriodCount ?? 0);
  const allIds = Object.keys(periods).map(Number).sort((a, b) => a - b);
  // Older snapshots lack matchupPeriodCount: then the playoffs are the last log2(playoff teams) periods.
  const playoffIds = regular ? allIds.filter((id) => id > regular) : allIds.slice(-Math.max(1, Math.ceil(Math.log2(Number(ss.playoffTeamCount ?? 4)))));
  if (playoffIds.length >= 2) {
    const lastTwo = playoffIds.slice(-2);
    rounds = lastTwo.map((id, i) => ({ round: i + 1, scoringPeriods: periods[String(id)] }));
  } else warnings.push('Could not read the playoff weeks from ESPN; using weeks 14-15, then 16-17. Check them in redzone.config.json.');

  const teams = fx.teams.length;
  const playoffTeams = Number(ss.playoffTeamCount ?? 4);
  if (playoffTeams !== 4 || playoffIds.length > 2) {
    warnings.push(`Your ESPN league has ${playoffTeams} playoff teams over ${playoffIds.length || '?'} rounds. RedZone runs a 4-team championship over the last two playoff rounds (seeds 1-4: #1 vs #4, #2 vs #3). Change "championship.round1" in redzone.config.json if your league differs; first-round byes are not supported yet.`);
  }
  if (teams >= 8) toilet = [[teams - 3, teams], [teams - 2, teams - 1]];
  else warnings.push(`The Toilet Bowl needs 4 teams outside the playoffs; your league has ${teams} teams, so check "toilet.round1" in redzone.config.json.`);
  return { rounds, championship, toilet, warnings };
}
