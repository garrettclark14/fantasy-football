/**
 * Two independent feeds: LIVE (ESPN) and SIMULATION. They never share state.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildState, emptySync, type IngestSnapshot } from '../core/engine';
import { DEFAULT_CONFIG, EMPTY_OVERRIDES, type Overrides, type SeasonConfig } from '../core/config';
import type { BroadcastSettings, LeagueState, ScoringRules } from '../core/types';
import { captureLeagueFixture, saveFixture } from './captureLeague';
import { brandFromName } from './leagueConfig';
import { GameDaySimulator } from '../core/simulator';
import type { LeagueFixture } from '../core/fixture';
import { EspnClient } from './espnClient';
import { nextInterval, pollEspn } from './liveIngest';
import { JsonStore } from './store';
import { fixtureRegularSeason, fixtureRoster, fixtureRules, fixtureTeams } from '../core/fixture';
import { buildTeamPeriod } from '../core/espn';

export type FeedName = 'live' | 'sim';
type Listener = (feed: FeedName, seq: number) => void;

export const DEFAULT_SETTINGS: BroadcastSettings = { alertsEnabled: true, reducedMotion: false, tvRotateSeconds: 12, alertCooldownSeconds: 8 };

export interface AuditEntry { at: string; actor: string; action: string; feed: FeedName; detail: unknown; reason: string }

export interface FeedOptions {
  liveIntervalMs: number;
  enableLive: boolean;
  /** The league this server broadcasts (from redzone.config.json / env). Defaults to DEFAULT_CONFIG. */
  baseConfig?: SeasonConfig;
  /** Snapshot used by the simulator when the real league has none yet (the bundled demo league). */
  demoFixture?: LeagueFixture | null;
  client?: EspnClient;
  /** Use ESPN's league name (and logo words from it) because the config doesn't set one. */
  nameFromEspn?: boolean;
}

/** Private leagues: ESPN_S2 and ESPN_SWID cookies from a logged-in league member's browser. */
export function espnCookieFromEnv(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const s2 = env.ESPN_S2?.trim(), swid = env.ESPN_SWID?.trim();
  if (!s2 || !swid) return undefined;
  return `espn_s2=${s2}; SWID=${swid.startsWith('{') ? swid : `{${swid}}`}`;
}

export class FeedManager {
  private loggedFirstSync = false;
  live: LeagueState | null = null;
  sim: LeagueState | null = null;
  config: SeasonConfig;
  overrides: Record<FeedName, Overrides>;
  settings: BroadcastSettings;
  liveSync = emptySync('espn');
  simSync = emptySync('simulation');
  private listeners = new Set<Listener>();
  private liveTimer: NodeJS.Timeout | null = null;
  private simTimer: NodeJS.Timeout | null = null;
  private simulator: GameDaySimulator | null = null;
  private outageUntil = 0;
  private polling = false;
  readonly client: EspnClient;

  /** League snapshot used before the first live update and as the simulator roster base. */
  fixture: LeagueFixture | null;
  private rules: ScoringRules | null = null;
  private fixtureError: string | null = null;

