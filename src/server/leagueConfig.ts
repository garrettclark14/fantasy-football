/**
 * Where the league comes from. Order (later wins):
 *   1. DEFAULT_CONFIG (generic)
 *   2. redzone.config.json in the project folder (written by `npm run setup`), or the file named by REDZONE_CONFIG
 *   3. Environment variables: ESPN_LEAGUE_URL or ESPN_LEAGUE_ID, ESPN_SEASON, LEAGUE_NAME, BRAND_NAME, BRAND_SUB, TIMEZONE
 * Commissioner edits made in /admin are stored separately (data/runtime/config.json) and apply on top,
 * but only while they are for the same league and season.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CONFIG, type SeasonConfig } from '../core/config';

export interface ParsedLeagueUrl { leagueId: number; season: number | null }

/** Accepts any ESPN fantasy football league link, or a bare league id. */
export function parseLeagueUrl(input: string): ParsedLeagueUrl | null {
  const s = String(input ?? '').trim();
  if (/^\d+$/.test(s)) return { leagueId: Number(s), season: null };
  let u: URL;
  try { u = new URL(s.startsWith('http') ? s : `https://${s}`); } catch { return null; }
  const id = u.searchParams.get('leagueId') ?? u.pathname.match(/leagues\/(\d+)/)?.[1] ?? null;
  if (!id || !/^\d+$/.test(id)) return null;
  const season = u.searchParams.get('seasonId') ?? u.pathname.match(/seasons\/(\d{4})/)?.[1] ?? null;
  return { leagueId: Number(id), season: season ? Number(season) : null };
}

/** ESPN's fantasy season matches the NFL season that starts in late summer. */
export function currentNflSeason(now = new Date()): number {
  return now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

export type FileConfig = Partial<SeasonConfig> & { espnLeagueUrl?: string };

export function configPath(root: string): string {
  return process.env.REDZONE_CONFIG ? path.resolve(process.env.REDZONE_CONFIG) : path.join(root, 'redzone.config.json');
}

export function mergeConfig(file: FileConfig, env: NodeJS.ProcessEnv = {}): SeasonConfig {
  const c: SeasonConfig = structuredClone(DEFAULT_CONFIG);
  const { espnLeagueUrl, ...rest } = file;
  Object.assign(c, rest);
  c.championship = { ...DEFAULT_CONFIG.championship, ...(file.championship ?? {}) };
  c.toilet = { ...DEFAULT_CONFIG.toilet, ...(file.toilet ?? {}) };
  if (!file.leagueId && espnLeagueUrl) {
    const p = parseLeagueUrl(espnLeagueUrl);
    if (p) { c.leagueId = p.leagueId; if (p.season && !file.season) c.season = p.season; }
  }
  const fromEnv = env.ESPN_LEAGUE_URL ? parseLeagueUrl(env.ESPN_LEAGUE_URL) : env.ESPN_LEAGUE_ID ? parseLeagueUrl(env.ESPN_LEAGUE_ID) : null;
  if (fromEnv) { c.leagueId = fromEnv.leagueId; if (fromEnv.season) c.season = fromEnv.season; }
  if (env.ESPN_SEASON && /^\d{4}$/.test(env.ESPN_SEASON)) c.season = Number(env.ESPN_SEASON);
  if (env.LEAGUE_NAME) c.leagueName = env.LEAGUE_NAME;
  if (env.BRAND_NAME) c.brand = env.BRAND_NAME;
  if (env.BRAND_SUB != null && env.BRAND_SUB !== '') c.brandSub = env.BRAND_SUB;
  if (env.TIMEZONE) c.timezone = env.TIMEZONE;
  // A named league with no logo words set gets them from its name.
  if (c.leagueName !== DEFAULT_CONFIG.leagueName) {
    const b = brandFromName(c.leagueName);
    if (c.brand === DEFAULT_CONFIG.brand) c.brand = b.brand;
    if (c.brandSub === DEFAULT_CONFIG.brandSub) c.brandSub = b.brandSub;
  }
  return c;
}

/** Logo words from a league name: "Sunday Legends FFL" -> brand "SUNDAY", sub "LEGENDS FFL". */
export function brandFromName(name: string): { brand: string; brandSub: string } {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return { brand: (words[0] ?? 'FANTASY').toUpperCase().slice(0, 18), brandSub: (words.length > 1 ? words.slice(1).join(' ') : 'PLAYOFFS').toUpperCase().slice(0, 24) };
}

/** True when neither the config file nor the environment names the league, so ESPN's league name is used. */
export function wantsEspnName(file: FileConfig, env: NodeJS.ProcessEnv = {}): boolean {
  return !file.leagueName && !env.LEAGUE_NAME;
}

export function loadLeagueConfig(root: string, env: NodeJS.ProcessEnv = process.env): SeasonConfig & { nameFromEspn: boolean } {
  const file = configPath(root);
  let fileCfg: FileConfig = {};
  if (fs.existsSync(file)) {
    try { fileCfg = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) { throw new Error(`Could not read ${file}: ${e instanceof Error ? e.message : e}`); }
  }
  return { ...mergeConfig(fileCfg, env), nameFromEspn: wantsEspnName(fileCfg, env) };
}
