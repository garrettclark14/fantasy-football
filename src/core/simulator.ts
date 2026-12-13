/**
 * Synthetic NFL game-day simulator. Generates NFL games, plays (in the same shape as
 * ESPN's play-by-play feed) and per-player stat lines for the league's REAL rosters,
 * then scores them with the league's REAL scoring rules through the same engine used
 * for live data. Everything it produces is flagged mode="simulation" and must never
 * be presented as actual league results.
 */
import type { NflGame, NflPlay, PlayerLine, ScoringRules, Team, TeamPeriod } from './types';
import type { IngestSnapshot } from './engine';
import type { LeagueFixture } from './fixture';
import { fixtureRegularSeason, fixtureRoster, fixtureRules, fixtureTeams } from './fixture';
import { PRO_TEAMS, STARTER_SLOTS } from './constants';
import { buildTeamPeriod } from './espn';
import { positionSlotKey, scoreStats } from './scoring';

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SimPlayer { id: number; short: string; pos: string; weight: number }
interface SimGame {
  id: string; week: number; homeId: number; awayId: number; homeScore: number; awayScore: number;
  state: 'pre' | 'in' | 'post'; playNo: number; totalPlays: number; startTick: number; kickoff: string;
  offense: number; yardsToGo: number; driveLeft: number; yardsAllowed: Record<number, number>;
}

const NFL_TEAM_IDS = Object.keys(PRO_TEAMS).map(Number).filter((n) => n > 0);

const POSITION_ID: Record<string, number> = { QB: 1, RB: 2, WR: 3, TE: 4, K: 5, 'D/ST': 16 };

/** weeks: first and last NFL week of the postseason (defaults to 14-17). */
export interface SimulatorOptions { seed?: number; playsPerTick?: number; waveGapTicks?: number; weeks?: [number, number] }

export class GameDaySimulator {
  readonly rules: ScoringRules;
  readonly teams: Team[];
  readonly regularSeason: IngestSnapshot['regularSeason'];
  readonly firstWeek: number;
  readonly lastWeek: number;
  week: number;
  tickNo = 0;
  playsPerTick: number;
  private rng: () => number;
  private baseRosters = new Map<number, PlayerLine[]>();
  private lineups = new Map<string, PlayerLine[]>(); // `${week}:${teamId}`
  private games = new Map<number, SimGame[]>();
  private stats = new Map<string, Record<string, number>>(); // `${week}:${playerId}`
  private plays = new Map<string, NflPlay[]>();
  private pools = new Map<number, Record<string, SimPlayer[]>>();
  private waveGap: number;
  private weekPauseUntil = -1;

  constructor(private fx: LeagueFixture, opts: SimulatorOptions = {}) {
    this.firstWeek = opts.weeks?.[0] ?? 14;
    this.lastWeek = opts.weeks?.[1] ?? 17;
    this.week = this.firstWeek;
    this.rng = mulberry32(opts.seed ?? 20261210);
    this.playsPerTick = opts.playsPerTick ?? 1;
    this.waveGap = opts.waveGapTicks ?? 45;
    this.rules = fixtureRules(fx);
    this.teams = fixtureTeams(fx);
    this.regularSeason = fixtureRegularSeason(fx);
    for (const t of this.teams) this.baseRosters.set(t.id, fixtureRoster(fx, t.id));
    this.buildPools();
    for (let w = this.firstWeek; w <= this.lastWeek; w++) this.scheduleWeek(w, new Date());
    this.setLineups(this.firstWeek);
  }