  constructor(readonly store: JsonStore, fixture: LeagueFixture | null, readonly opts: FeedOptions) {
    this.client = opts.client ?? new EspnClient({ cookie: espnCookieFromEnv() });
    const base = opts.baseConfig ?? (fixture ? { ...DEFAULT_CONFIG, leagueId: fixture.leagueId, season: fixture.seasonId, leagueName: fixture.leagueName } : DEFAULT_CONFIG);
    this.fixture = fixture && (!opts.baseConfig || (fixture.leagueId === base.leagueId && fixture.seasonId === base.season)) ? fixture : null;
    // Commissioner edits from /admin (data/runtime/config.json) apply only to the same league and season,
    // so pointing the site at a different league never inherits another league's settings.
    const saved = store.read<Partial<SeasonConfig>>('config.json', {});
    const sameLeague = saved.leagueId == null || (saved.leagueId === base.leagueId && saved.season === base.season);
    this.config = { ...base, ...(sameLeague ? saved : {}), leagueId: base.leagueId, season: base.season, leagueName: base.leagueName, brand: base.brand, brandSub: base.brandSub };
    // Opening-round pairings are league rules from redzone.config.json (the admin form can't edit them), so a saved
    // config.json never pins an outdated pairing. Use a matchupTeams override for one-off changes.
    this.config.championship = { ...base.championship, ...(sameLeague ? this.config.championship : {}), round1: base.championship.round1 };
    this.config.toilet = { ...base.toilet, ...(sameLeague ? this.config.toilet : {}), round1: base.toilet.round1 };
    const ov = store.read<Partial<Record<FeedName, Overrides>> & { leagueId?: number }>('overrides.json', {});
    const ovSame = ov.leagueId == null || ov.leagueId === base.leagueId;
    this.overrides = { live: { ...structuredClone(EMPTY_OVERRIDES), ...(ovSame ? ov.live ?? {} : {}) }, sim: { ...structuredClone(EMPTY_OVERRIDES), ...(ovSame ? ov.sim ?? {} : {}) } };
    this.settings = { ...DEFAULT_SETTINGS, ...store.read<Partial<BroadcastSettings>>('settings.json', {}) };
    if (this.fixture) { this.rules = fixtureRules(this.fixture); this.applyEspnName(this.fixture); }
    // Browser refresh / server restart persistence: resume from the last good live state.
    const savedState = store.read<LeagueState | null>('live-state.json', null);
    if (!this.leagueConfigured) {
      this.liveSync.lastError = 'No ESPN league is set up yet. Run "npm run setup" with your league link (see README). The demo is at /?feed=sim.';
    } else if (savedState?.schemaVersion === 1 && savedState.mode === 'live' && savedState.league?.id === this.config.leagueId && savedState.league?.season === this.config.season) {
      this.live = savedState; this.liveSync = { ...savedState.sync, stale: true }; this.rebuild('live');
    } else if (this.fixture) this.seedFromFixture();
    this.liveSync.pollIntervalMs = opts.liveIntervalMs;
  }

  private applyEspnName(fx: LeagueFixture) {
    if (!this.opts.nameFromEspn || !fx.leagueName) return;
    this.config.leagueName = fx.leagueName;
    const b = brandFromName(fx.leagueName);
    // Only replace logo words that are still the generic defaults.
    if (this.config.brand === DEFAULT_CONFIG.brand) this.config.brand = b.brand;
    if (this.config.brandSub === DEFAULT_CONFIG.brandSub) this.config.brandSub = b.brandSub;
  }

  /** True once a real ESPN league id is configured (0 means "not set up yet"). */
  get leagueConfigured() { return this.config.leagueId > 0; }

  /**
   * First boot for a league with no saved snapshot: capture one from ESPN and keep it in the data folder.
   * Errors (wrong id, private league without cookies) are shown in the status strip and retried each poll.
   */
  async ensureFixture(): Promise<void> {
    if (this.fixture || !this.leagueConfigured) return;
    const fx = await captureLeagueFixture(this.client, this.config.leagueId, this.config.season);
    try { saveFixture(this.store.dir, fx); } catch (e) { console.warn(`[espn] could not save league snapshot: ${e instanceof Error ? e.message : e}`); }
    const { raw: _raw, ...clean } = fx;
    this.fixture = clean;
    this.rules = fixtureRules(clean);
    this.applyEspnName(clean);
    this.fixtureError = null;
    console.log(`[espn] captured league "${clean.leagueName}" (${clean.teams.length} teams)`);
    if (!this.live) this.seedFromFixture();
  }

  on(l: Listener) { this.listeners.add(l); return () => this.listeners.delete(l); }
  private emit(feed: FeedName) { const s = feed === 'live' ? this.live : this.sim; for (const l of this.listeners) l(feed, s?.sequence ?? 0); }

