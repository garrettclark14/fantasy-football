/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { fx } from './helpers';
import { mergeConfig, parseLeagueUrl, brandFromName } from '../../src/server/leagueConfig';
import { planPlayoffs } from '../../src/server/playoffPlan';
import { captureLeagueFixture } from '../../src/server/captureLeague';
import { EspnClient } from '../../src/server/espnClient';
import { espnCookieFromEnv } from '../../src/server/feeds';
import { DEFAULT_CONFIG } from '../../src/core/config';
import { positionSlotKey } from '../../src/core/scoring';

describe('league link parsing', () => {
  it('reads the league id and season from the links ESPN shows', () => {
    expect(parseLeagueUrl('https://fantasy.espn.com/football/league?leagueId=123456')).toEqual({ leagueId: 123456, season: null });
    expect(parseLeagueUrl('https://fantasy.espn.com/football/team?leagueId=987&teamId=6&seasonId=2025')).toEqual({ leagueId: 987, season: 2025 });
    expect(parseLeagueUrl('fantasy.espn.com/football/league/standings?leagueId=42')).toEqual({ leagueId: 42, season: null });
    expect(parseLeagueUrl('https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026/segments/0/leagues/555')).toEqual({ leagueId: 555, season: 2026 });
    expect(parseLeagueUrl(' 777 ')).toEqual({ leagueId: 777, season: null });
    expect(parseLeagueUrl('https://example.com/nope')).toBeNull();
    expect(parseLeagueUrl('')).toBeNull();
  });
  it('merges file config and env vars (env wins)', () => {
    const c = mergeConfig({ espnLeagueUrl: 'https://fantasy.espn.com/football/league?leagueId=11', season: 2025, leagueName: 'File League', toilet: { round1: [[7, 10], [8, 9]], kickerBowl: true } }, { BRAND_NAME: 'ENVY' });
    expect(c).toMatchObject({ leagueId: 11, season: 2025, leagueName: 'File League', brand: 'ENVY' });
    expect(c.toilet.round1).toEqual([[7, 10], [8, 9]]);
    expect(c.championship.round1).toEqual(DEFAULT_CONFIG.championship.round1);
    expect(mergeConfig({ leagueId: 11 }, { ESPN_LEAGUE_URL: 'https://fantasy.espn.com/football/league?leagueId=22&seasonId=2027' })).toMatchObject({ leagueId: 22, season: 2027 });
    expect(mergeConfig({}, {}).leagueId).toBe(0);
  });
  it('makes logo words from the league name', () => {
    expect(brandFromName('Sunday Legends FFL')).toEqual({ brand: 'SUNDAY', brandSub: 'LEGENDS FFL' });
    expect(brandFromName('Dynasty')).toEqual({ brand: 'DYNASTY', brandSub: 'PLAYOFFS' });
  });
  it('builds private-league cookies only when both values are set', () => {
    expect(espnCookieFromEnv({ ESPN_S2: 'abc', ESPN_SWID: 'D3AD-BEEF' })).toBe('espn_s2=abc; SWID={D3AD-BEEF}');
    expect(espnCookieFromEnv({ ESPN_S2: 'abc' })).toBeUndefined();
  });
  it('maps positions to ESPN override keys (slot ids)', () => {
    expect([1, 2, 3, 4, 5, 16].map(positionSlotKey)).toEqual([0, 2, 4, 6, 17, 16]);
  });
});

describe('playoff plan', () => {
  it('reads two-week rounds and an 8-team toilet bowl', () => {
    const p = planPlayoffs({ ...fx, scheduleSettings: { ...(fx as any).scheduleSettings, matchupPeriodCount: 13 } } as never, DEFAULT_CONFIG.rounds);
    expect(p.rounds).toEqual([{ round: 1, scoringPeriods: [14, 15] }, { round: 2, scoringPeriods: [16, 17] }]);
    expect(p.championship).toEqual([[1, 4], [2, 3]]);
    expect(p.toilet).toEqual([[5, 8], [6, 7]]);
    expect(p.warnings).toEqual([]);
  });
  it('12-team league with 1-week rounds: bottom four play the toilet bowl', () => {
    const teams = Array.from({ length: 12 }, (_, i) => ({ id: i + 1 }));
    const periods = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [String(i + 1), [i + 1]]));
    const p = planPlayoffs({ ...fx, teams, scheduleSettings: { matchupPeriods: periods, matchupPeriodCount: 15, playoffTeamCount: 4 } } as never, DEFAULT_CONFIG.rounds);
    expect(p.rounds).toEqual([{ round: 1, scoringPeriods: [16] }, { round: 2, scoringPeriods: [17] }]);
    expect(p.toilet).toEqual([[9, 12], [10, 11]]);
  });
  it('warns about 6-team playoffs with byes', () => {
    const periods = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [String(i + 1), [i + 1]]));
    const p = planPlayoffs({ ...fx, teams: Array.from({ length: 10 }, (_, i) => ({ id: i + 1 })), scheduleSettings: { matchupPeriods: periods, matchupPeriodCount: 14, playoffTeamCount: 6 } } as never, DEFAULT_CONFIG.rounds);
    expect(p.rounds.map((r) => r.scoringPeriods)).toEqual([[16], [17]]);
    expect(p.warnings.join(' ')).toMatch(/6 playoff teams/);
  });
});