  /* ---------- setup ---------- */
  private short(name: string) {
    const parts = name.replace(/ (Jr\.|Sr\.|II|III|IV)$/, '').split(' ');
    return parts.length > 1 ? `${parts[0][0]}.${parts.slice(1).join(' ')}` : name;
  }
  private buildPools() {
    for (const pt of NFL_TEAM_IDS) {
      const pool: Record<string, SimPlayer[]> = { QB: [], RB: [], WR: [], TE: [], K: [] };
      for (const roster of this.baseRosters.values()) for (const p of roster) {
        if (p.proTeamId !== pt || p.position === 'D/ST') continue;
        if (p.injuryStatus === 'OUT' || p.injuryStatus === 'INJURY_RESERVE') continue;
        pool[p.position]?.push({ id: p.playerId, short: this.short(p.name), pos: p.position, weight: Math.max(4, p.projected ?? 8) });
      }
      const ab = PRO_TEAMS[pt].abbrev;
      const generic = (pos: string, k: number, w: number) => ({ id: -(200000 + pt * 10 + k), short: `${ab} ${pos}${k}`, pos, weight: w });
      if (!pool.QB.length) pool.QB.push(generic('QB', 1, 10));
      pool.RB.push(generic('RB', 2, 6));
      pool.WR.push(generic('WR', 3, 8), generic('WR', 4, 6));
      pool.TE.push(generic('TE', 5, 5));
      if (!pool.K.length) pool.K.push(generic('K', 6, 8));
      this.pools.set(pt, pool);
    }
  }
  private scheduleWeek(week: number, now: Date) {
    const ids = [...NFL_TEAM_IDS];
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    const games: SimGame[] = [];
    for (let i = 0; i < ids.length; i += 2) {
      const n = i / 2; // 16 games: 1 Thursday-style opener, 10 early, 3 late, 1 SNF, 1 MNF
      const wave = n === 0 ? 0 : n <= 10 ? 1 : n <= 13 ? 2 : n === 14 ? 3 : 4;
      games.push({
        id: `SIM-${week}-${n + 1}`, week, homeId: ids[i], awayId: ids[i + 1], homeScore: 0, awayScore: 0,
        state: 'pre', playNo: 0, totalPlays: 118 + Math.floor(this.rng() * 30), startTick: wave * this.waveGap,
        kickoff: new Date(now.getTime() + wave * 3 * 3600 * 1000).toISOString(),
        offense: this.rng() < 0.5 ? ids[i] : ids[i + 1], yardsToGo: 75, driveLeft: 6, yardsAllowed: { [ids[i]]: 0, [ids[i + 1]]: 0 },
      });
    }
    this.games.set(week, games);
  }
  private setLineups(week: number) {
    for (const t of this.teams) {
      const base = (this.lineups.get(`${week - 1}:${t.id}`) ?? this.baseRosters.get(t.id)!).map((p) => ({ ...p, points: 0, stats: undefined }));
      if (week > this.firstWeek) {
        // Player substitution between weeks: a QUESTIONABLE starter may be swapped for the best bench option.
        for (const s of base.filter((p) => STARTER_SLOTS.has(p.slot) && p.injuryStatus === 'QUESTIONABLE')) {
          if (this.rng() > 0.35) continue;
          const sub = base.filter((p) => p.slot === 'BE' && p.position === s.position && p.injuryStatus !== 'OUT')
            .sort((a, b) => (b.projected ?? 0) - (a.projected ?? 0))[0];
          if (sub) { sub.slot = s.slot; s.slot = 'BE'; }
        }
      }
      this.lineups.set(`${week}:${t.id}`, base);
    }
  }

  /* ---------- running ---------- */
  get currentGames(): SimGame[] { return this.games.get(this.week) ?? []; }
  get finished() { return this.week === this.lastWeek && this.currentGames.every((g) => g.state === 'post'); }

  tick(now: Date) {
    this.tickNo++;
    const games = this.currentGames;
    if (games.every((g) => g.state === 'post')) {
      if (this.week >= this.lastWeek) return;
      if (this.weekPauseUntil < 0) { this.weekPauseUntil = this.tickNo + 12; return; }
      if (this.tickNo < this.weekPauseUntil) return;
      this.weekPauseUntil = -1;
      this.advanceWeek(now);
      return;
    }
    const firstTick = Math.min(...games.map((g) => g.startTick));
    const rel = this.tickNo - (this.weekStartTick ?? (this.weekStartTick = this.tickNo - firstTick));
    for (const g of games) {
      if (g.state === 'post') continue;
      if (g.state === 'pre' && rel >= g.startTick) { g.state = 'in'; g.kickoff = now.toISOString(); }
      if (g.state !== 'in') continue;
      for (let i = 0; i < this.playsPerTick; i++) if (this.rng() < 0.85) this.runPlay(g, now);
    }
  }
  private weekStartTick: number | undefined;

