/** Converts the captured ESPN fixture (data/fixtures) into normalized pieces. */
import type { PlayerLine, ScoringRules, Team } from './types';
import { POSITION_BY_ID, PRO_TEAMS, SLOT_BY_ID } from './constants';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface LeagueFixture {
  capturedAt: string; leagueId: number; seasonId: number; leagueName: string; scoringPeriodId: number;
  scoringSettings: { scoringItems: { statId: number; points: number; pointsOverrides: Record<string, number> }[]; matchupTieRule: string; playoffMatchupTieRule: string };
  members: { id: string; firstName: string; lastName: string }[];
  teams: any[]; schedule: any[]; rosters: Record<string, any[]>;
  week13Verification: any; samplePlay: any;
}

export function fixtureRules(fx: LeagueFixture): ScoringRules {
  return { items: fx.scoringSettings.scoringItems, tieRule: fx.scoringSettings.matchupTieRule, playoffTieRule: fx.scoringSettings.playoffMatchupTieRule };
}

export function fixtureTeams(fx: LeagueFixture): Team[] {
  return fx.teams.map((t) => {
    const m = fx.members.find((x) => x.id === t.ownerId);
    return {
      id: t.id, name: t.name, abbrev: t.abbrev, logo: t.logo, owner: m ? `${m.firstName} ${m.lastName}` : 'Unknown owner',
      ownerFirst: m?.firstName ?? '', seed: t.playoffSeed, divisionId: t.divisionId, record: t.record,
    };
  });
}

export function fixtureRoster(fx: LeagueFixture, teamId: number): PlayerLine[] {
  return (fx.rosters[String(teamId)] ?? []).map((e) => ({
    playerId: e.playerId, name: e.name, position: POSITION_BY_ID[e.defaultPositionId] ?? 'WR',
    proTeamId: e.proTeamId, proTeam: PRO_TEAMS[e.proTeamId]?.abbrev ?? 'FA',
    slot: SLOT_BY_ID[e.lineupSlotId] ?? 'BE', injuryStatus: e.injuryStatus, points: 0,
    projected: e.projected ?? null,
  }));
}

export function fixtureRegularSeason(fx: LeagueFixture) {
  return fx.schedule.filter((m) => m.playoffTierType === 'NONE').map((m) => ({
    id: m.id, period: m.matchupPeriodId, homeId: m.home.teamId, homePoints: m.home.totalPoints, awayId: m.away.teamId, awayPoints: m.away.totalPoints,
  }));
}
