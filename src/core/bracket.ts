/**
 * Custom two-bracket postseason engine.
 *  - Road to Glory (championship): winners advance; final winner = league champion.
 *  - Road to the Throne (toilet bowl): LOSERS advance; lower cumulative score in the
 *    final = Toilet Bowl Champion. ESPN's consolation ladder is deliberately ignored.
 * Each round is the cumulative score across the round's scoring periods (two NFL weeks).
 * Nothing advances until every NFL game in the round is final AND the round is
 * reconciled (stat-correction window elapsed, or commissioner finalized).
 */
import type { SeasonConfig, Overrides } from './config';
import type { BracketMatchup, BracketState, MatchupSide, MatchupStatus, NflGame, PlayerLine, Team, TeamPeriod } from './types';
import { STARTER_SLOTS } from './constants';
import { r2 } from './scoring';

export interface BracketInput {
  config: SeasonConfig;
  overrides: Overrides;
  teams: Team[];
  periods: Record<string, Record<string, TeamPeriod>>;
  nfl: Record<string, NflGame>;
  proTeamGame: Record<string, Record<string, string>>;
  currentScoringPeriod: number;
  now: Date;
}

const GAME_LENGTH_MS = 3.5 * 3600 * 1000;
const PLAYER_SD = 7; // typical single-game fantasy std-dev used by the win-probability model

export function teamPeriodTotal(input: Pick<BracketInput, 'periods' | 'overrides'>, teamId: number, sp: number): number {
  const tp = input.periods[String(sp)]?.[String(teamId)];
  const base = tp ? (tp.officialTotal ?? tp.computedTotal) : 0;
  const adj = input.overrides.scoreAdjustments
    .filter((a) => a.teamId === teamId && a.scoringPeriodId === sp)
    .reduce((s, a) => s + a.delta, 0);
  return r2(base + adj);
}

export function gameForPlayer(input: Pick<BracketInput, 'nfl' | 'proTeamGame'>, sp: number, p: PlayerLine): NflGame | null {
  const gid = input.proTeamGame[String(sp)]?.[String(p.proTeamId)];
  return gid ? input.nfl[gid] ?? null : null;
}

/** Week status from the NFL games we know about for that scoring period. */
export function periodState(input: BracketInput, sp: number): { started: boolean; complete: boolean; lastGameEnd: number | null } {
  const games = Object.values(input.nfl).filter((g) => g.week === sp);
  if (games.length === 0) {
    // No NFL schedule loaded: fall back on ESPN's period pointer.
    const complete = sp < input.currentScoringPeriod;
    return { started: sp <= input.currentScoringPeriod && hasAnyPoints(input, sp), complete, lastGameEnd: null };
  }
  const started = games.some((g) => g.state !== 'pre');
  const complete = games.every((g) => g.state === 'post');
  const lastGameEnd = Math.max(...games.map((g) => new Date(g.kickoff).getTime() + GAME_LENGTH_MS));
  return { started, complete, lastGameEnd };
}

function hasAnyPoints(input: BracketInput, sp: number) {
  return Object.values(input.periods[String(sp)] ?? {}).some((tp) => tp.players.some((p) => p.points !== 0));
}

function latestRoster(input: BracketInput, teamId: number, upTo: number): TeamPeriod | null {
  const keys = Object.keys(input.periods).map(Number).filter((k) => k <= upTo).sort((a, b) => b - a);
  for (const k of keys) { const tp = input.periods[String(k)]?.[String(teamId)]; if (tp) return tp; }
  // fall back to the earliest future period we have
  const fut = Object.keys(input.periods).map(Number).sort((a, b) => a - b);
  for (const k of fut) { const tp = input.periods[String(k)]?.[String(teamId)]; if (tp) return tp; }
  return null;
}

const K_SLOT = 'K';
/** Kicker Bowl score for one week: only the starting kicker(s) count. */
export function kickerPeriodTotal(input: Pick<BracketInput, 'periods'>, teamId: number, sp: number): number {
  const tp = input.periods[String(sp)]?.[String(teamId)];
  return r2((tp?.players ?? []).filter((p) => p.slot === K_SLOT).reduce((s, p) => s + p.points, 0));
}