  advanceWeek(now: Date) {
    if (this.week >= this.lastWeek) return;
    this.week++;
    this.weekStartTick = undefined;
    this.scheduleWeek(this.week, now);
    this.setLineups(this.week);
  }

  /** Complete every game of the current week instantly (used to fast-forward scenarios). */
  finishWeek(now: Date) {
    for (const g of this.currentGames) {
      if (g.state === 'pre') g.state = 'in';
      while (g.state === 'in') this.runPlay(g, now);
    }
  }
  /** Run every live/pre game of the current week until it reaches `fraction` of its plays. */
  advanceTo(fraction: number, now: Date) {
    for (const g of this.currentGames) {
      if (g.state === 'pre') { g.state = 'in'; g.kickoff = now.toISOString(); }
      while (g.state === 'in' && g.playNo < g.totalPlays * fraction) this.runPlay(g, now);
    }
    this.weekStartTick = this.tickNo - 10_000;
  }

  private pick(list: SimPlayer[]): SimPlayer {
    const tot = list.reduce((s, p) => s + p.weight, 0);
    let r = this.rng() * tot;
    for (const p of list) { r -= p.weight; if (r <= 0) return p; }
    return list[list.length - 1];
  }
  private add(playerId: number, stat: number, v: number) {
    if (playerId < -100000) return; // generic, non-fantasy player
    const k = `${this.week}:${playerId}`;
    const s = this.stats.get(k) ?? {};
    s[String(stat)] = Math.round(((s[String(stat)] ?? 0) + v) * 1000) / 1000;
    this.stats.set(k, s);
  }
  private dst(proTeamId: number) { return -16000 - proTeamId; }

