import fs from 'node:fs';
import path from 'node:path';
import type { LeagueFixture } from '../../src/core/fixture';
import { fixtureRoster, fixtureRules, fixtureTeams } from '../../src/core/fixture';
import { buildTeamPeriod } from '../../src/core/espn';
import { DEFAULT_CONFIG, EMPTY_OVERRIDES, type Overrides, type SeasonConfig } from '../../src/core/config';
import type { NflGame, PlayerLine, TeamPeriod } from '../../src/core/types';
import { emptySync, type BuildContext } from '../../src/core/engine';

export const fx: LeagueFixture = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../data/fixtures/demo-league.json'), 'utf8'));
export const rules = fixtureRules(fx);
export const teams = fixtureTeams(fx);
export const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export const overrides = (o: Partial<Overrides> = {}): Overrides => ({ ...clone(EMPTY_OVERRIDES), ...o });
export const config = (c: Partial<SeasonConfig> = {}): SeasonConfig => ({ ...clone(DEFAULT_CONFIG), toilet: { ...DEFAULT_CONFIG.toilet, kickerBowl: true }, ...c });

/** A team period where every starter scores `each` and bench players score `bench`. */
export function period(teamId: number, sp: number, starterTotal: number, opts: { bench?: number; official?: number | null } = {}): TeamPeriod {
  const roster = fixtureRoster(fx, teamId);
  const starters = roster.filter((p) => !['BE', 'IR'].includes(p.slot));
  const per = Math.round((starterTotal / starters.length) * 100) / 100;
  let remaining = Math.round(starterTotal * 100) / 100;
  const players: PlayerLine[] = roster.map((p) => {
    if (['BE', 'IR'].includes(p.slot)) return { ...p, points: opts.bench ?? 0 };
    const isLast = p === starters[starters.length - 1];
    const pts = isLast ? Math.round(remaining * 100) / 100 : per;
    remaining = Math.round((remaining - per) * 100) / 100;
    return { ...p, points: pts };
  });
  return buildTeamPeriod(teamId, sp, players, opts.official === undefined ? null : opts.official);
}

/** NFL games for a week: one game per pro team pair, all in a given state. */
export function weekGames(week: number, state: NflGame['state'], kickoff = '2026-12-14T18:00:00Z'): { nfl: Record<string, NflGame>; ptg: Record<string, string> } {
  const nfl: Record<string, NflGame> = {}; const ptg: Record<string, string> = {};
  const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 33, 34];
  for (let i = 0; i < ids.length; i += 2) {
    const id = `G${week}-${i / 2}`;
    nfl[id] = { id, week, home: String(ids[i]), away: String(ids[i + 1]), homeScore: 0, awayScore: 0, state, detail: '', clock: '', quarter: state === 'in' ? 2 : 0, kickoff, progress: state === 'post' ? 1 : state === 'in' ? 0.5 : 0 };
    ptg[String(ids[i])] = id; ptg[String(ids[i + 1])] = id;
  }
  ptg['0'] = `G${week}-0`;
  return { nfl, ptg };
}

/** Build every team's period with the given totals (teamId -> total). */
export function allPeriods(sp: number, totals: Record<number, number>) {
  const out: Record<string, TeamPeriod> = {};
  for (const t of teams) out[String(t.id)] = period(t.id, sp, totals[t.id] ?? 100);
  return out;
}

export function ctx(now = new Date('2026-12-20T12:00:00Z'), o: Partial<BuildContext> = {}): BuildContext {
  return { config: config(), overrides: overrides(), settings: { alertsEnabled: true, reducedMotion: false, tvRotateSeconds: 12, alertCooldownSeconds: 8 }, sync: emptySync('espn'), now, ...o };
}
