import { describe, expect, it } from 'vitest';
import { allPeriods, config, overrides, teams, weekGames } from './helpers';
import { computeBracket } from '../../src/core/bracket';
import type { Overrides } from '../../src/core/config';

const NOW = new Date('2026-12-30T12:00:00Z');
function input(periods: Record<string, ReturnType<typeof allPeriods>>, states: Record<number, 'pre' | 'in' | 'post'>, o: Partial<Overrides> = {}, cur = 18) {
  const nfl = {}; const ptg: Record<string, Record<string, string>> = {};
  for (const [w, st] of Object.entries(states)) { const g = weekGames(Number(w), st, '2026-12-20T18:00:00Z'); Object.assign(nfl, g.nfl); ptg[w] = g.ptg; }
  return { config: config(), overrides: overrides(o), teams, periods, nfl, proTeamGame: ptg, currentScoringPeriod: cur, now: NOW };
}
const ids = { gridiron: 2, hailMary: 5, endZone: 6, infirmary: 7, blitz: 3, revenge: 4, deuce: 1, fourth: 8 };

describe('bracket: round 1 pairings from seeds', () => {
  const b = computeBracket(input({}, {}, {}, 14));
  const m = (id: string) => b.matchups.find((x) => x.id === id)!;
  it('Road to Glory: #1 Gridiron Gang vs #4 The Infirmary, #2 Hail Mary Heroes vs #3 End Zone Dancers', () => {
    expect(m('CH-R1-1').sides.map((s) => s!.teamId)).toEqual([ids.gridiron, ids.infirmary]);
    expect(m('CH-R1-2').sides.map((s) => s!.teamId)).toEqual([ids.hailMary, ids.endZone]);
  });
  it('Road to the Throne: #5 Blitz Brigade vs #8 Fourth and Long, #6 Revenge Tour vs #7 Deuce Wild', () => {
    expect(m('TB-R1-1').sides.map((s) => s!.teamId)).toEqual([ids.blitz, ids.fourth]);
    expect(m('TB-R1-2').sides.map((s) => s!.teamId)).toEqual([ids.revenge, ids.deuce]);
  });
  it('round 2 is pending until round 1 is official', () => {
    expect(m('CH-F').status).toBe('pending');
    expect(m('CH-F').sources[0]).toMatch(/Winner of #1 vs #4/);
    expect(m('TB-F').sources[0]).toMatch(/Loser of #5 vs #8/);
  });
});

describe('bracket: cumulative scoring and advancement', () => {
  // week 14 + week 15 totals
  const w14 = { 2: 120, 7: 110, 5: 100, 6: 130, 3: 90, 4: 95, 1: 100, 8: 80 };
  const w15 = { 2: 100, 7: 115, 5: 140, 6: 105, 3: 90, 4: 80, 1: 70, 8: 99 };
  const periods = { 14: allPeriods(14, w14), 15: allPeriods(15, w15) };
  it('sums two weeks per team', () => {
    const b = computeBracket(input(periods, { 14: 'post', 15: 'in' }, {}, 15));
    const s = b.matchups.find((m) => m.id === 'CH-R1-1')!.sides;
    expect(s[0]!.total).toBe(220); expect(s[1]!.total).toBe(225);
    expect(s[0]!.byPeriod).toEqual({ 14: 120, 15: 100 });
    expect(b.matchups.find((m) => m.id === 'CH-R1-1')!.status).toBe('live');
  });
  it('does not advance anyone while provisional (inside the stat-correction window)', () => {
    const inp = input(periods, { 14: 'post', 15: 'post' }, {}, 15);
    inp.now = new Date('2026-12-21T06:00:00Z'); // only a few hours after the last game
    const b = computeBracket(inp);
    expect(b.matchups.find((m) => m.id === 'CH-R1-1')!.status).toBe('provisional');
    expect(b.matchups.find((m) => m.id === 'CH-F')!.sides[0]).toBeNull();
  });
  it('advances championship winners and toilet-bowl LOSERS once official', () => {
    const b = computeBracket(input(periods, { 14: 'post', 15: 'post' }, {}, 16));
    const f = b.matchups.find((m) => m.id === 'CH-F')!;
    expect(f.sides.map((s) => s!.teamId)).toEqual([ids.infirmary, ids.hailMary]); // 225 > 220, 240 > 235
    const tf = b.matchups.find((m) => m.id === 'TB-F')!;
    // BLITZ 180 vs FOURTH 179 -> FOURTH loses; REVENGE 175 vs DEUCE 170 -> DEUCE loses
    expect(tf.sides.map((s) => s!.teamId)).toEqual([ids.fourth, ids.deuce]);
    const r1 = b.matchups.find((m) => m.id === 'TB-R1-1')!;
    expect(r1.advancingTeamId).toBe(ids.fourth);
    expect(r1.winnerId).toBe(ids.blitz);
  });
  it('commissioner can finalize early and hold a round', () => {
    const inp = input(periods, { 14: 'post', 15: 'post' }, { finalizedRounds: [1] }, 15);
    inp.now = new Date('2026-12-21T06:00:00Z');
    expect(computeBracket(inp).matchups.find((m) => m.id === 'CH-R1-1')!.status).toBe('final');
    const held = computeBracket(input(periods, { 14: 'post', 15: 'post' }, { heldRounds: [1] }, 16));
    expect(held.matchups.find((m) => m.id === 'CH-R1-1')!.status).toBe('provisional');
  });
  it('crowns the champion (higher) and the toilet bowl champion (LOWER cumulative)', () => {
    const p = { ...periods, 16: allPeriods(16, { 7: 130, 5: 120, 8: 60, 1: 90 }), 17: allPeriods(17, { 7: 100, 5: 125, 8: 70, 1: 41 }) };
    const b = computeBracket(input(p, { 14: 'post', 15: 'post', 16: 'post', 17: 'post' }, {}, 18));
    expect(b.champion).toBe(ids.hailMary); // 245 vs 230
    expect(b.runnerUp).toBe(ids.infirmary);
    expect(b.toiletChampion).toBe(ids.fourth); // FOURTH 130 < DEUCE 131: lower score takes the throne
  });
});

describe('bracket: ties, corrections, overrides', () => {
  const tie = { 14: allPeriods(14, { 2: 100, 7: 100 }), 15: allPeriods(15, { 2: 100, 7: 100 }) };
  it('flags exact ties for commissioner review and blocks advancement', () => {
    const b = computeBracket(input(tie, { 14: 'post', 15: 'post' }, {}, 16));
    const m = b.matchups.find((x) => x.id === 'CH-R1-1')!;
    expect(m.status).toBe('tie-review');
    expect(b.matchups.find((x) => x.id === 'CH-F')!.sides[0]).toBeNull();
  });
  it('commissioner tie resolution advances the chosen team (audit handled by server)', () => {
    const b = computeBracket(input(tie, { 14: 'post', 15: 'post' }, { winners: { 'CH-R1-1': 7 } }, 16));
    expect(b.matchups.find((x) => x.id === 'CH-R1-1')!).toMatchObject({ status: 'final', winnerId: 7, decidedBy: 'override' });
  });
  it('stat corrections (official totals) and score adjustments change the result', () => {
    const p = { 14: allPeriods(14, { 2: 100, 7: 100 }), 15: allPeriods(15, { 2: 100, 7: 100.5 }) };
    p[15]['2'].officialTotal = 101; // ESPN stat correction after the fact
    const b = computeBracket(input(p, { 14: 'post', 15: 'post' }, {}, 16));
    expect(b.matchups.find((x) => x.id === 'CH-R1-1')!.winnerId).toBe(2);
    const adj = computeBracket(input(p, { 14: 'post', 15: 'post' }, { scoreAdjustments: [{ teamId: 7, scoringPeriodId: 15, delta: 1, reason: 'test' }] }, 16));
    expect(adj.matchups.find((x) => x.id === 'CH-R1-1')!.winnerId).toBe(7);
  });
  it('seed overrides re-pair round 1', () => {
    const b = computeBracket(input({}, {}, { seeds: { 7: 1, 2: 4 } }, 14));
    expect(b.matchups.find((x) => x.id === 'CH-R1-1')!.sides.map((s) => s!.teamId)).toEqual([7, 2]);
  });
  it('excludes bench points from cumulative scores', () => {
    const p = { 14: allPeriods(14, { 2: 100 }) };
    for (const pl of p[14]['2'].players) if (pl.slot === 'BE') pl.points = 50;
    const b = computeBracket(input(p, { 14: 'in' }, {}, 14));
    expect(b.matchups.find((x) => x.id === 'CH-R1-1')!.sides[0]!.total).toBe(100);
  });
  it('supports a different season configuration (historical/future seasons)', () => {
    const inp = input({}, {}, {}, 15);
    inp.config = config({ season: 2027, rounds: [{ round: 1, scoringPeriods: [15, 16] }, { round: 2, scoringPeriods: [17, 18] }], championship: { round1: [[1, 2], [3, 4]], thirdPlaceGame: true } });
    const b = computeBracket(inp);
    expect(b.matchups.find((x) => x.id === 'CH-R1-1')!.scoringPeriods).toEqual([15, 16]);
    expect(b.matchups.find((x) => x.id === 'CH-R1-1')!.sides.map((s) => s!.seed)).toEqual([1, 2]);
    expect(b.matchups.some((x) => x.id === 'CH-3')).toBe(true);
  });
});

describe('bracket: third-place game and KICKER BOWL (5th place)', () => {
  const w14 = { 2: 120, 7: 110, 5: 100, 6: 130, 3: 90, 4: 95, 1: 100, 8: 80 };
  const w15 = { 2: 100, 7: 115, 5: 140, 6: 105, 3: 90, 4: 80, 1: 70, 8: 99 };
  const periods = { 14: allPeriods(14, w14), 15: allPeriods(15, w15) };
  it('pairs the Glory semifinal losers and the Throne round-1 winners', () => {
    const b = computeBracket(input(periods, { 14: 'post', 15: 'post' }, {}, 16));
    const third = b.matchups.find((m) => m.id === 'CH-3')!;
    expect(third.sides.map((s) => s!.teamId)).toEqual([ids.gridiron, ids.endZone]); // 220 < 225, 235 < 240
    const kb = b.matchups.find((m) => m.id === 'KB-F')!;
    expect(kb.bracket).toBe('kicker');
    expect(kb.sides.map((s) => s!.teamId)).toEqual([ids.blitz, ids.revenge]); // round-1 winners escape
  });
  it('Kicker Bowl counts only each team\'s starting K', () => {
    const p = { ...periods, 16: allPeriods(16, { 3: 150, 4: 60 }), 17: allPeriods(17, { 3: 150, 4: 60 }) };
    // give REVENGE's kicker a big day and BLITZ's kicker nothing, despite BLITZ's huge team totals
    for (const sp of ['16', '17']) {
      for (const [tid, pts] of [['3', 1], ['4', 9]] as const) {
        const k = p[sp as '16'][tid].players.find((x) => x.slot === 'K');
        if (k) k.points = pts; else p[sp as '16'][tid].players.push({ ...p[sp as '16'][tid].players[0], playerId: 9000 + Number(tid), slot: 'K', position: 'K', points: pts });
      }
    }
    const b = computeBracket(input(p, { 14: 'post', 15: 'post', 16: 'post', 17: 'post' }, {}, 18));
    const kb = b.matchups.find((m) => m.id === 'KB-F')!;
    expect(kb.sides.map((s) => s!.total)).toEqual([2, 18]);
    expect(b.fifthPlace).toBe(ids.revenge);
  });
});
