import { describe, expect, it } from 'vitest';
import { fx, teams } from './helpers';
import { parseScoringRules, parseTeams, parseTeamPeriods, parseScoreboard, officialTotals } from '../../src/core/espn';

describe('ESPN league retrieval (bundled demo league)', () => {
  it('has all eight teams with correct ids, full names, owners and logos', () => {
    expect(teams).toHaveLength(8);
    const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
    expect(byId[2].name).toBe('Gridiron Gang');
    expect(byId[5].name).toBe('Hail Mary Heroes');
    expect(byId[6].name).toBe('End Zone Dancers');
    expect(byId[6].owner).toBe('Riley Carter');
    expect(byId[1].owner).toBe('Jordan Lee');
    for (const t of teams) expect(t.logo).toMatch(/^https:\/\//);
  });
  it('has the postseason seeds the league uses', () => {
    const seed = Object.fromEntries(teams.map((t) => [t.name, t.seed]));
    expect(seed).toMatchObject({ 'Gridiron Gang': 1, 'Hail Mary Heroes': 2, 'End Zone Dancers': 3, "The Infirmary": 4, 'Blitz Brigade': 5, "Revenge Tour": 6, 'Deuce Wild': 7, 'Fourth and Long': 8 });
  });
  it('records match the league standings', () => {
    const bz = teams.find((t) => t.id === 6)!;
    expect([bz.record.wins, bz.record.losses, bz.record.pointsFor]).toEqual([8, 5, 1742.64]);
  });
});

describe('ESPN parsers (raw response shapes)', () => {
  const rawSettings = { scoringSettings: fx.scoringSettings };
  const rules = parseScoringRules(rawSettings);
  it('parses teams + members', () => {
    const t = parseTeams({ teams: [{ id: 6, name: ' End Zone Dancers ', abbrev: 'ENDZ', logo: 'x', owners: ['{A}'], playoffSeed: 3, record: { overall: { wins: 8, losses: 5, ties: 0, pointsFor: 1742.64, pointsAgainst: 1833.06 } } }], members: [{ id: '{A}', firstName: 'Riley ', lastName: 'Carter' }] });
    expect(t[0]).toMatchObject({ name: 'End Zone Dancers', owner: 'Riley Carter', seed: 3 });
  });
  it('throws (never fabricates) when teams are missing', () => {
    expect(() => parseTeams({})).toThrow();
    expect(() => parseScoringRules({})).toThrow();
  });
  it('parses rosters, excludes bench from team totals, and reads official totals', () => {
    const entry = (playerId: number, slot: number, pos: number, stats: Record<string, number>) => ({ playerId, lineupSlotId: slot, playerPoolEntry: { player: { id: playerId, fullName: `P${playerId}`, defaultPositionId: pos, proTeamId: 2, stats: [{ scoringPeriodId: 14, statSourceId: 0, statSplitTypeId: 1, stats }, { scoringPeriodId: 14, statSourceId: 1, statSplitTypeId: 1, appliedTotal: 12.345, stats: {} }] } } });
    const resp = { schedule: [{ matchupPeriodId: 14, home: { teamId: 6, pointsByScoringPeriod: { 14: 26 }, rosterForCurrentScoringPeriod: { entries: [entry(1, 0, 1, { 3: 250, 4: 2 }), entry(2, 20, 3, { 53: 10, 42: 150 })] } } }] };
    const out = parseTeamPeriods(resp, 14, rules);
    expect(out['6'].computedTotal).toBe(22); // 250*0.04 + 2*6
    expect(out['6'].players[1].points).toBe(25);
    expect(out['6'].officialTotal).toBe(26);
    expect(out['6'].players[0].projected).toBe(12.35);
    expect(officialTotals(resp.schedule, 14)).toEqual({ 6: 26 });
  });
  it('parses the NFL scoreboard', () => {
    const g = parseScoreboard({ events: [{ id: '1', date: '2026-12-11T01:15Z', status: { period: 3, clock: 251, displayClock: '4:11', type: { state: 'in', shortDetail: '4:11 - 3rd' } }, competitions: [{ competitors: [{ homeAway: 'home', score: '17', team: { abbreviation: 'BUF' } }, { homeAway: 'away', score: '10', team: { abbreviation: 'KC' } }] }] }] }, 14);
    expect(g[0]).toMatchObject({ home: 'BUF', away: 'KC', homeScore: 17, state: 'in', quarter: 3 });
    expect(g[0].progress).toBeGreaterThan(0.6);
  });
});