  private runPlay(g: SimGame, now: Date) {
    const off = g.offense, def = off === g.homeId ? g.awayId : g.homeId;
    const pool = this.pools.get(off)!;
    const r = this.rng();
    const qtr = Math.min(4, 1 + Math.floor((g.playNo / g.totalPlays) * 4));
    const frac = (g.playNo / g.totalPlays) * 4 - (qtr - 1);
    const secs = Math.max(0, Math.round(900 * (1 - frac)));
    const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const parts: NflPlay['participants'] = [];
    let text = '', typeText = '', yards = 0, scoring = false, scoreValue = 0;
    const big = () => (this.rng() < 0.07 ? 25 + Math.floor(this.rng() * 50) : Math.floor(this.rng() * 14) - 2);
    const qb = this.pick(pool.QB);
    let driveOver = false;
    if (g.driveLeft <= 0) {
      // end of drive: FG or punt
      if (g.yardsToGo <= 37) {
        const k = this.pick(pool.K); const dist = g.yardsToGo + 17; yards = dist;
        const made = this.rng() < (dist < 40 ? 0.93 : dist < 50 ? 0.82 : 0.62);
        parts.push({ type: 'kicker', athleteId: String(k.id) });
        if (made) {
          typeText = 'Field Goal Good'; scoring = true; scoreValue = 3; text = `${k.short} ${dist} yard field goal is GOOD.`;
          parts.push({ type: 'scorer', athleteId: String(k.id) });
          this.add(k.id, dist >= 60 ? 201 : dist >= 50 ? 198 : dist >= 40 ? 77 : 80, 1);
          this.score(g, off, 3);
        } else { typeText = 'Field Goal Missed'; text = `${k.short} ${dist} yard field goal is No Good.`; this.add(k.id, 85, 1); }
      } else { typeText = 'Punt'; text = `${PRO_TEAMS[off].abbrev} punts.`; }
      driveOver = true;
    } else if (r < 0.56) {
      // pass
      this.add(qb.id, 0, 1);
      if (this.rng() < 0.055) {
        typeText = 'Sack'; yards = -(3 + Math.floor(this.rng() * 6)); text = `${qb.short} sacked for ${yards} yards.`;
        parts.push({ type: 'passer', athleteId: String(qb.id) });
        this.add(this.dst(def), 99, 1);
      } else if (this.rng() < 0.028) {
        typeText = 'Pass Interception Return'; text = `${qb.short} pass INTERCEPTED by ${PRO_TEAMS[def].abbrev} defense.`;
        parts.push({ type: 'passer', athleteId: String(qb.id) });
        this.add(qb.id, 20, 1); this.add(this.dst(def), 95, 1); driveOver = true;
      } else {
        const tgtPos = this.rng() < 0.58 ? 'WR' : this.rng() < 0.55 ? 'TE' : 'RB';
        const rec = this.pick(pool[tgtPos].length ? pool[tgtPos] : pool.WR);
        this.add(rec.id, 58, 1);
        if (this.rng() < 0.65) {
          yards = Math.max(0, big());
          const td = yards >= g.yardsToGo; if (td) yards = g.yardsToGo;
          parts.push({ type: 'passer', athleteId: String(qb.id) }, { type: 'receiver', athleteId: String(rec.id) });
          this.add(qb.id, 1, 1); this.add(qb.id, 3, yards); this.add(rec.id, 53, 1); this.add(rec.id, 42, yards);
          if (td) {
            typeText = 'Passing Touchdown'; scoring = true; scoreValue = 6;
            parts.push({ type: 'scorer', athleteId: String(rec.id) });
            text = `${qb.short} pass to ${rec.short} for ${yards} yards, TOUCHDOWN.`;
            this.add(qb.id, 4, 1); this.add(rec.id, 43, 1);
            text += this.pat(g, off, parts);
            driveOver = true;
          } else { typeText = 'Pass Reception'; text = `${qb.short} pass to ${rec.short} for ${yards} yards.`; }
        } else { typeText = 'Pass Incompletion'; text = `${qb.short} pass incomplete intended for ${rec.short}.`; parts.push({ type: 'passer', athleteId: String(qb.id) }, { type: 'receiver', athleteId: String(rec.id) }); }
      }
    } else {
      // rush
      const ru = this.rng() < 0.12 ? qb : this.pick(pool.RB);
      yards = Math.max(-3, Math.round(big() * 0.75));
      const td = yards >= g.yardsToGo; if (td) yards = g.yardsToGo;
      parts.push({ type: 'rusher', athleteId: String(ru.id) });
      this.add(ru.id, 23, 1); this.add(ru.id, 24, yards);
      if (!td && this.rng() < 0.012) {
        typeText = 'Fumble Recovery (Opponent)'; text = `${ru.short} rush for ${yards} yards, FUMBLES, recovered by ${PRO_TEAMS[def].abbrev}.`;
        this.add(ru.id, 72, 1); this.add(this.dst(def), 96, 1); driveOver = true;
      } else if (td) {
        typeText = 'Rushing Touchdown'; scoring = true; scoreValue = 6;
        parts.push({ type: 'scorer', athleteId: String(ru.id) });
        text = `${ru.short} rush for ${yards} yards, TOUCHDOWN.`; this.add(ru.id, 25, 1);
        text += this.pat(g, off, parts); driveOver = true;
      } else { typeText = 'Rush'; text = `${ru.short} rush for ${yards} yards.`; }
    }
    if (typeText !== 'Punt' && !typeText.startsWith('Field Goal')) {
      g.yardsAllowed[def] = (g.yardsAllowed[def] ?? 0) + yards;
      g.yardsToGo = Math.max(1, g.yardsToGo - Math.max(0, yards));
    }
    g.driveLeft--;
    if (driveOver || scoring) { g.offense = def; g.yardsToGo = 60 + Math.floor(this.rng() * 25); g.driveLeft = 4 + Math.floor(this.rng() * 6); }
    g.playNo++;
    const play: NflPlay = {
      id: `${g.id}-${g.playNo}`, gameId: g.id, text, typeId: typeText, typeText, yards, scoringPlay: scoring, scoreValue,
      quarter: qtr, clock, wallclock: now.toISOString(), teamAbbrev: PRO_TEAMS[off].abbrev, participants: parts,
    };
    const list = this.plays.get(g.id) ?? [];
    list.push(play);
    this.plays.set(g.id, list);
    if (g.playNo >= g.totalPlays) g.state = 'post';
  }
  private pat(g: SimGame, off: number, parts: NflPlay['participants']) {
    this.score(g, off, 6);
    const k = this.pick(this.pools.get(off)!.K);
    if (this.rng() < 0.95) { this.add(k.id, 86, 1); this.score(g, off, 1); parts.push({ type: 'patScorer', athleteId: String(k.id) }); return ` ${k.short} extra point is GOOD.`; }
    return ` ${k.short} extra point is No Good.`;
  }
  private score(g: SimGame, team: number, pts: number) { if (team === g.homeId) g.homeScore += pts; else g.awayScore += pts; }