  get(feed: FeedName): LeagueState | null {
    const s = feed === 'live' ? this.live : this.sim;
    if (!s) return null;
    const sync = feed === 'live' ? this.liveSync : this.simSync;
    // Between games the poller sleeps up to 15 min on purpose; only call data stale when a poll is overdue or failing.
    const age = sync.lastSuccessAt ? Date.now() - Date.parse(sync.lastSuccessAt) : Infinity;
    const planned = sync.nextPollAt && sync.lastSuccessAt ? Math.max(0, Date.parse(sync.nextPollAt) - Date.parse(sync.lastSuccessAt)) : 0;
    const stale = sync.consecutiveFailures > 0 ? age > sync.staleAfterMs : age > planned + sync.staleAfterMs;
    return { ...s, sync: { ...sync, reconciliation: s.sync.reconciliation, stale }, settings: this.settings };
  }

  /* ---------------- MANUAL REFRESH ---------------- */
  static readonly REFRESH_COOLDOWN_MS = 30_000;
  private manualRefreshAt = 0;
  /** Public "refresh now" with one shared cooldown for everyone, so a group of viewers can't hammer ESPN. */
  async manualRefresh(): Promise<{ ok: boolean; availableAt: string; error?: string }> {
    const now = Date.now();
    const availableAt = new Date(this.manualRefreshAt + FeedManager.REFRESH_COOLDOWN_MS).toISOString();
    if (!this.opts.enableLive) return { ok: false, availableAt, error: 'Live ESPN updates are turned off on this server' };
    if (now < this.manualRefreshAt + FeedManager.REFRESH_COOLDOWN_MS) return { ok: false, availableAt, error: 'Someone just refreshed. Try again shortly.' };
    this.manualRefreshAt = now;
    this.liveSync.refreshAvailableAt = new Date(now + FeedManager.REFRESH_COOLDOWN_MS).toISOString();
    this.emit('live'); // everyone's button locks right away
    if (!this.polling) {
      if (this.liveTimer) clearTimeout(this.liveTimer);
      await this.liveLoop(); // poll now, then resume the normal schedule from here
    }
    return { ok: true, availableAt: this.liveSync.refreshAvailableAt };
  }