export function buildSide(input: BracketInput, teamId: number, seed: number, periods: number[], kickerOnly = false): MatchupSide & { variance: number } {
  const counts = (p: PlayerLine) => (kickerOnly ? p.slot === K_SLOT : STARTER_SLOTS.has(p.slot));
  const byPeriod: Record<string, number> = {};
  let total = 0, projected = 0, remaining = 0, variance = 0, haveProj = false;
  // Lineup size comes from the actual roster (this league: QB, 2 RB, 2 WR, TE, 2 FLEX, D/ST, K = 10).
  const lr0 = latestRoster(input, teamId, input.currentScoringPeriod);
  const starterCount = kickerOnly ? 1 : lr0 ? lr0.players.filter((p) => STARTER_SLOTS.has(p.slot)).length : 10;
  for (const sp of periods) {
    const t = kickerOnly ? kickerPeriodTotal(input, teamId, sp) : teamPeriodTotal(input, teamId, sp);
    byPeriod[String(sp)] = t;
    total += t;
    const tp = input.periods[String(sp)]?.[String(teamId)];
    if (tp) {
      let periodProj = t;
      for (const p of tp.players) {
        if (!counts(p)) continue;
        const g = gameForPlayer(input, sp, p);
        const state = g?.state ?? (sp < input.currentScoringPeriod ? 'post' : 'pre');
        const frac = state === 'post' ? 0 : state === 'pre' ? 1 : 1 - (g?.progress ?? 0);
        if (state !== 'post') remaining++;
        if (p.projected != null) { haveProj = true; periodProj += p.projected * frac; }
        variance += PLAYER_SD * PLAYER_SD * frac;
      }
      projected += periodProj;
    } else {
      // future week: estimate from the most recent roster's projections
      const lr = latestRoster(input, teamId, sp);
      remaining += starterCount;
      variance += PLAYER_SD * PLAYER_SD * starterCount;
      if (kickerOnly) {
        const k = lr?.players.find((p) => p.slot === K_SLOT);
        if (k?.projected != null) { haveProj = true; projected += k.projected; }
      } else if (lr?.projectedTotal != null) { haveProj = true; projected += lr.projectedTotal; }
    }
  }
  return {
    teamId, seed, total: r2(total), byPeriod,
    projected: haveProj ? r2(projected) : null,
    playersRemaining: remaining, playersTotal: starterCount * periods.length, variance,
  };
}

