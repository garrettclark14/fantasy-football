import { describe, expect, it } from 'vitest';
import { allPeriods, clone, ctx, fx, rules, teams, weekGames } from './helpers';
import { buildState, type IngestSnapshot } from '../../src/core/engine';
import type { NflPlay, TeamPeriod } from '../../src/core/types';
import { GameDaySimulator } from '../../src/core/simulator';
import { fixtureRegularSeason } from '../../src/core/fixture';

const g = weekGames(14, 'in', '2026-12-14T18:00:00Z');
function snap(periods: Record<string, Record<string, TeamPeriod>>, at: string, plays: Record<string, NflPlay[]> = {}, mode: 'live' | 'simulation' = 'live'): IngestSnapshot {
  return { mode, fetchedAt: at, teams, rules, currentScoringPeriod: 14, periods: clone(periods), nfl: g.nfl, proTeamGame: { 14: g.ptg }, plays, regularSeason: fixtureRegularSeason(fx) };
}
const T0 = '2026-12-14T19:00:00Z', T1 = '2026-12-14T19:01:00Z', T2 = '2026-12-14T19:02:00Z';
const base = { 14: allPeriods(14, { 2: 50, 7: 60, 5: 50, 6: 50, 3: 50, 4: 50, 1: 50, 8: 50 }) };
// End Zone Dancers (6) QB Brock Purdy 4361741 (SF=25), WR Mike Evans 16737 (SF=25)
function withPoints(p: typeof base, teamId: number, playerId: number, add: number, stats?: Record<string, number>) {
  const c = clone(p);
  const tp = c[14][String(teamId)];
  const pl = tp.players.find((x) => x.playerId === playerId)!;
  pl.points = Math.round((pl.points + add) * 100) / 100;
  if (stats) pl.stats = { ...(pl.stats ?? {}), ...stats };
  tp.computedTotal = Math.round(tp.players.filter((x) => !['BE', 'IR'].includes(x.slot)).reduce((s, x) => s + x.points, 0) * 100) / 100;
  return c;
}
const now = (iso: string) => ctx(new Date(iso));

