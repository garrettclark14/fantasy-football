/**
 * Captures a league snapshot from ESPN in the same compact shape as data/fixtures/*.json.
 * The snapshot is what the site shows before the first live update and the roster base
 * for the simulator. Used by `npm run setup` and automatically by the server on first boot.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { LeagueFixture } from '../core/fixture';
import { ESPN_LEAGUE_BASE } from '../core/espn';
import { EspnClient } from './espnClient';

/* eslint-disable @typescript-eslint/no-explicit-any */
export class LeagueAccessError extends Error {}

export async function captureLeagueFixture(client: EspnClient, leagueId: number, season: number): Promise<LeagueFixture & { raw: { settings: any } }> {
  const base = ESPN_LEAGUE_BASE(season, leagueId);
  let league: any;
  try {
    league = await client.getJson(`${base}?view=mTeam&view=mSettings&view=mStatus&view=mSchedule&view=mMatchupScore`, { key: 'espn:capture', retries: 1 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/HTTP 401|HTTP 403/.test(msg)) throw new LeagueAccessError(`ESPN refused league ${leagueId} (${msg}). If the league is private, set ESPN_S2 and ESPN_SWID (see README).`);
    if (/HTTP 404/.test(msg)) throw new LeagueAccessError(`ESPN has no league ${leagueId} for season ${season} (${msg}). Check the league link and season.`);
    throw e;
  }
  if (!league?.settings || !Array.isArray(league?.teams)) throw new Error('ESPN league response incomplete (missing settings/teams)');
  const sp: number = league.scoringPeriodId ?? league.status?.latestScoringPeriod ?? 1;
  const rosterResp: any = await client.getJson(`${base}?view=mRoster&scoringPeriodId=${sp}`, { key: 'espn:capture-roster', retries: 1 });
  const s = league.settings;
  const fixture = {
    _source: `Captured from ESPN Fantasy API for league ${leagueId} on ${new Date().toISOString()}. Used before the first live update and as the simulator's roster base. NOT live data.`,
    capturedAt: new Date().toISOString(),
    leagueId, seasonId: season, leagueName: String(s.name ?? `League ${leagueId}`), scoringPeriodId: sp,
    status: { currentMatchupPeriod: league.status?.currentMatchupPeriod, latestScoringPeriod: league.status?.latestScoringPeriod, finalScoringPeriod: league.status?.finalScoringPeriod },
    scheduleSettings: {
      matchupPeriods: s.scheduleSettings?.matchupPeriods ?? {}, matchupPeriodCount: s.scheduleSettings?.matchupPeriodCount,
      playoffTeamCount: s.scheduleSettings?.playoffTeamCount, playoffMatchupPeriodLength: s.scheduleSettings?.playoffMatchupPeriodLength,
      divisions: (s.scheduleSettings?.divisions ?? []).map((d: any) => ({ id: d.id, name: d.name })),
    },
    lineupSlotCounts: s.rosterSettings?.lineupSlotCounts ?? {},
    scoringSettings: {
      scoringType: s.scoringSettings?.scoringType, playerRankType: s.scoringSettings?.playerRankType,
      matchupTieRule: s.scoringSettings?.matchupTieRule ?? 'NONE', playoffMatchupTieRule: s.scoringSettings?.playoffMatchupTieRule ?? 'NONE',
      scoringItems: (s.scoringSettings?.scoringItems ?? []).map((i: any) => ({ statId: i.statId, points: i.points, pointsOverrides: i.pointsOverrides ?? {} })),
    },
    members: (league.members ?? []).map((m: any) => ({ id: m.id, firstName: m.firstName ?? '', lastName: m.lastName ?? '' })),
    teams: league.teams.map((t: any) => ({
      id: t.id, name: String(t.name ?? `${t.location ?? ''} ${t.nickname ?? ''}`).trim(), abbrev: t.abbrev ?? '', logo: t.logo ?? null,
      ownerId: t.owners?.[0] ?? t.primaryOwner ?? null, divisionId: t.divisionId ?? 0, playoffSeed: t.playoffSeed ?? 0,
      record: (({ wins, losses, ties, pointsFor, pointsAgainst, streakType, streakLength }) => ({ wins, losses, ties, pointsFor, pointsAgainst, streakType, streakLength }))(t.record?.overall ?? {}),
    })),
    schedule: (league.schedule ?? []).filter((m: any) => m.home && m.away).map((m: any) => ({
      id: m.id, matchupPeriodId: m.matchupPeriodId, playoffTierType: m.playoffTierType, winner: m.winner,
      home: { teamId: m.home.teamId, totalPoints: m.home.totalPoints ?? 0 }, away: { teamId: m.away.teamId, totalPoints: m.away.totalPoints ?? 0 },
    })),
    rosters: Object.fromEntries((rosterResp.teams ?? []).map((t: any) => [String(t.id), (t.roster?.entries ?? []).map((e: any) => {
      const p = e.playerPoolEntry?.player ?? {};
      const proj = (p.stats ?? []).find((x: any) => x.scoringPeriodId === sp && x.statSourceId === 1 && x.statSplitTypeId === 1);
      return { playerId: e.playerId ?? p.id, lineupSlotId: e.lineupSlotId, name: p.fullName ?? 'Unknown', defaultPositionId: p.defaultPositionId, proTeamId: p.proTeamId ?? 0, injuryStatus: p.injuryStatus ?? e.injuryStatus ?? null, projected: proj ? Math.round((proj.appliedTotal ?? 0) * 100) / 100 : null };
    })])),
    week13Verification: null, samplePlay: null,
    raw: { settings: s },
  };
  if (!fixture.scoringSettings.scoringItems.length) throw new Error('ESPN league response is missing scoring settings');
  return fixture as any;
}

export function fixtureFileName(leagueId: number, season: number) { return `league-${leagueId}-${season}.json`; }

export function saveFixture(dir: string, fx: LeagueFixture & { raw?: unknown }) {
  fs.mkdirSync(dir, { recursive: true });
  const { raw: _raw, ...clean } = fx as LeagueFixture & { raw?: unknown };
  const file = path.join(dir, fixtureFileName(fx.leagueId, fx.seasonId));
  fs.writeFileSync(file, JSON.stringify(clean));
  return file;
}

/** Finds a saved snapshot for this league and season in any of the given folders. */
export function findFixture(dirs: string[], leagueId: number, season: number): LeagueFixture | null {
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    const exact = path.join(dir, fixtureFileName(leagueId, season));
    if (fs.existsSync(exact)) return JSON.parse(fs.readFileSync(exact, 'utf8'));
  }
  return null;
}