function normCdf(x: number) {
  // Abramowitz-Stegun approximation
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

function seedToTeam(input: BracketInput): Map<number, number> {
  const m = new Map<number, number>();
  for (const t of input.teams) {
    const s = input.overrides.seeds[String(t.id)] ?? t.seed;
    if (s) m.set(s, t.id);
  }
  return m;
}

export function roundStatus(input: BracketInput, round: number, periods: number[]): { status: MatchupStatus; reconciled: boolean } {
  const states = periods.map((sp) => periodState(input, sp));
  const started = states.some((s) => s.started);
  const complete = states.every((s) => s.complete);
  if (!started && !complete) return { status: 'upcoming', reconciled: false };
  if (!complete) return { status: 'live', reconciled: false };
  if (input.overrides.heldRounds.includes(round)) return { status: 'provisional', reconciled: false };
  if (input.overrides.finalizedRounds.includes(round)) return { status: 'final', reconciled: true };
  if (input.config.reconcileHours <= 0) return { status: 'final', reconciled: true };
  const last = Math.max(...states.map((s) => s.lastGameEnd ?? 0));
  const elapsedH = last ? (input.now.getTime() - last) / 3600000 : Infinity;
  const espnMovedOn = input.currentScoringPeriod > Math.max(...periods);
  if (elapsedH >= input.config.reconcileHours && (espnMovedOn || last > 0)) return { status: 'final', reconciled: true };
  return { status: 'provisional', reconciled: false };
}

function makeMatchup(
  input: BracketInput, id: string, bracket: BracketMatchup['bracket'], round: number, label: string,
  periods: number[], a: { teamId: number; seed: number } | null, b: { teamId: number; seed: number } | null,
  sources: [string, string],
): BracketMatchup {
  const forced = input.overrides.matchupTeams[id];
  const seedOf = (tid: number) => input.overrides.seeds[String(tid)] ?? input.teams.find((t) => t.id === tid)?.seed ?? 0;
  if (forced) { a = { teamId: forced[0], seed: seedOf(forced[0]) }; b = { teamId: forced[1], seed: seedOf(forced[1]) }; }
  const base: BracketMatchup = {
    id, bracket, round, label, scoringPeriods: periods, sides: [null, null], sources,
    status: 'pending', winnerId: null, loserId: null, advancingTeamId: null, decidedBy: null,
    leaderId: null, margin: 0, winProbability: null, note: null,
  };
  if (!a || !b) return base;
  const sa = buildSide(input, a.teamId, a.seed, periods, bracket === 'kicker');
  const sb = buildSide(input, b.teamId, b.seed, periods, bracket === 'kicker');
  const { variance: va, ...sideA } = sa;
  const { variance: vb, ...sideB } = sb;
  base.sides = [sideA, sideB];
  const { status } = roundStatus(input, round, periods);
  base.status = status;
  base.margin = r2(Math.abs(sideA.total - sideB.total));
  base.leaderId = sideA.total === sideB.total ? null : sideA.total > sideB.total ? a.teamId : b.teamId;

  // win probability (model estimate) — "win" = higher score, even in the toilet bowl
  if (status === 'live' || status === 'upcoming') {
    const pa = sideA.projected ?? sideA.total, pb = sideB.projected ?? sideB.total;
    const sd = Math.sqrt(va + vb);
    const p = sd < 0.01 ? (pa === pb ? 0.5 : pa > pb ? 1 : 0) : normCdf((pa - pb) / sd);
    base.winProbability = { [a.teamId]: Math.round(p * 1000) / 1000, [b.teamId]: Math.round((1 - p) * 1000) / 1000 };
  }

  const forcedWinner = input.overrides.winners[id];
  if (status === 'final' || (forcedWinner && status === 'provisional')) {
    let hi: number | null = null;
    if (forcedWinner && (forcedWinner === a.teamId || forcedWinner === b.teamId)) { hi = forcedWinner; base.decidedBy = 'override'; }
    else if (sideA.total !== sideB.total) { hi = sideA.total > sideB.total ? a.teamId : b.teamId; base.decidedBy = 'scores'; }
    else if (input.config.tieRule === 'higher-seed') { hi = a.seed < b.seed ? a.teamId : b.teamId; base.decidedBy = 'scores'; base.note = 'Tie broken by higher seed'; }
    if (hi == null) { base.status = 'tie-review'; base.note = 'Tied — awaiting commissioner resolution'; return base; }
    base.status = 'final';
    base.winnerId = hi;
    base.loserId = hi === a.teamId ? b.teamId : a.teamId;
    base.advancingTeamId = bracket === 'toilet' && round === 1 ? base.loserId : bracket === 'championship' && round === 1 ? base.winnerId : null;
  }
  return base;
}

export function computeBracket(input: BracketInput): BracketState {
  const { config } = input;
  const seeds = seedToTeam(input);
  const r1 = config.rounds.find((r) => r.round === 1)!.scoringPeriods;
  const r2p = config.rounds.find((r) => r.round === 2)!.scoringPeriods;
  const S = (seed: number) => (seeds.has(seed) ? { teamId: seeds.get(seed)!, seed } : null);
  const matchups: BracketMatchup[] = [];

  const ch = config.championship.round1.map(([x, y], i) =>
    makeMatchup(input, `CH-R1-${i + 1}`, 'championship', 1, 'Road to Glory · Semifinal', r1, S(x), S(y), [`Seed ${x}`, `Seed ${y}`]));
  const tb = config.toilet.round1.map(([x, y], i) =>
    makeMatchup(input, `TB-R1-${i + 1}`, 'toilet', 1, 'Road to the Throne · Round 1', r1, S(x), S(y), [`Seed ${x}`, `Seed ${y}`]));
  matchups.push(...ch, ...tb);

  const side = (m: BracketMatchup, who: 'winner' | 'loser') => {
    const id = who === 'winner' ? m.winnerId : m.loserId;
    if (!id) return null;
    const s = m.sides.find((x) => x?.teamId === id)!;
    return { teamId: id, seed: s.seed };
  };
  const desc = (m: BracketMatchup, who: string) => `${who} of ${m.sources[0].replace('Seed ', '#')} vs ${m.sources[1].replace('Seed ', '#')}`;

  const chFinal = makeMatchup(input, 'CH-F', 'championship', 2, 'Road to Glory · Championship', r2p,
    side(ch[0], 'winner'), side(ch[1], 'winner'), [desc(ch[0], 'Winner'), desc(ch[1], 'Winner')]);
  matchups.push(chFinal);
  let third: BracketMatchup | null = null;
  if (config.championship.thirdPlaceGame) {
    third = makeMatchup(input, 'CH-3', 'third', 2, 'Road to Glory · Third-Place Game', r2p,
      side(ch[0], 'loser'), side(ch[1], 'loser'), [desc(ch[0], 'Loser'), desc(ch[1], 'Loser')]);
    matchups.push(third);
  }
  const tbFinal = makeMatchup(input, 'TB-F', 'toilet', 2, 'Road to the Throne · Toilet Bowl Championship', r2p,
    side(tb[0], 'loser'), side(tb[1], 'loser'), [desc(tb[0], 'Loser'), desc(tb[1], 'Loser')]);
  matchups.push(tbFinal);
  let kicker: BracketMatchup | null = null;
  if (config.toilet.kickerBowl) {
    // The two teams that escaped the toilet bowl play for 5th place, kickers only.
    kicker = makeMatchup(input, 'KB-F', 'kicker', 2, 'Kicker Bowl · 5th Place', r2p,
      side(tb[0], 'winner'), side(tb[1], 'winner'), [desc(tb[0], 'Winner'), desc(tb[1], 'Winner')]);
    matchups.push(kicker);
  }

  return {
    matchups,
    champion: chFinal.status === 'final' ? chFinal.winnerId : null,
    runnerUp: chFinal.status === 'final' ? chFinal.loserId : null,
    thirdPlace: third?.status === 'final' ? third.winnerId : null,
    fifthPlace: kicker?.status === 'final' ? kicker.winnerId : null,
    // Lower cumulative score in the toilet bowl final takes the throne.
    toiletChampion: tbFinal.status === 'final' ? tbFinal.loserId : null,
  };
}

/** Which matchup a team is currently playing in (latest round it appears in). */
export function activeMatchupForTeam(b: BracketState, teamId: number, round?: number): BracketMatchup | null {
  const ms = b.matchups.filter((m) => m.sides.some((s) => s?.teamId === teamId) && (round == null || m.round === round));
  return ms.sort((x, y) => y.round - x.round)[0] ?? null;
}
