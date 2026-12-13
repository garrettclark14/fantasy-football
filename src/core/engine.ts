/**
 * The single deterministic pipeline: snapshot in -> full broadcast state out.
 * Used identically by live ESPN ingestion and by the game-day simulator, so the
 * simulator exercises the real code paths.
 */
import type { BroadcastSettings, DataMode, FeaturedPlay, LeagueState, NflGame, NflPlay, ScoringEvent, ScoringRules, SyncStatus, Team, TeamPeriod } from './types';
import type { Overrides, SeasonConfig } from './config';
import { computeBracket, activeMatchupForTeam } from './bracket';
import { detectEvents } from './events';
import { detectAlerts } from './alerts';
import { computeAwards, lastScorers } from './awards';

export interface IngestSnapshot {
  mode: DataMode;
  fetchedAt: string;
  teams: Team[];
  rules: ScoringRules;
  currentScoringPeriod: number;
  periods: Record<string, Record<string, TeamPeriod>>;
  nfl: Record<string, NflGame>;
  proTeamGame: Record<string, Record<string, string>>;
  plays: Record<string, NflPlay[]>;
  regularSeason: LeagueState['regularSeason'];
  simulation?: LeagueState['simulation'];
}

export interface BuildContext {
  config: SeasonConfig; overrides: Overrides; settings: BroadcastSettings; sync: SyncStatus; now: Date;
}

export const MAX_EVENTS = 400;
export const MAX_ALERTS = 120;

