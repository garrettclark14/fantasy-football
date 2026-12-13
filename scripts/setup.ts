/**
 * One-time setup for a new league:  npm run setup -- "<your ESPN league link>" [options]
 *
 * Reads the league from ESPN, works out the playoff format, and writes:
 *   - redzone.config.json                 (league id, season, name, logo words, brackets)
 *   - data/fixtures/league-<id>-<season>.json   (snapshot shown before the first live update)
 *   - fly.toml app name                   (when --app is given)
 *
 * Options:
 *   --season 2026        NFL season (default: the current one)
 *   --brand "SUNDAY"     big logo word (default: first word of the league name)
 *   --sub "LEGENDS FFL" small line under the logo (default: rest of the league name)
 *   --app my-redzone     Fly.io app name to write into fly.toml
 *   --kicker-bowl        turn on the Kicker Bowl (5th place, kickers only)
 *   --no-third-place     turn off the third-place game
 *   --dry-run            print what would be written, write nothing
 * Private leagues: set ESPN_S2 and ESPN_SWID in your shell first (see README).
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { EspnClient } from '../src/server/espnClient';
import { espnCookieFromEnv } from '../src/server/feeds';
import { captureLeagueFixture, LeagueAccessError, saveFixture } from '../src/server/captureLeague';
import { brandFromName, currentNflSeason, parseLeagueUrl, type FileConfig } from '../src/server/leagueConfig';
import { DEFAULT_CONFIG } from '../src/core/config';
import { planPlayoffs } from '../src/server/playoffPlan';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const opt = (name: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
const VALUE_FLAGS = ['--season', '--brand', '--sub', '--app'];
const positional = argv.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(argv[i - 1]));

/** JSON with short number lists kept on one line, e.g. "round1": [[1, 4], [2, 3]]. */
function pretty(v: unknown): string {
  return JSON.stringify(v, null, 2)
    .replace(/\[\s*(-?\d+(?:,\s*-?\d+)*)\s*\]/g, (_m, inner: string) => `[${inner.replace(/,\s*/g, ', ')}]`)
    .replace(/\[\s*(\[[^\[\]\n]*\](?:,\s*\[[^\[\]\n]*\])*)\s*\]/g, (_m, inner: string) => `[${inner.replace(/\],\s*\[/g, '], [')}]`);
}

async function main() {
  let link = positional[0] ?? process.env.ESPN_LEAGUE_URL ?? '';
  if (!link) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    link = (await rl.question('Paste your ESPN fantasy football league link (or league id): ')).trim();
    rl.close();
  }
  const parsed = parseLeagueUrl(link);
  if (!parsed) { console.error(`\nThat doesn't look like an ESPN league link: ${link}\nIt should look like https://fantasy.espn.com/football/league?leagueId=123456`); process.exit(1); }
  const season = Number(opt('season') ?? parsed.season ?? currentNflSeason());
  console.log(`\nLeague ${parsed.leagueId}, season ${season}. Reading it from ESPN...`);

  const client = new EspnClient({ cookie: espnCookieFromEnv() });
  let fx: Awaited<ReturnType<typeof captureLeagueFixture>> | null = null;
  try { fx = await captureLeagueFixture(client, parsed.leagueId, season); }
  catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (e instanceof LeagueAccessError) { console.error(`\n${msg}`); process.exit(1); }
    console.warn(`\nCould not reach ESPN from this computer (${msg}).\nWriting a basic config; the server will read the league itself on first start.`);
  }

  const name = fx?.leagueName ?? `League ${parsed.leagueId}`;
  const auto = brandFromName(name);
  const brand = (opt('brand') ?? auto.brand).toUpperCase().slice(0, 18);
  const brandSub = (opt('sub') ?? auto.brandSub).toUpperCase().slice(0, 24);
  const plan = planPlayoffs(fx, DEFAULT_CONFIG.rounds);

  const config: FileConfig = {
    espnLeagueUrl: `https://fantasy.espn.com/football/league?leagueId=${parsed.leagueId}`,
    leagueId: parsed.leagueId, season,
    // Offline: leave the name out so the server uses ESPN's league name on first start.
    ...(fx ? { leagueName: name } : {}), ...(fx || opt('brand') ? { brand } : {}), ...(fx || opt('sub') ? { brandSub } : {}),
    timezone: DEFAULT_CONFIG.timezone,
    rounds: plan.rounds,
    championship: { round1: plan.championship, thirdPlaceGame: !flag('no-third-place') },
    toilet: { round1: plan.toilet, kickerBowl: flag('kicker-bowl') },
    reconcileHours: DEFAULT_CONFIG.reconcileHours,
    tieRule: DEFAULT_CONFIG.tieRule,
  };

  console.log(`\n  ${brand} REDZONE  ·  ${name}`);
  if (fx) {
    const seedOf = (t: { playoffSeed: number }) => t.playoffSeed || 99;
    console.log(`\n  Teams by ESPN seed:`);
    for (const t of [...fx.teams].sort((a, b) => seedOf(a) - seedOf(b))) console.log(`   ${String(t.playoffSeed || '-').padStart(2)}. ${t.name}`);
  }
  console.log(`\n  Championship (winners advance): ${plan.championship.map(([a, b]) => `#${a} vs #${b}`).join(', ')}, weeks ${plan.rounds[0].scoringPeriods.join('+')} then ${plan.rounds[1].scoringPeriods.join('+')}`);
  console.log(`  Toilet Bowl (losers advance):   ${plan.toilet.map(([a, b]) => `#${a} vs #${b}`).join(', ')}`);
  console.log(`  Third-place game: ${config.championship!.thirdPlaceGame ? 'on' : 'off'} · Kicker Bowl: ${config.toilet!.kickerBowl ? 'on' : 'off'}`);
  for (const w of plan.warnings) console.log(`\n  NOTE: ${w}`);

  if (flag('dry-run')) { console.log('\n(dry run: nothing written)\n' + pretty(config)); return; }
  fs.writeFileSync(path.join(root, 'redzone.config.json'), pretty(config) + '\n');
  console.log(`\n  Wrote redzone.config.json`);
  if (fx) console.log(`  Saved league snapshot: ${path.relative(root, saveFixture(path.join(root, 'data/fixtures'), fx))}`);

  const app = opt('app');
  if (app) {
    if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(app)) { console.error(`  Fly app names use lowercase letters, numbers and dashes: ${app}`); process.exit(1); }
    const flyPath = path.join(root, 'fly.toml');
    fs.writeFileSync(flyPath, fs.readFileSync(flyPath, 'utf8').replace(/^app = .*$/m, `app = '${app}'`));
    console.log(`  Set the Fly app name to ${app} (https://${app}.fly.dev)`);
  }
  console.log(`\nNext: "npm start" to run it here, or "npm run deploy:fly" to put it online. Edit redzone.config.json to change brackets or names.\n`);
}

main().catch((e) => { console.error(e); process.exit(1); });
