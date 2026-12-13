/**
 * Season configuration. Everything that changes season-to-season lives here so a
 * future season only needs a new SeasonConfig (or commissioner edits in Admin).
 */
export interface BracketRoundConfig { round: number; scoringPeriods: number[] }
export interface SeasonConfig {
  leagueId: number;
  season: number;
  leagueName: string;
  /** Big word in the logo, e.g. "SUNDAY" renders as "SUNDAY REDZONE". */
  brand: string;
  /** Small line under the logo word, e.g. "LEGENDS FFL" (last word is drawn in red). */
  brandSub: string;
  timezone: string; // used for "day" boundaries (Biggest Play of the Day)
  rounds: BracketRoundConfig[];
  /** Seeds for round-1 pairings. Teams are resolved via seed (ESPN playoffSeed unless overridden). */
  championship: { round1: [number, number][]; thirdPlaceGame: boolean };
  toilet: { round1: [number, number][]; /** losers advance; lowest cumulative score in the final is champion */
    /** KICKER BOWL (5th place): the two round-1 winners; only each team's starting K scores. */
    kickerBowl: boolean };
  /** Hours after the last NFL game of a round before results auto-finalize (stat-correction window). */
  reconcileHours: number;
  /** How ties are handled when ESPN has no tie rule: 'commissioner' flags for manual resolution. */
  tieRule: 'commissioner' | 'higher-seed';
}

/**
 * Generic defaults. The real league is set in redzone.config.json (written by `npm run setup`)
 * or with environment variables; see src/server/leagueConfig.ts.
 */
export const DEFAULT_CONFIG: SeasonConfig = {
  leagueId: 0,
  season: 2026,
  leagueName: 'Fantasy Football League',
  brand: 'FANTASY',
  brandSub: 'PLAYOFF CENTRAL',
  timezone: 'America/New_York',
  rounds: [
    { round: 1, scoringPeriods: [14, 15] },
    { round: 2, scoringPeriods: [16, 17] },
  ],
  championship: { round1: [[1, 4], [2, 3]], thirdPlaceGame: true },
  toilet: { round1: [[5, 8], [6, 7]], kickerBowl: false },
  reconcileHours: 36,
  tieRule: 'commissioner',
};

/** Commissioner overrides. Every change is recorded in the audit log by the server. */
export interface Overrides {
  seeds: Record<string, number>; // teamId -> seed
  scoreAdjustments: { teamId: number; scoringPeriodId: number; delta: number; reason: string }[];
  /** Force a matchup's winner (tie resolution / bracket correction). */
  winners: Record<string, number>; // matchupId -> winning teamId (by score semantics, i.e. higher score side)
  /** Force teams into a matchup slot: matchupId -> [teamIdA, teamIdB] */
  matchupTeams: Record<string, [number, number]>;
  /** Commissioner marks a round as reconciled/official before the auto window. */
  finalizedRounds: number[];
  /** Commissioner can hold a round open (e.g. pending stat correction). */
  heldRounds: number[];
  history: { hallOfFame: { season: number; teamName: string; owner: string; score?: string; note?: string }[]; hallOfShame: { season: number; teamName: string; owner: string; score?: string; note?: string }[] };
}
export const EMPTY_OVERRIDES: Overrides = {
  seeds: {}, scoreAdjustments: [], winners: {}, matchupTeams: {}, finalizedRounds: [], heldRounds: [],
  history: { hallOfFame: [], hallOfShame: [] },
};
