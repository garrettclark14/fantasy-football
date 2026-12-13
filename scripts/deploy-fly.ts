/**
 * Puts RedZone online on Fly.io:  npm run deploy:fly
 *
 * Safe to run again: it creates only what is missing.
 *   1. Checks the Fly CLI is installed and you're logged in (opens the browser login if not)
 *   2. Creates the Fly app named in fly.toml (asks for a name the first time)
 *   3. Creates the 1 GB data volume
 *   4. Sets ADMIN_TOKEN (your commissioner password) if it isn't set, plus ESPN_S2/ESPN_SWID for private leagues
 *   5. Deploys, then checks the site's health
 * Cost: about $4/month on Fly's smallest always-on machine (check fly.io/pricing).
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const flyToml = path.join(root, 'fly.toml');
const PLACEHOLDER = 'your-redzone-app';
const win = process.platform === 'win32';

function fly(args: string[], opts: { capture?: boolean; allowFail?: boolean } = {}) {
  const r = spawnSync(win ? 'fly.exe' : 'fly', args, { cwd: root, stdio: opts.capture ? ['inherit', 'pipe', 'pipe'] : 'inherit', encoding: 'utf8' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ENOENT') return { ok: false, missing: true, out: '', err: '' };
  const ok = r.status === 0;
  if (!ok && !opts.allowFail) { console.error(`\nfly ${args.join(' ')} failed.${opts.capture ? `\n${r.stderr || r.stdout}` : ''}`); process.exit(1); }
  return { ok, missing: false, out: r.stdout ?? '', err: r.stderr ?? '' };
}
const ask = async (q: string) => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); const a = (await rl.question(q)).trim(); rl.close(); return a; };

async function main() {
  if (!fs.existsSync(path.join(root, 'redzone.config.json')) && !process.env.ESPN_LEAGUE_URL) {
    console.error('Run "npm run setup" with your ESPN league link first.'); process.exit(1);
  }
  // 1. CLI + login
  if (fly(['version'], { capture: true, allowFail: true }).missing) {
    console.error(`\nThe Fly CLI isn't installed. Install it, open a new terminal, and run this again:\n  ${win ? 'Windows (PowerShell):  iwr https://fly.io/install.ps1 -useb | iex' : 'macOS/Linux:  curl -L https://fly.io/install.sh | sh   (or: brew install flyctl)'}\n`);
    process.exit(1);
  }
  if (!fly(['auth', 'whoami'], { capture: true, allowFail: true }).ok) {
    console.log('\nLog in to Fly.io (a browser window opens; new accounts need a card on file):');
    fly(['auth', 'login']);
  }

  // 2. App name
  let toml = fs.readFileSync(flyToml, 'utf8');
  let app = toml.match(/^app = '([^']+)'/m)?.[1] ?? PLACEHOLDER;
  if (app === PLACEHOLDER) {
    const cfg = fs.existsSync(path.join(root, 'redzone.config.json')) ? JSON.parse(fs.readFileSync(path.join(root, 'redzone.config.json'), 'utf8')) : {};
    const suggested = `${String(cfg.brand ?? cfg.leagueName ?? 'my').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'my'}-redzone`;
    app = (await ask(`Fly app name, also your web address https://<name>.fly.dev [${suggested}]: `)) || suggested;
    if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(app)) { console.error('Use lowercase letters, numbers and dashes.'); process.exit(1); }
    toml = toml.replace(/^app = .*$/m, `app = '${app}'`);
    fs.writeFileSync(flyToml, toml);
  }
  const region = toml.match(/^primary_region = '([^']+)'/m)?.[1] ?? 'iad';
  const apps = fly(['apps', 'list', '--json'], { capture: true, allowFail: true });
  const exists = apps.ok && (JSON.parse(apps.out || '[]') as { Name?: string; name?: string }[]).some((a) => (a.Name ?? a.name) === app);
  if (!exists) {
    console.log(`\nCreating Fly app ${app}...`);
    const r = fly(['apps', 'create', app], { allowFail: true });
    if (!r.ok) { console.error(`Could not create "${app}". The name may be taken: change app = '...' in fly.toml and run this again.`); process.exit(1); }
  }

  // 3. Volume for scores, settings and history
  const vols = fly(['volumes', 'list', '--app', app, '--json'], { capture: true, allowFail: true });
  const hasVol = vols.ok && (JSON.parse(vols.out || '[]') as { name: string }[]).some((v) => v.name === 'redzone_data');
  if (!hasVol) {
    console.log(`\nCreating the 1 GB data volume in ${region}...`);
    fly(['volumes', 'create', 'redzone_data', '--size', '1', '--region', region, '--app', app, '--yes']);
  }

  // 4. Secrets
  const sec = fly(['secrets', 'list', '--app', app, '--json'], { capture: true, allowFail: true });
  const names = new Set(sec.ok ? (JSON.parse(sec.out || '[]') as { name?: string; Name?: string }[]).map((s) => s.name ?? s.Name) : []);
  const toSet: string[] = [];
  let newToken = '';
  if (!names.has('ADMIN_TOKEN')) { newToken = crypto.randomBytes(18).toString('base64url'); toSet.push(`ADMIN_TOKEN=${newToken}`); }
  for (const k of ['ESPN_S2', 'ESPN_SWID', 'ESPN_LEAGUE_URL']) if (process.env[k] && !names.has(k)) toSet.push(`${k}=${process.env[k]}`);
  if (toSet.length) fly(['secrets', 'set', ...toSet, '--app', app, '--stage']);
  if (newToken) {
    fs.writeFileSync(path.join(root, '.admin-token.txt'), newToken + '\n', { mode: 0o600 });
    console.log(`\nCommissioner token (for https://${app}.fly.dev/admin), also saved to .admin-token.txt:\n  ${newToken}\n`);
  }

  // 5. Deploy + health
  console.log(`\nDeploying (the first build takes a few minutes)...`);
  fly(['deploy', '--app', app, '--ha=false']);
  const url = `https://${app}.fly.dev`;
  try {
    const h = await (await fetch(`${url}/api/health`)).json() as { live?: { lastError?: string | null; lastSuccessAt?: string | null } };
    console.log(`\nLive at ${url}`);
    console.log(h.live?.lastError ? `ESPN status: ${h.live.lastError}` : `ESPN status: synced ${h.live?.lastSuccessAt ?? '(first sync in progress)'}`);
  } catch { console.log(`\nDeployed. Open ${url} (it can take a minute to answer the first time).`); }
}

main().catch((e) => { console.error(e); process.exit(1); });