  /* ---------------- LIVE ---------------- */
  startLive() {
    if (!this.opts.enableLive) return;
    void this.liveLoop();
  }
  private async liveLoop() {
    const interval = await this.pollLive();
    if (this.liveTimer) clearTimeout(this.liveTimer);
    this.liveTimer = setTimeout(() => void this.liveLoop(), interval);
  }
  async pollLive(): Promise<number> {
    if (this.polling) return this.liveSync.pollIntervalMs;
    this.polling = true;
    const now = new Date();
    this.liveSync.lastAttemptAt = now.toISOString();
    try {
      if (!this.leagueConfigured) throw new Error(this.liveSync.lastError ?? 'No ESPN league is set up yet');
      try { await this.ensureFixture(); } catch (e) {
        this.fixtureError = e instanceof Error ? e.message : String(e);
        if (/ESPN refused|ESPN has no league/.test(this.fixtureError)) throw e;
      }
      const snap = await pollEspn(this.client, this.config, now);
      this.applyLive(snap, now);
      if (this.liveSync.consecutiveFailures > 0 || !this.loggedFirstSync) console.log(`[espn] sync ok (week ${snap.currentScoringPeriod}${Object.values(snap.nfl).some((g) => g.estimated) ? ', NFL status from fantasy schedule' : ''})`);
      this.loggedFirstSync = true;
      this.liveSync.lastSuccessAt = new Date().toISOString();
      this.liveSync.lastError = null;
      this.liveSync.consecutiveFailures = 0;
      const interval = nextInterval(snap.nfl, snap.currentScoringPeriod, now, this.opts.liveIntervalMs);
      this.liveSync.pollIntervalMs = interval;
      this.liveSync.staleAfterMs = Math.max(180000, interval * 2.5);
      this.liveSync.liveGames = Object.values(snap.nfl).filter((g) => g.week === snap.currentScoringPeriod && g.state === 'in').length;
      this.liveSync.nextPollAt = new Date(Date.now() + interval).toISOString();
      this.liveSync.endpoints = { ...this.client.endpoints };
      this.emit('live');
      return interval;
    } catch (e) {
      this.liveSync.lastError = e instanceof Error ? e.message : String(e);
      this.liveSync.consecutiveFailures++;
      console.warn(`[espn] sync failed (${this.liveSync.consecutiveFailures}x): ${this.liveSync.lastError}`);
      this.liveSync.endpoints = { ...this.client.endpoints };
      // Back off on repeated failure (max 10 min) — never hammer ESPN.
      const interval = Math.min(10 * 60 * 1000, this.opts.liveIntervalMs * 2 ** Math.min(4, this.liveSync.consecutiveFailures));
      this.liveSync.nextPollAt = new Date(Date.now() + interval).toISOString();
      this.emit('live');
      return interval;
    } finally { this.polling = false; }
  }
  applyLive(snap: IngestSnapshot, now = new Date()) {
    this.rules = snap.rules;
    this.live = buildState(this.live, snap, { config: this.config, overrides: this.overrides.live, settings: this.settings, sync: this.liveSync, now });
    this.store.write('live-state.json', this.live);
  }
  /**
   * First boot with no saved state: show the last real ESPN capture (clearly marked
   * stale, with its capture time) rather than a blank screen. This is genuine ESPN
   * data, never synthetic; it is replaced by the first successful live poll.
   */
  private seedFromFixture() {
    const fx = this.fixture;
    if (!fx) return;
    const snap: IngestSnapshot = {
      mode: 'live', fetchedAt: fx.capturedAt, teams: fixtureTeams(fx), rules: fixtureRules(fx), currentScoringPeriod: fx.scoringPeriodId,
      periods: { [String(fx.scoringPeriodId)]: Object.fromEntries(fixtureTeams(fx).map((t) => [String(t.id), buildTeamPeriod(t.id, fx.scoringPeriodId, fixtureRoster(fx, t.id), 0)])) },
      nfl: {}, proTeamGame: {}, plays: {}, regularSeason: fixtureRegularSeason(fx),
    };
    this.liveSync.lastSuccessAt = fx.capturedAt;
    this.liveSync.lastError = 'Showing the saved ESPN snapshot until the first live update succeeds';
    this.live = buildState(null, snap, { config: this.config, overrides: this.overrides.live, settings: this.settings, sync: this.liveSync, now: new Date() });
  }

  /** Re-run the engine on the latest data after an override, without refetching ESPN. */
  rebuild(feed: FeedName) {
    const s = feed === 'live' ? this.live : this.sim;
    if (!s) return;
    const snap: IngestSnapshot = {
      mode: s.mode, fetchedAt: new Date().toISOString(), teams: s.teams,
      rules: { items: this.rules?.items ?? [], tieRule: 'NONE', playoffTieRule: 'NONE' },
      currentScoringPeriod: s.currentScoringPeriod, periods: {}, nfl: {}, proTeamGame: {}, plays: {}, regularSeason: s.regularSeason, simulation: s.simulation,
    };
    const ctx = { config: this.feedConfig(feed), overrides: this.overrides[feed], settings: this.settings, sync: feed === 'live' ? this.liveSync : this.simSync, now: new Date() };
    const next = buildState(s, snap, ctx);
    if (feed === 'live') { this.live = next; this.store.write('live-state.json', next); } else this.sim = next;
    this.emit(feed);
  }
  feedConfig(feed: FeedName): SeasonConfig { return feed === 'sim' ? { ...this.config, reconcileHours: 0 } : this.config; }