export function dayKey(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

export function emptySync(source: SyncStatus['source']): SyncStatus {
  return { source, lastAttemptAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0, stale: true, staleAfterMs: 180000,
    pollIntervalMs: 60000, nextPollAt: null, liveGames: 0, reconciliation: { ok: true, mismatches: [] }, endpoints: {} };
}

export function roundForPeriod(config: SeasonConfig, sp: number): number {
  return config.rounds.find((r) => r.scoringPeriods.includes(sp))?.round ?? 0;
}

export function buildState(prevIn: LeagueState | null, snap: IngestSnapshot, ctx: BuildContext): LeagueState {
  // Never let simulated data and live data mix: switching modes starts a fresh baseline.
  const prev = prevIn && prevIn.mode === snap.mode ? prevIn : null;
  // Out-of-order protection: an older snapshot never overwrites a newer one.
  if (prev?.meta.lastFetchedAt && Date.parse(snap.fetchedAt) < Date.parse(prev.meta.lastFetchedAt)) {
    return { ...prev, sync: ctx.sync, settings: ctx.settings };
  }
  const { config, overrides, now } = ctx;
  const periods = { ...(prev?.periods ?? {}), ...snap.periods };
  const nfl = { ...(prev?.nfl ?? {}), ...snap.nfl };
  const proTeamGame = { ...(prev?.proTeamGame ?? {}), ...snap.proTeamGame };
  const teams = snap.teams.map((t) => { const espnSeed = t.espnSeed ?? t.seed; return { ...t, espnSeed, seed: overrides.seeds[String(t.id)] ?? espnSeed }; });

  const bracketInput = { config, overrides, teams, periods, nfl, proTeamGame, currentScoringPeriod: snap.currentScoringPeriod, now };
  const bracket = computeBracket(bracketInput);

  const memory = { ...(prev?.meta.alertMemory ?? {}) };
  const consumed = new Set(prev?.meta.consumedPlays ?? []);
  if (!prev) for (const list of Object.values(snap.plays)) for (const p of list) consumed.add(p.id); // baseline
  const knownIds = new Set((prev?.events ?? []).map((e) => e.id));
  const newEvents = detectEvents({
    prev: prev ? prev.periods : null, next: snap.periods, plays: snap.plays, consumed, nfl, proTeamGame,
    matchupFor: (teamId, sp) => activeMatchupForTeam(bracket, teamId, roundForPeriod(config, sp))?.id ?? null,
    items: snap.rules.items, now, simulated: snap.mode === 'simulation', knownIds,
  });
  // newest first; stable order by occurrence
  newEvents.sort((a, b) => Date.parse(b.occurredAt ?? b.detectedAt) - Date.parse(a.occurredAt ?? a.detectedAt));
  const events = [...newEvents, ...(prev?.events ?? [])].slice(0, MAX_EVENTS);

  const today = dayKey(now.toISOString(), config.timezone);
  const biggestPlay = computeBiggest(events, today, config.timezone);
  const prevBest = prev?.biggestPlay.day === today && prev.biggestPlay.starter?.label === 'verified-play' ? prev.biggestPlay.starter.event.delta : 0;

  const newAlerts = ctx.settings.alertsEnabled ? detectAlerts({
    prevBracket: prev?.bracket ?? null, bracket, newEvents, recentEvents: events, teams, memory, now,
    simulated: snap.mode === 'simulation', dayOf: (iso) => dayKey(iso, config.timezone), biggestBefore: prevBest,
    periodPlayers: (teamId, sp) => periods[String(sp)]?.[String(teamId)]?.players ?? [],
  }) : [];
  // On a fresh baseline we only prime alert memory; we don't announce stale situations.
  if (!prev) newAlerts.length = 0;
  const alerts = [...newAlerts.reverse(), ...(prev?.alerts ?? [])].slice(0, MAX_ALERTS);

  const consumedArr = [...consumed].slice(-4000);
  const sync = { ...ctx.sync, reconciliation: reconcile(snap.periods) };
  const currentRound = roundForPeriod(config, snap.currentScoringPeriod) || (snap.currentScoringPeriod > Math.max(...config.rounds.flatMap((r) => r.scoringPeriods)) ? config.rounds.length : 0);

  const partial = {
    teams, periods, regularSeason: snap.regularSeason, bracket, biggestPlay, events,
    meta: { consumedPlays: consumedArr, alertMemory: memory, lastFetchedAt: snap.fetchedAt },
  };
  const hallOfFame = [
    ...overrides.history.hallOfFame.map((h) => ({ ...h, teamId: null, verified: true })),
    ...(bracket.champion ? [{ season: config.season, teamId: bracket.champion, teamName: teams.find((t) => t.id === bracket.champion)!.name, owner: teams.find((t) => t.id === bracket.champion)!.owner, score: finalScore(bracket, 'CH-F'), note: snap.mode === 'simulation' ? 'SIMULATION — not a real result' : null, verified: snap.mode === 'live' }] : []),
  ];
  const hallOfShame = [
    ...overrides.history.hallOfShame.map((h) => ({ ...h, teamId: null, verified: true })),
    ...(bracket.toiletChampion ? [{ season: config.season, teamId: bracket.toiletChampion, teamName: teams.find((t) => t.id === bracket.toiletChampion)!.name, owner: teams.find((t) => t.id === bracket.toiletChampion)!.owner, score: finalScore(bracket, 'TB-F'), note: snap.mode === 'simulation' ? 'SIMULATION — not a real result' : null, verified: snap.mode === 'live' }] : []),
  ];
  return {
    schemaVersion: 1,
    mode: snap.mode,
    generatedAt: now.toISOString(),
    sequence: (prev?.sequence ?? 0) + 1,
    league: { id: config.leagueId, season: config.season, name: config.leagueName, brand: config.brand, brandSub: config.brandSub },
    currentScoringPeriod: snap.currentScoringPeriod,
    currentRound,
    nfl, proTeamGame, alerts,
    lastScorer: lastScorers(events),
    awards: computeAwards(partial as never),
    history: { hallOfFame, hallOfShame },
    sync, settings: ctx.settings,
    simulation: snap.simulation ?? null,
    ...partial,
  };
}

function finalScore(b: LeagueState['bracket'], id: string) {
  const m = b.matchups.find((x) => x.id === id);
  if (!m || !m.sides[0] || !m.sides[1]) return null;
  return `${m.sides[0].total.toFixed(2)} – ${m.sides[1].total.toFixed(2)}`;
}

function reconcile(periods: Record<string, Record<string, TeamPeriod>>) {
  const mismatches: SyncStatus['reconciliation']['mismatches'] = [];
  for (const [sp, teams] of Object.entries(periods)) for (const tp of Object.values(teams)) {
    if (tp.officialTotal != null && Math.abs(tp.officialTotal - tp.computedTotal) > 0.011) {
      mismatches.push({ teamId: tp.teamId, scoringPeriodId: Number(sp), official: tp.officialTotal, computed: tp.computedTotal });
    }
  }
  return { ok: mismatches.length === 0, mismatches };
}

export function computeBiggest(events: ScoringEvent[], today: string, tz: string): LeagueState['biggestPlay'] {
  const todays = events.filter((e) => e.delta > 0 && dayKey(e.occurredAt ?? e.detectedAt, tz) === today);
  const pick = (starter: boolean): FeaturedPlay | null => {
    // Starters on league rosters only (events are only created for rostered players). For the headline
    // award only real NFL plays count, not unmatched stat updates.
    const pool = todays.filter((e) => e.starter === starter);
    const verifiedOnly = starter;
    const verified = pool.filter((e) => e.kind === 'play' && e.play?.verified);
    const best = (arr: ScoringEvent[]) => arr.reduce<ScoringEvent | null>((m, e) => (!m || e.delta > m.delta ? e : m), null);
    const v = best(verified);
    if (v) return { event: v, label: 'verified-play', day: today };
    if (verifiedOnly) return null;
    const u = best(pool.filter((e) => e.kind === 'update'));
    return u ? { event: u, label: 'scoring-update', day: today } : null;
  };
  return { starter: pick(true), bench: pick(false), day: today };
}
