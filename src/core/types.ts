export type Pos = 'QB' | 'RB' | 'WR' | 'TE' | 'K' | 'D/ST';
export type Slot = 'QB' | 'RB' | 'WR' | 'TE' | 'FLEX' | 'D/ST' | 'K' | 'BE' | 'IR';
export type DataMode = 'live' | 'simulation';

export interface ScoringItem { statId: number; points: number; pointsOverrides?: Record<string, number> }
export interface ScoringRules { items: ScoringItem[]; tieRule: string; playoffTieRule: string }

export interface TeamRecord {
  wins: number; losses: number; ties: number; pointsFor: number; pointsAgainst: number;
  streakType?: string; streakLength?: number;
}
export interface Team {
  id: number; name: string; abbrev: string; logo: string | null;
  owner: string; ownerFirst: string; seed: number; divisionId: number; record: TeamRecord;
  /** Seed as reported by ESPN, before any commissioner override. */
  espnSeed?: number;
}

export interface PlayerLine {
  playerId: number; name: string; position: Pos; proTeamId: number; proTeam: string;
  slot: Slot; injuryStatus: string | null;
  points: number; projected: number | null;
  stats?: Record<string, number>;
}
export interface TeamPeriod {
  teamId: number; scoringPeriodId: number; players: PlayerLine[];
  /** ESPN's official team total for the week, when provided. */
  officialTotal: number | null;
  /** Sum of starters computed by our deterministic engine. */
  computedTotal: number;
  projectedTotal: number | null;
}

export type GameState = 'pre' | 'in' | 'post';
export interface NflGame {
  id: string; week: number; home: string; away: string; homeScore: number; awayScore: number;
  state: GameState; detail: string; clock: string; quarter: number; kickoff: string;
  /** 0..1 portion of regulation elapsed (for remaining-projection math). */
  progress: number;
  possession?: string | null; redZone?: boolean;
  /** true when the NFL scoreboard was unreachable and state was derived from ESPN Fantasy's schedule (no NFL score/clock). */
  estimated?: boolean;
}

export interface PlayParticipant { type: string; athleteId: string }
export interface NflPlay {
  id: string; gameId: string; text: string; typeId: string; typeText: string;
  yards: number; scoringPlay: boolean; scoreValue: number; quarter: number; clock: string;
  wallclock: string | null; teamAbbrev?: string | null; participants: PlayParticipant[];
}
export interface PlayAttribution {
  playId: string; text: string; typeText: string; yards: number; touchdown: boolean;
  /** true only when the play's computed fantasy value reconciles with the official stat change. */
  verified: boolean;
}

export type EventKind = 'play' | 'update' | 'correction';
export interface ScoringEvent {
  id: string; kind: EventKind; scoringPeriodId: number;
  playerId: number; playerName: string; position: Pos; proTeam: string; proTeamId: number;
  teamId: number; slot: Slot; starter: boolean;
  delta: number; playerTotal: number; teamPeriodTotal: number;
  matchupId: string | null;
  detectedAt: string; occurredAt: string | null; gameId: string | null; clock: string | null;
  play: PlayAttribution | null; touchdown: boolean; simulated: boolean;
}

export type AlertType =
  | 'TOUCHDOWN' | 'BIGGEST_PLAY' | 'LEAD_CHANGE' | 'UPSET_ALERT' | 'HEATING_UP' | 'NAIL_BITER'
  | 'TOILET_WATCH' | 'CHOKE_ALERT' | 'BENCH_REGRET' | 'COMEBACK_ALERT' | 'MATCHUP_FINAL'
  | 'ADVANCEMENT_CLINCHED' | 'SAFE_FROM_TOILET' | 'TOILET_BOWL_CHAMPION' | 'LEAGUE_CHAMPION';
export interface BroadcastAlert {
  id: string; type: AlertType; title: string; message: string; priority: 1 | 2 | 3;
  matchupId: string | null; teamId: number | null; playerId: number | null;
  createdAt: string; simulated: boolean;
}