  /* ---------------- SIMULATION ---------------- */
  startSim(scenario = 'kickoff', seed = 20261210, playsPerTick = 1) {
    this.stopSim();
    const fx = this.fixture ?? this.opts.demoFixture;
    if (!fx) throw new Error('No league snapshot yet: the simulator needs your league to load from ESPN first');
    const weeks = this.config.rounds.flatMap((r) => r.scoringPeriods);
    this.simulator = new GameDaySimulator(fx, { seed, playsPerTick, weeks: [Math.min(...weeks), Math.max(...weeks)] });
    this.sim = null;
    this.simSync = { ...emptySync('simulation'), pollIntervalMs: 1500, staleAfterMs: 12000 };
    this.overrides.sim = structuredClone(EMPTY_OVERRIDES);
    const now = new Date();
    const sim = this.simulator;
    if (scenario === 'week15') { sim.finishWeek(now); sim.advanceWeek(now); }
    if (scenario === 'championship') { for (let i = 0; i < 2; i++) { sim.finishWeek(now); sim.advanceWeek(now); } }
    if (scenario === 'finale') { for (let i = 0; i < 3; i++) { sim.finishWeek(now); sim.advanceWeek(now); } sim.advanceTo(0.86, now); }
    this.simStep(scenario);
    this.simTimer = setInterval(() => { sim.tick(new Date()); this.simStep(scenario); }, 1500);
  }
  private simStep(scenario: string) {
    if (!this.simulator) return;
    const now = new Date();
    this.simSync.lastAttemptAt = now.toISOString();
    if (Date.now() < this.outageUntil) {
      this.simSync.lastError = 'Simulated ESPN outage: requests failing (HTTP 503)';
      this.simSync.consecutiveFailures++;
      this.emit('sim');
      return;
    }
    const snap = this.simulator.snapshot(now, scenario);
    this.sim = buildState(this.sim, snap, { config: this.feedConfig('sim'), overrides: this.overrides.sim, settings: this.settings, sync: this.simSync, now });
    this.simSync.lastSuccessAt = now.toISOString();
    this.simSync.lastError = null;
    this.simSync.consecutiveFailures = 0;
    this.simSync.liveGames = Object.values(snap.nfl).filter((g) => g.week === snap.currentScoringPeriod && g.state === 'in').length;
    this.emit('sim');
  }
  simOutage(seconds: number) { this.outageUntil = Date.now() + seconds * 1000; }
  setSimSpeed(playsPerTick: number) { if (this.simulator) this.simulator.playsPerTick = Math.max(1, Math.min(8, playsPerTick)); }
  stopSim() {
    if (this.simTimer) clearInterval(this.simTimer);
    this.simTimer = null; this.simulator = null; this.sim = null; this.emit('sim');
  }
  get simRunning() { return !!this.simulator; }

  /* ---------------- ADMIN ---------------- */
  saveOverrides() { this.store.write('overrides.json', { ...this.overrides, leagueId: this.config.leagueId }); }
  saveSettings() { this.store.write('settings.json', this.settings); }
  saveConfig() { this.store.write('config.json', this.config); }
  audit(entry: Omit<AuditEntry, 'at'>) { this.store.append('audit.jsonl', { at: new Date().toISOString(), ...entry }); }
  auditLog(limit = 200) { return this.store.readLines<AuditEntry>('audit.jsonl', limit); }

  stop() { if (this.liveTimer) clearTimeout(this.liveTimer); this.stopSim(); }
}

/** The bundled demo league (anonymized real ESPN data): used by tests and by the simulator before setup. */
export function loadDemoFixture(root: string): LeagueFixture {
  return JSON.parse(fs.readFileSync(path.join(root, 'data/fixtures/demo-league.json'), 'utf8'));
}
/** @deprecated use loadDemoFixture */
export const loadFixture = loadDemoFixture;
export const randomToken = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');
