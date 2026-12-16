import { describe, expect, it } from 'vitest';
import { allPeriods, clone, config, ctx, fx, rules, teams, weekGames } from './helpers';
import { buildState, type IngestSnapshot } from '../../src/core/engine';
import type { NflGame, TeamPeriod } from '../../src/core/types';
import { fixtureRegularSeason } from '../../src/core/fixture';
import { weeklyLoser } from '../../src/core/weeklyLoser';

const AT = '2026-12-20T12:00:00Z';
function state(current: number, periods: Record<string, Record<string, TeamPeriod>>, nfl: Record<string, NflGame>, ptg: Record<string, Record<string, string>> = {}, kickerBowl = true) {
  const snap: IngestSnapshot = { mode: 'live', fetchedAt: AT, teams, rules, currentScoringPeriod: current, periods: clone(periods), nfl, proTeamGame: ptg, plays: {}, regularSeason: fixtureRegularSeason(fx) };
  const c = config();
  return buildState(null, snap, ctx(new Date(AT), { config: { ...c, toilet: { ...c.toilet, kickerBowl } } }));
}
const name = (id: number) => teams.find((t) => t.id === id)!.name;

describe('weeklyLoser', () => {
  it('returns null with no state', () => {
    expect(weeklyLoser(null)).toBeNull();
  });

  it('uses the latest regular-season week before the playoffs start', () => {
    const w14 = weekGames(14, 'pre');
    const s = state(14, {}, w14.nfl);
    const l = weeklyLoser(s)!;
    const reg = fixtureRegularSeason(fx);
    const last = Math.max(...reg.map((m) => m.period));
    expect(l.week).toBe(last);
    const pts = reg.filter((m) => m.period === last).flatMap((m) => [m.homePoints, m.awayPoints]);
    expect(l.points).toBe(Math.min(...pts));
    expect(l.compared).toHaveLength(teams.length);
  });

  it('never uses a playoff week with a game still in progress', () => {
    const live = weekGames(14, 'in');
    const s = state(14, { 14: allPeriods(14, { 3: 40 }) }, live.nfl, { 14: live.ptg });
    expect(weeklyLoser(s)!.week).toBeLessThan(14);
  });

  it('picks the lowest team once every game of the playoff week is final', () => {
    const done = weekGames(14, 'post');
    const s = state(14, { 14: allPeriods(14, { 3: 61.5, 7: 70 }) }, done.nfl, { 14: done.ptg });
    const l = weeklyLoser(s)!;
    expect(l.week).toBe(14);
    expect(l.points).toBe(61.5);
    expect(l.teamName).toBe(name(3));
    expect(l.losers).toHaveLength(1);
    expect(l.compared).toHaveLength(8);
  });

  it('shows every tied loser', () => {
    const done = weekGames(14, 'post');
    const s = state(14, { 14: allPeriods(14, { 3: 55, 8: 55 }) }, done.nfl, { 14: done.ptg });
    const l = weeklyLoser(s)!;
    expect(l.losers.map((x) => x.teamId).sort()).toEqual([3, 8]);
    expect(l.teamName).toContain(' & ');
  });

  it('ignores teams with no real matchup that week (eliminated teams at 0)', () => {
    const w14 = weekGames(14, 'post'), w15 = weekGames(15, 'post'), w16 = weekGames(16, 'post');
    const r1 = { 1: 121, 2: 122, 3: 83, 4: 84, 5: 95, 6: 96, 7: 67, 8: 68 }; // all different, so no ties
    const periods = { 14: allPeriods(14, r1), 15: allPeriods(15, r1), 16: allPeriods(16, {}) };
    const s0 = state(17, periods, { ...w14.nfl, ...w15.nfl, ...w16.nfl }, { 14: w14.ptg, 15: w15.ptg, 16: w16.ptg }, false);
    const inWeek16 = new Set(s0.bracket.matchups.filter((m) => m.scoringPeriods.includes(16)).flatMap((m) => m.sides.filter(Boolean).map((x) => x!.teamId)));
    expect(inWeek16.size).toBe(6); // no Kicker Bowl: the two toilet-bowl escapees are done
    // Teams with no week-16 matchup score 0; everyone else 100 except one at 77.
    const loserId = [...inWeek16][2];
    const totals: Record<number, number> = {};
    for (const t of teams) totals[t.id] = inWeek16.has(t.id) ? (t.id === loserId ? 77 : 100) : 0;
    const s = state(17, { ...periods, 16: allPeriods(16, totals) }, { ...w14.nfl, ...w15.nfl, ...w16.nfl }, { 14: w14.ptg, 15: w15.ptg, 16: w16.ptg }, false);
    const l = weeklyLoser(s)!;
    expect(l.week).toBe(16);
    expect(l.points).toBe(77);
    expect(l.losers.map((x) => x.teamId)).toEqual([loserId]);
    expect(l.compared.map((c) => c.teamId).sort()).toEqual([...inWeek16].sort());
  });
});
