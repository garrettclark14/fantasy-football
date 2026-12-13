/** HTTP API + static hosting. Read-only for viewers; admin endpoints require a session. */
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FeedManager, FeedName } from './feeds';
import { randomToken } from './feeds';
import { ALERT_RULES } from '../core/alerts';
import type { Overrides } from '../core/config';

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://a.espncdn.com https://g.espncdn.com https://mystique-api.fantasy.espn.com; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; script-src 'self'; frame-ancestors 'none'",
};

export interface AppOptions { manager: FeedManager; adminToken: string; distDir: string }

const sha = (s: string) => crypto.createHash('sha256').update(s).digest();
function safeEqual(a: string, b: string) { return crypto.timingSafeEqual(sha(a), sha(b)); }

export function createApp(o: AppOptions) {
  const { manager } = o;
  const sessions = new Map<string, number>(); // id -> expiry
  const attempts = new Map<string, { n: number; reset: number }>();
  const sseClients = new Set<{ res: http.ServerResponse; feed: FeedName }>();
  manager.on((feed, seq) => {
    for (const c of sseClients) if (c.feed === feed) c.res.write(`event: update\ndata: ${JSON.stringify({ feed, seq })}\n\n`);
  });
  setInterval(() => { for (const c of sseClients) c.res.write(': ping\n\n'); }, 20000).unref();

  const send = (res: http.ServerResponse, code: number, body: unknown, headers: Record<string, string> = {}) => {
    const data = typeof body === 'string' ? body : JSON.stringify(body);
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...headers });
    res.end(data);
  };
  const readBody = (req: http.IncomingMessage) => new Promise<unknown>((resolve, reject) => {
    let size = 0; const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => { size += c.length; if (size > 64 * 1024) { reject(new Error('Body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('Invalid JSON')); } });
  });
  const cookie = (req: http.IncomingMessage, name: string) => (req.headers.cookie ?? '').split(';').map((x) => x.trim().split('=')).find(([k]) => k === name)?.[1];
  const isAdmin = (req: http.IncomingMessage) => {
    const sid = cookie(req, 'rz_admin');
    const exp = sid ? sessions.get(sid) : undefined;
    return !!exp && exp > Date.now();
  };
  const sameOrigin = (req: http.IncomingMessage) => {
    const origin = req.headers.origin;
    if (req.headers['x-requested-with'] !== 'redzone') return false;
    if (!origin) return true;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
  };
  const feedOf = (u: URL): FeedName => (u.searchParams.get('feed') === 'sim' ? 'sim' : 'live');

  async function handleAdmin(req: http.IncomingMessage, res: http.ServerResponse, u: URL) {
    const route = u.pathname.replace('/api/admin', '');
    if (req.method === 'POST' && route === '/login') {
      if (!sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });
      const ip = req.socket.remoteAddress ?? '?';
      const a = attempts.get(ip) ?? { n: 0, reset: Date.now() + 60000 };
      if (Date.now() > a.reset) { a.n = 0; a.reset = Date.now() + 60000; }
      if (++a.n > 5) { attempts.set(ip, a); return send(res, 429, { error: 'Too many attempts. Wait a minute.' }); }
      attempts.set(ip, a);
      const body = (await readBody(req)) as { token?: string };
      if (typeof body.token !== 'string' || !safeEqual(body.token, o.adminToken)) return send(res, 401, { error: 'Invalid commissioner token' });
      const sid = randomToken(32);
      sessions.set(sid, Date.now() + 12 * 3600 * 1000);
      return send(res, 200, { ok: true }, { 'Set-Cookie': `rz_admin=${sid}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=43200` });
    }
    if (route === '/session') return send(res, 200, { admin: isAdmin(req) });
    if (!isAdmin(req)) return send(res, 401, { error: 'Commissioner login required' });
    if (req.method === 'POST' && !sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });
    if (req.method === 'POST' && route === '/logout') {
      const sid = cookie(req, 'rz_admin'); if (sid) sessions.delete(sid);
      return send(res, 200, { ok: true }, { 'Set-Cookie': 'rz_admin=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0' });
    }
    if (req.method === 'GET' && route === '/overview') {
      return send(res, 200, {
        config: manager.config, overrides: manager.overrides, settings: manager.settings, audit: manager.auditLog(),
        health: { live: manager.get('live')?.sync ?? manager.liveSync, sim: manager.simSync, simRunning: manager.simRunning, espnRequests: manager.client.requestCount },
        alertRules: ALERT_RULES,
      });
    }
    if (req.method !== 'POST') return send(res, 404, { error: 'Not found' });
    const body = (await readBody(req)) as Record<string, unknown>;
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
    const feed: FeedName = body.feed === 'sim' ? 'sim' : 'live';
    if (route === '/refresh') {
      manager.client.clearCache();
      const ms = await manager.pollLive();
      manager.audit({ actor: 'commissioner', action: 'manual-refresh', feed: 'live', detail: { nextMs: ms }, reason: reason || 'manual refresh' });
      return send(res, 200, { ok: true, sync: manager.get('live')?.sync ?? manager.liveSync });
    }
    if (route === '/settings') {
      const s = manager.settings;
      if (typeof body.alertsEnabled === 'boolean') s.alertsEnabled = body.alertsEnabled;
      if (typeof body.reducedMotion === 'boolean') s.reducedMotion = body.reducedMotion;
      if (typeof body.tvRotateSeconds === 'number') s.tvRotateSeconds = Math.max(5, Math.min(120, Math.round(body.tvRotateSeconds)));
      if (typeof body.alertCooldownSeconds === 'number') s.alertCooldownSeconds = Math.max(2, Math.min(60, Math.round(body.alertCooldownSeconds)));
      manager.saveSettings();
      manager.audit({ actor: 'commissioner', action: 'settings', feed: 'live', detail: s, reason: reason || 'broadcast settings' });
      return send(res, 200, { ok: true, settings: s });
    }
    if (route === '/sim') {
      const action = String(body.action ?? '');
      if (action === 'start') manager.startSim(String(body.scenario ?? 'kickoff'), Number(body.seed ?? 20261210) || 20261210, Number(body.speed ?? 1) || 1);
      else if (action === 'stop') manager.stopSim();
      else if (action === 'outage') manager.simOutage(Math.max(5, Math.min(300, Number(body.seconds ?? 30))));
      else if (action === 'speed') manager.setSimSpeed(Number(body.speed ?? 1));
      else return send(res, 400, { error: 'Unknown simulation action' });
      return send(res, 200, { ok: true, running: manager.simRunning });
    }
    if (route === '/config') {
      const c = manager.config;
      if (!reason) return send(res, 400, { error: 'A reason is required for configuration changes' });
      if (body.reconcileHours != null) { const v = Number(body.reconcileHours); if (!(v >= 0 && v <= 240)) return send(res, 400, { error: 'reconcileHours must be 0-240' }); c.reconcileHours = v; }
      if (body.tieRule != null) { if (!['commissioner', 'higher-seed'].includes(String(body.tieRule))) return send(res, 400, { error: 'Bad tieRule' }); c.tieRule = body.tieRule as 'commissioner'; }
      if (body.thirdPlaceGame != null) c.championship.thirdPlaceGame = !!body.thirdPlaceGame;
      if (body.kickerBowl != null) c.toilet.kickerBowl = !!body.kickerBowl;
      // The league itself comes from redzone.config.json / ESPN_LEAGUE_URL, so it can't drift from the saved snapshot.
      if ((body.season != null && Number(body.season) !== c.season) || (body.leagueId != null && Number(body.leagueId) !== c.leagueId)) return send(res, 400, { error: 'The league and season are set with npm run setup (redzone.config.json) or the ESPN_LEAGUE_URL secret, then a restart' });
      if (body.rounds != null) {
        const r = body.rounds as { round: number; scoringPeriods: number[] }[];
        const ok = Array.isArray(r) && r.length === 2 && r.every((x, i) => x.round === i + 1 && Array.isArray(x.scoringPeriods) && x.scoringPeriods.length >= 1 && x.scoringPeriods.every((n) => Number.isInteger(n) && n >= 1 && n <= 18));
        if (!ok) return send(res, 400, { error: 'rounds must be two rounds of NFL weeks (1-18)' });
        c.rounds = r;
      }
      manager.saveConfig();
      manager.audit({ actor: 'commissioner', action: 'config', feed: 'live', detail: body, reason });
      manager.rebuild('live');
      return send(res, 200, { ok: true, config: c });
    }
    if (route === '/override') {
      if (!reason) return send(res, 400, { error: 'A reason is required for every override (it is recorded in the audit log)' });
      const ov: Overrides = manager.overrides[feed];
      const op = String(body.op ?? '');
      const teamIds = (manager.get(feed)?.teams ?? []).map((t) => t.id);
      const isTeam = (v: unknown) => typeof v === 'number' && teamIds.includes(v);
      const matchupIds = ['CH-R1-1', 'CH-R1-2', 'TB-R1-1', 'TB-R1-2', 'CH-F', 'CH-3', 'TB-F'];
      switch (op) {
        case 'seed':
          if (!isTeam(body.teamId)) return send(res, 400, { error: 'Unknown team' });
          if (body.seed == null) delete ov.seeds[String(body.teamId)];
          else { const sd = Number(body.seed); if (!(Number.isInteger(sd) && sd >= 1 && sd <= 8)) return send(res, 400, { error: 'Seed must be 1-8' }); ov.seeds[String(body.teamId)] = sd; }
          break;
        case 'scoreAdjust': {
          const d = Number(body.delta), sp = Number(body.scoringPeriodId);
          if (!isTeam(body.teamId) || !Number.isFinite(d) || Math.abs(d) > 200 || !Number.isInteger(sp)) return send(res, 400, { error: 'teamId, scoringPeriodId and delta (|delta| ≤ 200) required' });
          ov.scoreAdjustments.push({ teamId: body.teamId as number, scoringPeriodId: sp, delta: Math.round(d * 100) / 100, reason });
          break;
        }
        case 'removeAdjustment': {
          const i = Number(body.index); if (!(i >= 0 && i < ov.scoreAdjustments.length)) return send(res, 400, { error: 'Bad index' });
          ov.scoreAdjustments.splice(i, 1); break;
        }
        case 'winner':
          if (!matchupIds.includes(String(body.matchupId))) return send(res, 400, { error: 'Unknown matchup' });
          if (body.teamId == null) delete ov.winners[String(body.matchupId)];
          else { if (!isTeam(body.teamId)) return send(res, 400, { error: 'Unknown team' }); ov.winners[String(body.matchupId)] = body.teamId as number; }
          break;
        case 'matchupTeams': {
          const mid = String(body.matchupId); const t = body.teams as number[] | null;
          if (!matchupIds.includes(mid)) return send(res, 400, { error: 'Unknown matchup' });
          if (t == null) delete ov.matchupTeams[mid];
          else { if (!Array.isArray(t) || t.length !== 2 || !t.every(isTeam) || t[0] === t[1]) return send(res, 400, { error: 'Two different teams required' }); ov.matchupTeams[mid] = [t[0], t[1]]; }
          break;
        }
        case 'finalizeRound': case 'holdRound': {
          const r = Number(body.round); if (![1, 2].includes(r)) return send(res, 400, { error: 'Round must be 1 or 2' });
          const list = op === 'finalizeRound' ? ov.finalizedRounds : ov.heldRounds;
          const i = list.indexOf(r);
          if (body.value && i < 0) list.push(r); if (!body.value && i >= 0) list.splice(i, 1);
          break;
        }
        case 'history': {
          const listName = body.list === 'hallOfShame' ? 'hallOfShame' : 'hallOfFame';
          const e = body.entry as Record<string, unknown> | undefined;
          if (body.remove != null) { const i = Number(body.remove); ov.history[listName].splice(i, 1); break; }
          if (!e || !Number.isInteger(e.season) || typeof e.teamName !== 'string' || !e.teamName.trim()) return send(res, 400, { error: 'season and teamName required' });
          ov.history[listName].push({ season: e.season as number, teamName: String(e.teamName).slice(0, 80), owner: String(e.owner ?? '').slice(0, 80), score: e.score ? String(e.score).slice(0, 40) : undefined, note: e.note ? String(e.note).slice(0, 200) : undefined });
          ov.history[listName].sort((a, b) => b.season - a.season);
          break;
        }
        default: return send(res, 400, { error: 'Unknown override op' });
      }
      manager.saveOverrides();
      manager.audit({ actor: 'commissioner', action: `override:${op}`, feed, detail: { ...body, reason: undefined }, reason });
      manager.rebuild(feed);
      return send(res, 200, { ok: true, overrides: ov });
    }
    return send(res, 404, { error: 'Not found' });
  }

  /** Puts the league's name and logo words into the page (meta tags, so the strict CSP needs no inline script). */
  const esc = (v: string) => v.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
  function brandHtml(html: string) {
    const c = manager.config;
    const title = `${c.brand} RedZone`;
    return html
      .replaceAll('__RZ_TITLE__', esc(title)).replaceAll('__RZ_DESC__', esc(`${title}: live playoff broadcast for ${c.leagueName}`))
      .replaceAll('__RZ_BRAND_SUB__', esc(c.brandSub)).replaceAll('__RZ_BRAND__', esc(c.brand)).replaceAll('__RZ_LEAGUE__', esc(c.leagueName));
  }

  function serveStatic(req: http.IncomingMessage, res: http.ServerResponse, u: URL) {
    let file = path.normalize(path.join(o.distDir, decodeURIComponent(u.pathname)));
    if (!file.startsWith(o.distDir)) return send(res, 400, { error: 'Bad path' });
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(o.distDir, 'index.html');
    if (!fs.existsSync(file)) {
      res.writeHead(503, { 'Content-Type': 'text/plain' });
      return res.end('Frontend not built yet. Run "npm run build" (or "npm start").');
    }
    const ext = path.extname(file);
    if (path.basename(file) === 'index.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache', ...SECURITY_HEADERS });
      return res.end(brandHtml(fs.readFileSync(file, 'utf8')));
    }
    res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Cache-Control': u.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', ...SECURITY_HEADERS });
    fs.createReadStream(file).pipe(res);
  }

  return http.createServer(async (req, res) => {
    const u = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (u.pathname === '/api/state') {
        const feed = feedOf(u);
        const s = manager.get(feed);
        if (!s) return send(res, feed === 'sim' ? 404 : 503, { error: feed === 'sim' ? 'Simulation is not running' : 'No ESPN data yet', sync: feed === 'live' ? manager.liveSync : manager.simSync, simRunning: manager.simRunning });
        const etag = `"${feed}-${s.sequence}-${s.sync.lastAttemptAt}-${s.sync.stale}"`;
        if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag }); return res.end(); }
        return send(res, 200, s, { ETag: etag });
      }
      if (u.pathname === '/api/refresh') {
        if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
        if (!sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });
        const r = await manager.manualRefresh();
        return send(res, r.ok ? 200 : 429, r, r.ok ? {} : { 'Retry-After': String(Math.max(1, Math.ceil((Date.parse(r.availableAt) - Date.now()) / 1000))) });
      }
      if (u.pathname === '/manifest.webmanifest') {
        const c = manager.config;
        return send(res, 200, { name: `${c.brand} RedZone`, short_name: 'RedZone', description: `Live playoff broadcast for ${c.leagueName}`, start_url: '/', display: 'standalone', background_color: '#07080a', theme_color: '#07080a', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }] }, { 'Content-Type': MIME['.webmanifest'] });
      }
      if (u.pathname === '/api/health') return send(res, 200, { ok: true, live: manager.get('live')?.sync ?? manager.liveSync, simRunning: manager.simRunning });
      if (u.pathname === '/api/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', ...SECURITY_HEADERS });
        res.write('retry: 3000\n\n');
        const c = { res, feed: feedOf(u) };
        sseClients.add(c);
        req.on('close', () => sseClients.delete(c));
        return;
      }
      if (u.pathname.startsWith('/api/admin')) return await handleAdmin(req, res, u);
      if (u.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
      return serveStatic(req, res, u);
    } catch (e) {
      return send(res, 400, { error: e instanceof Error ? e.message : 'Bad request' });
    }
  });
}
