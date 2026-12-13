import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { FeedManager, loadDemoFixture, randomToken } from './feeds';
import { JsonStore } from './store';
import { loadLeagueConfig } from './leagueConfig';
import { findFixture } from './captureLeague';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const port = Number(process.env.PORT ?? (args.includes('--port') ? args[args.indexOf('--port') + 1] : 8787));
const store = new JsonStore(process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data/runtime'));

let adminToken = process.env.ADMIN_TOKEN ?? '';
const tokenFile = path.join(store.dir, 'admin-token.txt');
if (!adminToken) {
  if (fs.existsSync(tokenFile)) adminToken = fs.readFileSync(tokenFile, 'utf8').trim();
  else { adminToken = randomToken(18); fs.writeFileSync(tokenFile, adminToken, { mode: 0o600 }); }
}

const config = loadLeagueConfig(root);
// A saved league snapshot (from `npm run setup`, or captured on an earlier boot) shows before the first live update.
const demo = loadDemoFixture(root);
const isDemoLeague = demo.leagueId === config.leagueId && demo.seasonId === config.season;
const fixture = config.leagueId ? findFixture([store.dir, path.join(root, 'data/fixtures')], config.leagueId, config.season) ?? (isDemoLeague ? demo : null) : null;
const manager = new FeedManager(store, fixture, {
  baseConfig: config,
  nameFromEspn: config.nameFromEspn,
  demoFixture: demo,
  liveIntervalMs: Math.max(15000, Number(process.env.LIVE_POLL_MS ?? 20000)),
  enableLive: process.env.DISABLE_LIVE !== '1',
});
manager.startLive();
if (args.includes('--simulate') || process.env.SIMULATE === '1' || !config.leagueId) manager.startSim(process.env.SIM_SCENARIO ?? 'kickoff', 20261210, Number(process.env.SIM_SPEED ?? 1) || 1);

const server = createApp({ manager, adminToken, distDir: path.join(root, 'dist') });
server.listen(port, process.env.HOST ?? '127.0.0.1', () => {
  const title = `${config.brand} REDZONE`.toUpperCase();
  console.log(`\n  ${title} is on the air:  http://localhost:${port}`);
  if (config.leagueId) console.log(`  League: ${config.leagueName} (ESPN ${config.leagueId}, ${config.season})`);
  else console.log('  No ESPN league set up yet. Run "npm run setup" with your league link. Showing the demo league for now.');
  console.log(`  Simulated game day:  http://localhost:${port}/?feed=sim${manager.simRunning ? '' : '  (start it from /admin)'}`);
  console.log(`  TV mode:             http://localhost:${port}/tv`);
  console.log(process.env.ADMIN_TOKEN ? '  Commissioner token: from the ADMIN_TOKEN secret\n' : `  Commissioner token (keep private): stored in ${tokenFile}\n`);
});
const shutdown = () => { manager.stop(); server.close(); process.exit(0); };
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
