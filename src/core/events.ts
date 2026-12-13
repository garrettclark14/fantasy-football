/**
 * Detects fantasy scoring changes between two snapshots and labels them.
 * Rules:
 *  - Official player points always come from stats (ESPN or simulator) via the scoring engine.
 *  - A change is labelled a *verified play* only if unconsumed NFL plays involving that
 *    athlete account for exactly the change (±0.05). Otherwise it is a *scoring update*.
 *  - Changes after the player's game is final are *stat corrections*.
 *  - Event ids are derived from (period, player, before, after) so re-processing the same
 *    snapshot never duplicates events.
 */
import type { NflGame, NflPlay, PlayerLine, ScoringEvent, ScoringItem, TeamPeriod } from './types';
import { STARTER_SLOTS, TOUCHDOWN_STATS } from './constants';
import { describePlay, playFantasyPoints } from './plays';
import { r2 } from './scoring';

export interface DetectArgs {
  prev: Record<string, Record<string, TeamPeriod>> | null;
  next: Record<string, Record<string, TeamPeriod>>;
  plays: Record<string, NflPlay[]>;
  consumed: Set<string>;
  nfl: Record<string, NflGame>;
  proTeamGame: Record<string, Record<string, string>>;
  matchupFor: (teamId: number, sp: number) => string | null;
  items: ScoringItem[];
  now: Date;
  simulated: boolean;
  knownIds: Set<string>;
}

function tdDelta(before: PlayerLine | undefined, after: PlayerLine): boolean {
  if (!after.stats) return false;
  return TOUCHDOWN_STATS.some((s) => (after.stats![s] ?? 0) > (before?.stats?.[s] ?? 0));
}

export function detectEvents(a: DetectArgs): ScoringEvent[] {
  const out: ScoringEvent[] = [];
  if (!a.prev) return out;
  const matched = new Set<string>(); // first snapshot is the baseline
  for (const [sp, teams] of Object.entries(a.next)) {
    const prevTeams = a.prev[sp];
    if (!prevTeams) continue; // new period appearing: baseline, not events
    for (const [teamId, tp] of Object.entries(teams)) {
      const ptp = prevTeams[teamId];
      if (!ptp) continue;
      const teamTotal = r2(tp.players.filter((p) => STARTER_SLOTS.has(p.slot)).reduce((s, p) => s + p.points, 0));
      for (const p of tp.players) {
        const before = ptp.players.find((x) => x.playerId === p.playerId);
        const prevPts = before?.points ?? 0;
        const delta = r2(p.points - prevPts);
        if (Math.abs(delta) < 0.005) continue;
        const gid = a.proTeamGame[sp]?.[String(p.proTeamId)] ?? null;
        const game = gid ? a.nfl[gid] : undefined;
        const base = {
          scoringPeriodId: Number(sp), playerId: p.playerId, playerName: p.name, position: p.position,
          proTeam: p.proTeam, proTeamId: p.proTeamId, teamId: Number(teamId), slot: p.slot,
          starter: STARTER_SLOTS.has(p.slot), teamPeriodTotal: teamTotal,
          matchupId: a.matchupFor(Number(teamId), Number(sp)), detectedAt: a.now.toISOString(),
          gameId: gid, simulated: a.simulated,
        };
        // Try to attribute to plays (not for D/ST, whose scoring is aggregate)
        const candidate: { play: NflPlay; pts: number; td: boolean }[] = [];
        if (gid && p.position !== 'D/ST') {
          for (const pl of a.plays[gid] ?? []) {
            if (a.consumed.has(pl.id)) continue;
            if (!pl.participants.some((x) => x.athleteId === String(p.playerId))) continue;
            const v = playFantasyPoints(pl, a.items).get(String(p.playerId));
            if (v && Math.abs(v.points) > 0.001) candidate.push({ play: pl, pts: v.points, td: v.touchdown });
          }
        }
        const sum = r2(candidate.reduce((s, c) => s + c.pts, 0));
        const isFinal = game?.state === 'post';
        if (candidate.length && Math.abs(sum - delta) <= 0.05) {
          let running = prevPts;
          for (const c of candidate) {
            running = r2(running + c.pts);
            const id = `${sp}-${p.playerId}-${c.play.id}`;
            if (a.knownIds.has(id)) continue;
            out.push({
              ...base, id, kind: 'play', delta: c.pts, playerTotal: running,
              occurredAt: c.play.wallclock, clock: c.play.quarter ? `Q${c.play.quarter} ${c.play.clock}` : null,
              play: { playId: c.play.id, text: c.play.text, typeText: describePlay(c.play, String(p.playerId)), yards: c.play.yards, touchdown: c.td, verified: true },
              touchdown: c.td,
            });
          }
        } else {
          const id = `${sp}-${p.playerId}-${prevPts}-${p.points}`;
          if (a.knownIds.has(id)) continue;
          out.push({
            ...base, id, kind: isFinal ? 'correction' : 'update', delta, playerTotal: p.points,
            occurredAt: null, clock: game && game.state === 'in' ? `Q${game.quarter} ${game.clock}` : null,
            play: null, touchdown: tdDelta(before, p),
          });
        }
        if (candidate.length && Math.abs(sum - delta) <= 0.05) for (const c of candidate) matched.add(c.play.id);
      }
    }
  }
  // A play can credit several athletes (QB + receiver), so consume only after all players.
  for (const id of matched) a.consumed.add(id);
  // Plays nobody matched are retired once they're old enough that ESPN's fantasy stats
  // must already include them (fantasy stats can lag the play-by-play feed by a few minutes).
  const cutoff = a.now.getTime() - 15 * 60 * 1000;
  for (const [gid, list] of Object.entries(a.plays)) {
    const final = a.nfl[gid]?.state === 'post';
    for (const pl of list) {
      const t = pl.wallclock ? Date.parse(pl.wallclock) : NaN;
      if (final || (!Number.isNaN(t) && t < cutoff)) a.consumed.add(pl.id);
    }
  }
  return out;
}