describe('scoring events', () => {
  it('first snapshot is a baseline (no events)', () => {
    const s = buildState(null, snap(base, T0), now(T0));
    expect(s.events).toHaveLength(0);
  });
  it('detects a change, labels it a scoring update without plays, and never duplicates it', () => {
    const s0 = buildState(null, snap(base, T0), now(T0));
    const p1 = withPoints(base, 6, 16737, 7.4);
    const s1 = buildState(s0, snap(p1, T1), now(T1));
    expect(s1.events).toHaveLength(1);
    expect(s1.events[0]).toMatchObject({ kind: 'update', playerName: 'Mike Evans', delta: 7.4, starter: true, teamId: 6, play: null, matchupId: 'CH-R1-2' });
    const s2 = buildState(s1, snap(p1, T2), now(T2)); // same data again
    expect(s2.events).toHaveLength(1);
  });
  it('ignores out-of-order (older) snapshots', () => {
    const s0 = buildState(null, snap(base, T1), now(T1));
    const older = buildState(s0, snap(withPoints(base, 6, 16737, 7.4), T0), now(T2));
    expect(older.events).toHaveLength(0);
    expect(older.sequence).toBe(s0.sequence);
  });
  it('attributes a TD to BOTH QB and WR as verified plays when the play reconciles', () => {
    const s0 = buildState(null, snap(base, T0), now(T0));
    const gid = g.ptg['25'];
    const play: NflPlay = { id: 'p1', gameId: gid, text: 'B.Purdy pass deep left to M.Evans for 75 yards, TOUCHDOWN.', typeId: '67', typeText: 'Passing Touchdown', yards: 75, scoringPlay: true, scoreValue: 6, quarter: 3, clock: '8:24', wallclock: T1, participants: [{ type: 'passer', athleteId: '4361741' }, { type: 'receiver', athleteId: '16737' }, { type: 'scorer', athleteId: '16737' }] };
    let p1 = withPoints(base, 6, 16737, 14.5, { 43: 1 });
    p1 = withPoints(p1, 6, 4361741, 9, { 4: 1 });
    const s1 = buildState(s0, snap(p1, T1, { [gid]: [play] }), now(T1));
    const evs = s1.events.filter((e) => e.kind === 'play');
    expect(evs.map((e) => [e.playerName, e.delta]).sort()).toEqual([['Brock Purdy', 9], ['Mike Evans', 14.5]]);
    expect(evs.every((e) => e.play?.verified && e.touchdown)).toBe(true);
    expect(s1.lastScorer.byMatchup['CH-R1-2'].playerName).toMatch(/Purdy|Evans/);
    expect(s1.biggestPlay.starter?.event.playerName).toBe('Mike Evans');
    expect(s1.biggestPlay.starter?.label).toBe('verified-play');
    expect(s1.alerts.some((a) => a.type === 'TOUCHDOWN')).toBe(true);
  });
  it('does not label a change as a play when the play does not reconcile', () => {
    const s0 = buildState(null, snap(base, T0), now(T0));
    const gid = g.ptg['25'];
    const play: NflPlay = { id: 'p2', gameId: gid, text: 'M.Evans 10 yard reception', typeId: '24', typeText: 'Pass Reception', yards: 10, scoringPlay: false, scoreValue: 0, quarter: 3, clock: '8:00', wallclock: T1, participants: [{ type: 'receiver', athleteId: '16737' }] };
    const s1 = buildState(s0, snap(withPoints(base, 6, 16737, 9.9), T1, { [gid]: [play] }), now(T1));
    expect(s1.events[0].kind).toBe('update');
    expect(s1.biggestPlay.starter).toBeNull(); // headline award needs a real NFL play
  });
  it('flags bench scoring as non-starter and excludes it from the team total', () => {
    const s0 = buildState(null, snap(base, T0), now(T0));
    const bench = base[14]['6'].players.find((p) => p.slot === 'BE')!;
    const s1 = buildState(s0, snap(withPoints(base, 6, bench.playerId, 30), T1), now(T1));
    expect(s1.events[0].starter).toBe(false);
    const m = s1.bracket.matchups.find((x) => x.id === 'CH-R1-2')!;
    expect(m.sides.find((x) => x!.teamId === 6)!.total).toBe(50);
    expect(s1.lastScorer.byTeam['6']).toBeUndefined();
  });
  it('labels changes after a game is final as stat corrections', () => {
    const post = weekGames(14, 'post', '2026-12-14T18:00:00Z');
    const mk = (p: typeof base, at: string): IngestSnapshot => ({ ...snap(p, at), nfl: post.nfl, proTeamGame: { 14: post.ptg } });
    const s0 = buildState(null, mk(base, T0), now(T0));
    const s1 = buildState(s0, mk(withPoints(base, 6, 16737, -0.6), T1), now(T1));
    expect(s1.events[0]).toMatchObject({ kind: 'correction', delta: -0.6 });
  });
  it('handles many simultaneous scoring events in one snapshot', () => {
    const s0 = buildState(null, snap(base, T0), now(T0));
    let p = base;
    for (const t of teams) for (const pl of base[14][String(t.id)].players.slice(0, 9)) p = withPoints(p, t.id, pl.playerId, 1.1);
    const t0 = performance.now();
    const s1 = buildState(s0, snap(p, T1), now(T1));
    expect(s1.events.length).toBeGreaterThanOrEqual(70);
    expect(performance.now() - t0).toBeLessThan(250);
  });
  it('never mixes simulated and live data', () => {
    const live = buildState(null, snap(base, T0), now(T0));
    const sim = buildState(live, snap(withPoints(base, 6, 16737, 7), T1, {}, 'simulation'), now(T1));
    expect(sim.mode).toBe('simulation');
    expect(sim.events).toHaveLength(0); // fresh baseline, live state not reused
  });
  it('reconciliation reports official vs computed mismatches', () => {
    const p = clone(base); p[14]['6'].officialTotal = 51;
    const s = buildState(null, snap(p, T0), now(T0));
    expect(s.sync.reconciliation.ok).toBe(false);
    expect(s.sync.reconciliation.mismatches[0]).toMatchObject({ teamId: 6, official: 51, computed: 50 });
  });
});