export type BracketKind = 'championship' | 'toilet' | 'third' | 'kicker';
export type MatchupStatus = 'pending' | 'upcoming' | 'live' | 'provisional' | 'final' | 'tie-review';
export interface MatchupSide {
  teamId: number; seed: number; total: number; byPeriod: Record<string, number>;
  projected: number | null; playersRemaining: number; playersTotal: number;
}
export interface BracketMatchup {
  id: string; bracket: BracketKind; round: number; label: string; scoringPeriods: number[];
  sides: [MatchupSide | null, MatchupSide | null];
  /** Where each side comes from, for display before it's decided. */
  sources: [string, string];
  status: MatchupStatus; winnerId: number | null; loserId: number | null;
  /** For toilet-bowl rounds the team that "advances" is the LOSER. */
  advancingTeamId: number | null; decidedBy: 'scores' | 'override' | null;
  leaderId: number | null; margin: number; winProbability: Record<string, number> | null;
  note: string | null;
}
export interface BracketState {
  matchups: BracketMatchup[];
  champion: number | null; runnerUp: number | null; thirdPlace: number | null; fifthPlace: number | null;
  toiletChampion: number | null;
}

export interface SyncEndpointStatus { ok: boolean; at: string; ms: number; status: number | null; error?: string | null }
export interface SyncStatus {
  source: 'espn' | 'simulation'; lastAttemptAt: string | null; lastSuccessAt: string | null;
  lastError: string | null; consecutiveFailures: number; stale: boolean; staleAfterMs: number;
  pollIntervalMs: number; nextPollAt: string | null; liveGames: number;
  reconciliation: { ok: boolean; mismatches: { teamId: number; scoringPeriodId: number; official: number; computed: number }[] };
  endpoints: Record<string, SyncEndpointStatus>;
  /** When anyone may press the public Refresh button again (shared 30 s cooldown). */
  refreshAvailableAt?: string | null;
}

export interface FeaturedPlay { event: ScoringEvent; label: 'verified-play' | 'scoring-update'; day: string }
export interface AwardEntry { id: string; title: string; description: string; teamId: number | null; playerId: number | null; value: string | null; detail: string | null }
export interface HistoryEntry { season: number; teamId: number | null; teamName: string; owner: string; score?: string | null; note?: string | null; verified: boolean }

export interface LeagueState {
  schemaVersion: 1;
  mode: DataMode;
  generatedAt: string;
  sequence: number;
  league: { id: number; season: number; name: string; brand: string; brandSub: string };
  currentScoringPeriod: number;
  currentRound: number;
  teams: Team[];
  periods: Record<string, Record<string, TeamPeriod>>;
  nfl: Record<string, NflGame>;
  /** scoringPeriod -> proTeamId -> gameId */
  proTeamGame: Record<string, Record<string, string>>;
  regularSeason: { id: number; period: number; homeId: number; homePoints: number; awayId: number; awayPoints: number }[];
  bracket: BracketState;
  events: ScoringEvent[];
  alerts: BroadcastAlert[];
  lastScorer: { byMatchup: Record<string, ScoringEvent>; byTeam: Record<string, ScoringEvent> };
  biggestPlay: { starter: FeaturedPlay | null; bench: FeaturedPlay | null; day: string };
  awards: AwardEntry[];
  history: { hallOfFame: HistoryEntry[]; hallOfShame: HistoryEntry[] };
  sync: SyncStatus;
  settings: BroadcastSettings;
  simulation: { active: boolean; scenario: string | null; clock: string | null; speed: number } | null;
  /** Internal bookkeeping (play ids already attributed, alert hysteresis). */
  meta: { consumedPlays: string[]; alertMemory: Record<string, number | string | boolean>; lastFetchedAt: string | null };
}

export interface BroadcastSettings {
  alertsEnabled: boolean; reducedMotion: boolean; tvRotateSeconds: number; alertCooldownSeconds: number;
}
