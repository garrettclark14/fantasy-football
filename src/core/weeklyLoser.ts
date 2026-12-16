/**
 * Wall of Shame: the team(s) with the fewest points in the most recent COMPLETED week.
 *
 * Pure function over the same LeagueState every page uses, so it updates on its own whenever the
 * server pulls new ESPN data. Nothing here is hardcoded to a league, week or team.
 *
 * A week counts only when it is completely over:
 * - Playoff weeks: every NFL game of that week is final (the site's own NFL status for the week).
 * - Regular-season weeks: ESPN has moved its current scoring period past that week.
 * Only teams that played a real matchup that week are compared, so teams on a bye or already
 * eliminated from the playoffs (who show 0 points) are never picked.
 */
import type { LeagueState } from './types';

export interface WeekScore { teamId: number; teamName: string; manager: string; points: number }
export interface WeeklyLoser {
  week: number;
  /** All tied losers' names, joined with " & ". */
  teamName: string;
  managerName: string;
  points: number;
  /** Each tied loser (usually one). */
  losers: WeekScore[];
  /** Every team compared that week, lowest first (for checking the result). */
  compared: WeekScore[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Teams with a real matchup in a week and the points they scored, or null if that week is not finished. */
function completedWeekScores(s: LeagueState, week: number): Map<number, number> | null {
  const playoff = s.bracket.matchups.filter((m) => m.scoringPeriods.includes(week));
  if (playoff.length) {
    const games = Object.values(s.nfl).filter((g) => g.week === week);
    // Every NFL game of the week must be final. With no NFL data at all, trust ESPN having moved on.
    if (games.length ? games.some((g) => g.state !== 'post') : week >= s.currentScoringPeriod) return null;
    const out = new Map<number, number>();
    for (const m of playoff) {
      for (const side of m.sides) {
        if (!side) continue;
        // Kicker Bowl sides only count kickers; use the team's full lineup total so it's comparable.
        const tp = s.periods[String(week)]?.[String(side.teamId)];
        const pts = m.bracket === 'kicker' ? (tp ? tp.officialTotal ?? tp.computedTotal : null) : side.byPeriod[String(week)];
        if (pts == null) return null; // no score for a team that played: treat the week as not ready
        if (!out.has(side.teamId)) out.set(side.teamId, r2(pts));
      }
    }
    return out.size ? out : null;
  }
  const reg = s.regularSeason.filter((m) => m.period === week);
  if (!reg.length || week >= s.currentScoringPeriod) return null;
  const out = new Map<number, number>();
  for (const m of reg) { out.set(m.homeId, r2(m.homePoints)); out.set(m.awayId, r2(m.awayPoints)); }
  // A week where every team still shows 0 has not really been played.
  return [...out.values()].some((p) => p > 0) ? out : null;
}

export function weeklyLoser(s: LeagueState | null | undefined): WeeklyLoser | null {
  if (!s) return null;
  const weeks = new Set<number>([...s.regularSeason.map((m) => m.period), ...s.bracket.matchups.flatMap((m) => m.scoringPeriods)]);
  for (const week of [...weeks].sort((a, b) => b - a)) {
    const scores = completedWeekScores(s, week);
    if (!scores) continue;
    const compared: WeekScore[] = [...scores].map(([teamId, points]) => {
      const t = s.teams.find((x) => x.id === teamId);
      return { teamId, teamName: t?.name ?? `Team ${teamId}`, manager: t?.owner ?? 'Unknown manager', points };
    }).sort((a, b) => a.points - b.points || a.teamName.localeCompare(b.teamName));
    const low = compared[0].points;
    const losers = compared.filter((c) => c.points === low);
    return {
      week, points: low, losers, compared,
      teamName: losers.map((l) => l.teamName).join(' & '),
      managerName: losers.map((l) => l.manager).join(' & '),
    };
  }
  return null;
}