describe('capturing a league from ESPN', () => {
  const leagueResp = {
    scoringPeriodId: 14, status: { currentMatchupPeriod: 14, latestScoringPeriod: 14, finalScoringPeriod: 17 },
    settings: { name: 'Sunday Legends', scheduleSettings: { matchupPeriods: { 13: [13], 14: [14, 15], 15: [16, 17] }, matchupPeriodCount: 13, playoffTeamCount: 4 }, rosterSettings: { lineupSlotCounts: { 0: 1 } }, scoringSettings: fx.scoringSettings },
    members: [{ id: '{A}', firstName: 'Pat', lastName: 'Q', notificationSettings: [] }],
    teams: [{ id: 1, name: 'Team One', abbrev: 'ONE', logo: 'https://x/y.svg', owners: ['{A}'], playoffSeed: 1, divisionId: 0, record: { overall: { wins: 9, losses: 4, ties: 0, pointsFor: 1500.5, pointsAgainst: 1400, streakType: 'WIN', streakLength: 2, gamesBack: 0 } } }],
    schedule: [{ id: 1, matchupPeriodId: 1, playoffTierType: 'NONE', winner: 'HOME', home: { teamId: 1, totalPoints: 100 }, away: { teamId: 1, totalPoints: 90 } }],
  };
  const rosterResp = { teams: [{ id: 1, roster: { entries: [{ playerId: 4361741, lineupSlotId: 0, injuryStatus: 'ACTIVE', playerPoolEntry: { player: { id: 4361741, fullName: 'Brock Purdy', defaultPositionId: 1, proTeamId: 25, injuryStatus: 'ACTIVE', stats: [{ scoringPeriodId: 14, statSourceId: 1, statSplitTypeId: 1, appliedTotal: 19.876 }] } } }] } }] };
  const client = (status = 200, cookieSeen: string[] = []) => new EspnClient({
    minGapMs: 0, sleep: async () => {}, cookie: 'espn_s2=s; SWID={w}',
    fetchImpl: (async (url: string, init: RequestInit) => {
      cookieSeen.push(String((init.headers as Record<string, string>).cookie ?? ''));
      const body = String(url).includes('mRoster') ? rosterResp : leagueResp;
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch,
  });
  it('produces the same snapshot shape the site and simulator use', async () => {
    const seen: string[] = [];
    const out = await captureLeagueFixture(client(200, seen), 777, 2026);
    expect(out).toMatchObject({ leagueId: 777, seasonId: 2026, leagueName: 'Sunday Legends', scoringPeriodId: 14 });
    expect(out.teams[0]).toMatchObject({ id: 1, name: 'Team One', ownerId: '{A}', playoffSeed: 1, record: { wins: 9, pointsFor: 1500.5 } });
    expect(out.rosters['1'][0]).toEqual({ playerId: 4361741, lineupSlotId: 0, name: 'Brock Purdy', defaultPositionId: 1, proTeamId: 25, injuryStatus: 'ACTIVE', projected: 19.88 });
    expect(out.scoringSettings.scoringItems.length).toBe(fx.scoringSettings.scoringItems.length);
    expect(seen.every((c) => c === 'espn_s2=s; SWID={w}')).toBe(true);
  });
  it('explains private-league refusals', async () => {
    await expect(captureLeagueFixture(client(401), 777, 2026)).rejects.toThrow(/ESPN_S2 and ESPN_SWID/);
  });
});
