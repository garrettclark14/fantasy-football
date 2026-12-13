/**
 * Broadcast alerts with explicit, measurable trigger criteria. Each alert type has
 * hysteresis (memory keys) so it fires once per crossing, never on every poll.
 * See docs/ALERTS.md for the plain-English table.
 */
import type { AlertType, BracketMatchup, BracketState, BroadcastAlert, ScoringEvent, Team } from './types';

export const ALERT_RULES: Record<AlertType, { title: string; criteria: string; priority: 1 | 2 | 3 }> = {
  TOUCHDOWN: { title: 'TOUCHDOWN', priority: 2, criteria: 'A starting player records a touchdown stat (verified play or stat change containing a TD).' },
  BIGGEST_PLAY: { title: 'BIGGEST PLAY OF THE DAY', priority: 2, criteria: 'A verified starter play beats the day\'s current best fantasy play (min 6.0 pts). Day = America/New_York calendar date.' },
  LEAD_CHANGE: { title: 'LEAD CHANGE', priority: 2, criteria: 'The cumulative leader of a live matchup flips (both teams have scored).' },
  UPSET_ALERT: { title: 'UPSET ALERT', priority: 2, criteria: 'In the championship bracket the lower seed leads by 10+ points while the matchup is live. Re-arms when the lead drops below 5.' },
  HEATING_UP: { title: 'HEATING UP', priority: 3, criteria: 'A starter scores 15+ fantasy points within a rolling 30 minutes. Once per player per day.' },
  NAIL_BITER: { title: 'NAIL-BITER', priority: 2, criteria: 'Live matchup margin is 5 points or less with 4 or fewer total players remaining (Kicker Bowl: 1 kicker left). Once per matchup.' },
  TOILET_WATCH: { title: 'TOILET WATCH', priority: 3, criteria: 'A Toilet Bowl round-1 team trails by 20+ (on course to advance to the Toilet Bowl final). Re-arms when the deficit falls below 10.' },
  CHOKE_ALERT: { title: 'CHOKE ALERT', priority: 2, criteria: 'A team that led its matchup by 20+ now trails.' },
  BENCH_REGRET: { title: 'BENCH REGRET', priority: 3, criteria: 'A bench player reaches 20+ points and outscores the lowest same-position starter by 10+. Once per player per week.' },
  COMEBACK_ALERT: { title: 'COMEBACK ALERT', priority: 2, criteria: 'A team that trailed its matchup by 20+ now leads.' },
  MATCHUP_FINAL: { title: 'MATCHUP FINAL', priority: 1, criteria: 'A matchup becomes official (all games final + reconciled).' },
  ADVANCEMENT_CLINCHED: { title: 'ADVANCEMENT CLINCHED', priority: 1, criteria: 'A championship semifinal becomes official; the winner advances.' },
  SAFE_FROM_TOILET: { title: 'SAFE FROM THE TOILET BOWL', priority: 1, criteria: 'A Toilet Bowl round-1 matchup becomes official; the winner escapes.' },
  TOILET_BOWL_CHAMPION: { title: 'TOILET BOWL CHAMPION', priority: 1, criteria: 'The Toilet Bowl final becomes official; the lower score takes the throne.' },
  LEAGUE_CHAMPION: { title: 'LEAGUE CHAMPION', priority: 1, criteria: 'The championship final becomes official.' },
};

export interface AlertArgs {
  prevBracket: BracketState | null;
  bracket: BracketState;
  newEvents: ScoringEvent[];
  recentEvents: ScoringEvent[]; // includes newEvents, newest first
  teams: Team[];
  memory: Record<string, number | string | boolean>;
  now: Date;
  simulated: boolean;
  dayOf: (iso: string) => string;
  biggestBefore: number;
  periodPlayers: (teamId: number, sp: number) => { slot: string; position: string; points: number; playerId: number; name: string }[];
}