  /* ---------- output ---------- */
  private dstBuckets(week: number, proTeamId: number): Record<string, number> {
    const g = (this.games.get(week) ?? []).find((x) => x.homeId === proTeamId || x.awayId === proTeamId);
    if (!g || g.state === 'pre') return {};
    const pa = g.homeId === proTeamId ? g.awayScore : g.homeScore;
    const ya = g.yardsAllowed[proTeamId] ?? 0;
    const paB = pa === 0 ? 89 : pa <= 6 ? 90 : pa <= 13 ? 91 : pa <= 17 ? 92 : pa <= 21 ? 121 : pa <= 27 ? 122 : pa <= 34 ? 123 : pa <= 45 ? 124 : 125;
    const yaB = ya < 100 ? 128 : ya < 200 ? 129 : ya < 300 ? 130 : ya < 350 ? 131 : ya < 400 ? 132 : ya < 450 ? 133 : ya < 500 ? 134 : ya < 550 ? 135 : 136;
    return { 120: pa, 127: ya, [paB]: 1, [yaB]: 1 };
  }

  nflGames(): Record<string, NflGame> {
    const out: Record<string, NflGame> = {};
    for (const [week, games] of this.games) for (const g of games) {
      const q = Math.min(4, 1 + Math.floor((g.playNo / g.totalPlays) * 4));
      const frac = (g.playNo / g.totalPlays) * 4 - (q - 1);
      const secs = Math.max(0, Math.round(900 * (1 - frac)));
      const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      out[g.id] = {
        id: g.id, week, home: PRO_TEAMS[g.homeId].abbrev, away: PRO_TEAMS[g.awayId].abbrev, homeScore: g.homeScore, awayScore: g.awayScore,
        state: g.state, detail: g.state === 'post' ? 'Final' : g.state === 'pre' ? 'Scheduled' : `Q${q} ${clock}`,
        clock, quarter: g.state === 'pre' ? 0 : q, kickoff: g.kickoff, progress: g.state === 'post' ? 1 : g.playNo / g.totalPlays,
        possession: g.state === 'in' ? PRO_TEAMS[g.offense].abbrev : null, redZone: g.state === 'in' && g.yardsToGo <= 20,
      };
    }
    return out;
  }

  snapshot(now: Date, scenario: string | null = null): IngestSnapshot {
    const periods: IngestSnapshot['periods'] = {};
    const proTeamGame: IngestSnapshot['proTeamGame'] = {};
    for (const [week, games] of this.games) {
      proTeamGame[String(week)] = {};
      for (const g of games) { proTeamGame[String(week)][String(g.homeId)] = g.id; proTeamGame[String(week)][String(g.awayId)] = g.id; }
    }
    for (let w = this.firstWeek; w <= this.week; w++) {
      periods[String(w)] = {};
      for (const t of this.teams) {
        const lineup = this.lineups.get(`${w}:${t.id}`)!;
        const players = lineup.map((p) => {
          const stats = { ...(this.stats.get(`${w}:${p.playerId}`) ?? {}), ...(p.position === 'D/ST' ? this.dstBuckets(w, p.proTeamId) : {}) };
          const pts = scoreStats(stats, this.rules.items, positionSlotKey(POSITION_ID[p.position] ?? 0));
          return { ...p, points: pts, stats };
        });
        const tp: TeamPeriod = buildTeamPeriod(t.id, w, players, null);
        tp.officialTotal = tp.computedTotal; // simulator is its own "official" source
        periods[String(w)][String(t.id)] = tp;
      }
    }
    const plays: IngestSnapshot['plays'] = {};
    for (const g of this.currentGames) plays[g.id] = (this.plays.get(g.id) ?? []).slice(-60);
    return {
      mode: 'simulation', fetchedAt: now.toISOString(), teams: this.teams, rules: this.rules,
      currentScoringPeriod: this.week, periods, nfl: this.nflGames(), proTeamGame, plays,
      regularSeason: this.regularSeason,
      simulation: { active: true, scenario, clock: `Week ${this.week}`, speed: this.playsPerTick },
    };
  }
}
