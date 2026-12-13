import type { BracketMatchup, LeagueState, NflGame, PlayerLine, ScoringEvent, Team } from '../core/types';
import { SLOT_ORDER, STARTER_SLOTS } from '../core/constants';

export const fmt = (n: number | null | undefined, d = 2) => (n == null || Number.isNaN(n) ? '—' : n.toFixed(d));
export const signed = (n: number, d = 2) => `${n >= 0 ? '+' : ''}${n.toFixed(d)}`;

export function team(s: LeagueState, id: number | null | undefined): Team | undefined {
  return id == null ? undefined : s.teams.find((t) => t.id === id);
}
export const recordText = (t?: Team) => (t ? `${t.record.wins}-${t.record.losses}${t.record.ties ? `-${t.record.ties}` : ''}` : '');

/** Round shown on the broadcast right now: current round, or round 1 before the postseason. */
export function displayRound(s: LeagueState): number {
  if (s.currentRound) return s.currentRound;
  const allPost = s.bracket.matchups.flatMap((m) => m.scoringPeriods);
  return s.currentScoringPeriod > Math.max(...allPost) ? 2 : 1;
}
export function activeMatchups(s: LeagueState): BracketMatchup[] {
  const r = displayRound(s);
  const order = ['CH-R1-1', 'CH-R1-2', 'TB-R1-1', 'TB-R1-2', 'CH-F', 'CH-3', 'TB-F', 'KB-F'];
  return s.bracket.matchups.filter((m) => m.round === r && m.sides[0] && m.sides[1]).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
export function matchup(s: LeagueState, id: string | undefined | null) { return s.bracket.matchups.find((m) => m.id === id); }

/** The NFL week of the matchup we're currently showing (latest started week in the round). */
export function viewPeriod(s: LeagueState, m: BracketMatchup): number {
  const started = m.scoringPeriods.filter((p) => p <= s.currentScoringPeriod);
  return started.length ? started[started.length - 1] : m.scoringPeriods[0];
}
export function players(s: LeagueState, teamId: number, sp: number): PlayerLine[] {
  return s.periods[String(sp)]?.[String(teamId)]?.players ?? [];
}
const bySlot = (a: PlayerLine, b: PlayerLine) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot) || (b.projected ?? 0) - (a.projected ?? 0);
export const starters = (ps: PlayerLine[]) => ps.filter((p) => STARTER_SLOTS.has(p.slot)).sort(bySlot);
export const bench = (ps: PlayerLine[]) => ps.filter((p) => !STARTER_SLOTS.has(p.slot)).sort(bySlot);

export function gameFor(s: LeagueState, sp: number, proTeamId: number): NflGame | null {
  const gid = s.proTeamGame[String(sp)]?.[String(proTeamId)];
  return gid ? s.nfl[gid] ?? null : null;
}
export function matchupLine(g: NflGame | null, proTeam: string): string {
  if (!g) return proTeam === 'FA' ? 'Free agent' : `${proTeam} · schedule n/a`;
  const home = g.home === proTeam;
  const opp = home ? g.away : g.home;
  return `${proTeam} ${home ? 'vs' : '@'} ${opp}`;
}
export function gameStatus(g: NflGame | null): { text: string; state: 'pre' | 'in' | 'post' | 'none' } {
  if (!g) return { text: '', state: 'none' };
  if (g.estimated && g.state !== 'pre') return { text: g.state === 'in' ? 'In progress' : 'Final', state: g.state };
  if (g.state === 'post') return { text: `Final ${g.awayScore}-${g.homeScore}`, state: 'post' };
  if (g.state === 'in') return { text: g.detail || `Q${g.quarter} ${g.clock}`, state: 'in' };
  const d = new Date(g.kickoff);
  return { text: d.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }), state: 'pre' };
}
export function eventsForMatchup(s: LeagueState, m: BracketMatchup): ScoringEvent[] {
  return s.events.filter((e) => e.matchupId === m.id);
}
export function lastEventFor(s: LeagueState, playerId: number, sp: number): ScoringEvent | undefined {
  return s.events.find((e) => e.playerId === playerId && e.scoringPeriodId === sp);
}
export function isRecent(iso: string | null | undefined, ms = 20000) { return !!iso && Date.now() - Date.parse(iso) < ms; }

export function bracketTone(m: BracketMatchup): 'gold' | 'red' | 'steel' {
  return m.bracket === 'toilet' ? 'red' : m.bracket === 'third' || m.bracket === 'kicker' ? 'steel' : 'gold';
}
export function roundTitle(s: LeagueState) {
  const r = displayRound(s);
  const weeks = s.bracket.matchups.find((m) => m.round === r)?.scoringPeriods ?? [];
  return { round: r, weeks: weeks.length ? `WEEK ${weeks[0]}–${weeks[weeks.length - 1]}` : '', label: r === 2 ? 'PLAYOFFS · FINALS' : 'PLAYOFFS · ROUND 1' };
}
export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
export function shortName(name: string) {
  const parts = name.replace(/ (Jr\.|Sr\.|II|III|IV)$/, '').split(' ');
  if (name.endsWith('D/ST')) return name.replace(' D/ST', '');
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : name;
}
export function eventDescription(e: ScoringEvent) {
  if (e.play?.verified) return e.play.typeText;
  if (e.kind === 'correction') return 'Stat correction';
  return e.position === 'D/ST' ? 'Defensive scoring update' : 'Scoring update';
}