export function detectAlerts(a: AlertArgs): BroadcastAlert[] {
  const out: BroadcastAlert[] = [];
  const nowIso = a.now.toISOString();
  const name = (id: number | null) => a.teams.find((t) => t.id === id)?.name ?? 'Unknown';
  const push = (type: AlertType, key: string, message: string, extra: Partial<BroadcastAlert> = {}) => {
    const id = `${type}:${key}`;
    if (a.memory[`fired:${id}`]) return;
    a.memory[`fired:${id}`] = true;
    out.push({ id, type, title: ALERT_RULES[type].title, message, priority: ALERT_RULES[type].priority,
      matchupId: null, teamId: null, playerId: null, createdAt: nowIso, simulated: a.simulated, ...extra });
  };

  // --- player-level alerts
  let best = a.biggestBefore;
  for (const e of [...a.newEvents].reverse()) {
    if (e.starter && e.touchdown && e.delta > 0) {
      push('TOUCHDOWN', e.id, `${e.playerName} (${e.proTeam}) ${e.play?.verified ? e.play.typeText : 'touchdown'} — +${e.delta.toFixed(2)} for ${name(e.teamId)}`,
        { matchupId: e.matchupId, teamId: e.teamId, playerId: e.playerId });
    }
    if (e.starter && e.kind === 'play' && e.delta >= 6 && e.delta > best) {
      best = e.delta;
      push('BIGGEST_PLAY', `${a.dayOf(e.occurredAt ?? e.detectedAt)}:${e.id}`, `${e.playerName}: ${e.play?.typeText ?? ''} — +${e.delta.toFixed(2)} pts for ${name(e.teamId)}`,
        { matchupId: e.matchupId, teamId: e.teamId, playerId: e.playerId });
    }
  }
  const windowStart = a.now.getTime() - 30 * 60 * 1000;
  const touched = new Set(a.newEvents.filter((e) => e.starter).map((e) => `${e.playerId}`));
  for (const pid of touched) {
    const evs = a.recentEvents.filter((e) => String(e.playerId) === pid && e.starter && Date.parse(e.occurredAt ?? e.detectedAt) >= windowStart);
    const sum = evs.reduce((s, e) => s + e.delta, 0);
    if (sum >= 15 && evs[0]) {
      const e = evs[0];
      push('HEATING_UP', `${a.dayOf(nowIso)}:${pid}`, `${e.playerName} has ${sum.toFixed(1)} pts in the last 30 minutes (${evs.length} plays)`,
        { matchupId: e.matchupId, teamId: e.teamId, playerId: e.playerId });
    }
  }
  for (const e of a.newEvents.filter((x) => !x.starter && x.delta > 0)) {
    if (e.playerTotal < 20) continue;
    const starters = a.periodPlayers(e.teamId, e.scoringPeriodId).filter((p) => p.position === e.position && !['BE', 'IR'].includes(p.slot));
    if (!starters.length) continue;
    const low = starters.reduce((m, p) => (p.points < m.points ? p : m));
    if (e.playerTotal - low.points >= 10) {
      push('BENCH_REGRET', `${e.scoringPeriodId}:${e.playerId}`, `${e.playerName} has ${e.playerTotal.toFixed(1)} on ${name(e.teamId)}'s bench — ${low.name} started with ${low.points.toFixed(1)}`,
        { teamId: e.teamId, playerId: e.playerId, matchupId: e.matchupId });
    }
  }

  // --- matchup-level alerts
  for (const m of a.bracket.matchups) {
    const [x, y] = m.sides;
    if (!x || !y) continue;
    const prev = a.prevBracket?.matchups.find((p) => p.id === m.id);
    const key = m.id;
    const diff = x.total - y.total; // + => x leads
    const maxLeadKey = `maxlead:${key}:${x.teamId}`, maxLeadKeyY = `maxlead:${key}:${y.teamId}`;
    if (m.status === 'live') {
      a.memory[maxLeadKey] = Math.max(Number(a.memory[maxLeadKey] ?? 0), diff);
      a.memory[maxLeadKeyY] = Math.max(Number(a.memory[maxLeadKeyY] ?? 0), -diff);
      if (prev && prev.leaderId && m.leaderId && prev.leaderId !== m.leaderId && x.total > 0 && y.total > 0) {
        const n = Number(a.memory[`lc:${key}`] ?? 0) + 1;
        a.memory[`lc:${key}`] = n;
        push('LEAD_CHANGE', `${key}:${n}`, `${name(m.leaderId)} takes the lead over ${name(m.leaderId === x.teamId ? y.teamId : x.teamId)} (${m.margin.toFixed(2)})`, { matchupId: key, teamId: m.leaderId });
      }
      for (const [lead, trail, d, kLead, kTrail] of [[x, y, diff, maxLeadKey, maxLeadKeyY], [y, x, -diff, maxLeadKeyY, maxLeadKey]] as const) {
        if (d > 0 && Number(a.memory[kTrail] ?? 0) >= 20) push('CHOKE_ALERT', `${key}:${trail.teamId}`, `${name(trail.teamId)} blew a ${Number(a.memory[kTrail]).toFixed(1)}-point lead`, { matchupId: key, teamId: trail.teamId });
        if (d > 0 && Number(a.memory[`maxtrail:${key}:${lead.teamId}`] ?? 0) >= 20) push('COMEBACK_ALERT', `${key}:${lead.teamId}`, `${name(lead.teamId)} erased a ${Number(a.memory[`maxtrail:${key}:${lead.teamId}`]).toFixed(1)}-point deficit and leads`, { matchupId: key, teamId: lead.teamId });
        a.memory[`maxtrail:${key}:${trail.teamId}`] = Math.max(Number(a.memory[`maxtrail:${key}:${trail.teamId}`] ?? 0), d);
        void kLead;
      }
      if (m.bracket === 'championship') {
        const under = x.seed > y.seed ? x : y, fav = under === x ? y : x;
        const lead = under.total - fav.total;
        const armed = a.memory[`upset-armed:${key}`] !== false;
        if (lead >= 10 && armed) {
          const n = Number(a.memory[`upset-n:${key}`] ?? 0) + 1; a.memory[`upset-n:${key}`] = n; a.memory[`upset-armed:${key}`] = false;
          push('UPSET_ALERT', `${key}:${n}`, `#${under.seed} ${name(under.teamId)} leads #${fav.seed} ${name(fav.teamId)} by ${lead.toFixed(2)}`, { matchupId: key, teamId: under.teamId });
        } else if (lead < 5) a.memory[`upset-armed:${key}`] = true;
      }
      if (m.bracket === 'toilet' && m.round === 1) {
        for (const [s, d] of [[x, -diff], [y, diff]] as const) {
          const k = `tw-armed:${key}:${s.teamId}`;
          if (d >= 20 && a.memory[k] !== false) {
            const n = Number(a.memory[`tw-n:${key}:${s.teamId}`] ?? 0) + 1; a.memory[`tw-n:${key}:${s.teamId}`] = n; a.memory[k] = false;
            push('TOILET_WATCH', `${key}:${s.teamId}:${n}`, `${name(s.teamId)} trails by ${d.toFixed(2)} — circling the drain`, { matchupId: key, teamId: s.teamId });
          } else if (d < 10) a.memory[k] = true;
        }
      }
      const remaining = x.playersRemaining + y.playersRemaining;
      // playersRemaining counts future weeks too, so <= 4 implies the round's last week.
      if (Math.abs(diff) <= 5 && remaining <= (m.bracket === 'kicker' ? 1 : 4)) push('NAIL_BITER', key, `${name(x.teamId)} vs ${name(y.teamId)} separated by ${Math.abs(diff).toFixed(2)} with ${remaining} players left`, { matchupId: key });
    }
    if (m.status === 'final' && prev?.status !== 'final') {
      const w = m.winnerId, l = m.loserId;
      push('MATCHUP_FINAL', key, `${name(w)} ${m.sides.find((s) => s?.teamId === w)!.total.toFixed(2)} – ${name(l)} ${m.sides.find((s) => s?.teamId === l)!.total.toFixed(2)}`, { matchupId: key, teamId: w });
      if (m.bracket === 'championship' && m.round === 1) push('ADVANCEMENT_CLINCHED', key, `${name(w)} advances to the championship`, { matchupId: key, teamId: w });
      if (m.bracket === 'toilet' && m.round === 1) push('SAFE_FROM_TOILET', key, `${name(w)} escapes. ${name(l)} advances to the Toilet Bowl Championship`, { matchupId: key, teamId: w });
      if (m.id === 'CH-F') push('LEAGUE_CHAMPION', key, `${name(w)} are your league champions`, { matchupId: key, teamId: w });
      if (m.id === 'TB-F') push('TOILET_BOWL_CHAMPION', key, `${name(l)} claims the Golden Throne`, { matchupId: key, teamId: l });
    }
  }
  return out;
}

export function isMatchupLive(m: BracketMatchup) { return m.status === 'live'; }