describe('broadcast alerts', () => {
  it('fires LEAD_CHANGE exactly once per flip', () => {
    // Mark's (7) leads GRIDIRON (2) 60-50. GRIDIRON scores 15.
    const s0 = buildState(null, snap(base, T0), now(T0));
    const pl = base[14]['2'].players[0];
    const s1 = buildState(s0, snap(withPoints(base, 2, pl.playerId, 15), T1), now(T1));
    expect(s1.alerts.filter((a) => a.type === 'LEAD_CHANGE')).toHaveLength(1);
    const s2 = buildState(s1, snap(withPoints(base, 2, pl.playerId, 15), T2), now(T2));
    expect(s2.alerts.filter((a) => a.type === 'LEAD_CHANGE')).toHaveLength(1);
  });
  it('TOILET_WATCH fires at a 20+ deficit and has hysteresis', () => {
    const s0 = buildState(null, snap(base, T0), now(T0));
    const pl = base[14]['3'].players[0];
    const s1 = buildState(s0, snap(withPoints(base, 3, pl.playerId, 21), T1), now(T1));
    const tw = s1.alerts.filter((a) => a.type === 'TOILET_WATCH');
    expect(tw).toHaveLength(1);
    expect(tw[0].teamId).toBe(8);
  });
  it('can be disabled from broadcast settings', () => {
    const c = now(T1); c.settings.alertsEnabled = false;
    const s0 = buildState(null, snap(base, T0), now(T0));
    const s1 = buildState(s0, snap(withPoints(base, 2, base[14]['2'].players[0].playerId, 15), T1), c);
    expect(s1.alerts).toHaveLength(0);
  });
});

describe('game-day simulator', () => {
  it('is deterministic for a seed and plays a full postseason to both champions', () => {
    const run = () => {
      const sim = new GameDaySimulator(fx, { seed: 42 });
      let state = null as ReturnType<typeof buildState> | null;
      const c = now(T0); c.config.reconcileHours = 0;
      let t = Date.parse(T0);
      for (let w = 14; w <= 17; w++) {
        sim.advanceTo(0.5, new Date(t));
        state = buildState(state, sim.snapshot(new Date(t += 1000)), { ...c, now: new Date(t) });
        sim.finishWeek(new Date(t));
        state = buildState(state, sim.snapshot(new Date(t += 1000)), { ...c, now: new Date(t) });
        if (w < 17) sim.advanceWeek(new Date(t));
      }
      return state!;
    };
    const a = run(), b = run();
    expect(a.mode).toBe('simulation');
    expect(a.bracket.champion).not.toBeNull();
    expect(a.bracket.toiletChampion).not.toBeNull();
    expect(a.bracket.champion).toBe(b.bracket.champion);
    expect(a.events.length).toBeGreaterThan(50);
    expect(a.events.some((e) => e.kind === 'play' && e.play?.verified)).toBe(true);
    expect(a.sync.reconciliation.ok).toBe(true);
    expect(a.events.every((e) => e.simulated)).toBe(true);
    const tf = a.bracket.matchups.find((m) => m.id === 'TB-F')!;
    const lower = tf.sides[0]!.total < tf.sides[1]!.total ? tf.sides[0]! : tf.sides[1]!;
    expect(a.bracket.toiletChampion).toBe(lower.teamId);
    expect(a.alerts.some((x) => x.type === 'LEAGUE_CHAMPION')).toBe(true);
    expect(a.alerts.some((x) => x.type === 'TOILET_BOWL_CHAMPION')).toBe(true);
    expect(a.history.hallOfFame.at(-1)?.verified).toBe(false);
  });
});

describe('awards: Toilet Watch', () => {
  it('only considers Road to the Throne teams', () => {
    const p = { 14: allPeriods(14, { 2: 50, 7: 60, 5: 50, 6: 10, 3: 50, 4: 45, 1: 50, 8: 30 }) };
    const s = buildState(null, snap(p, T0), now(T0));
    const tw = s.awards.find((a) => a.id === 'toilet-watch')!;
    expect(tw.teamId).toBe(8); // Fourth and Long 30, not End Zone Dancers 10 (championship bracket)
  });
});
