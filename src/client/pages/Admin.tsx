/* Commissioner console. Every override requires a reason and is written to the audit log server-side. */
import { useCallback, useEffect, useState } from 'react';
import { adminCall, useLeague } from '../api';
import type { Overrides, SeasonConfig } from '../../core/config';
import type { BroadcastSettings, SyncStatus } from '../../core/types';
import { fmt, timeAgo } from '../select';

interface Overview { config: SeasonConfig; overrides: { live: Overrides; sim: Overrides }; settings: BroadcastSettings; audit: { at: string; action: string; feed: string; reason: string; detail: unknown }[]; health: { live: SyncStatus; sim: SyncStatus; simRunning: boolean; espnRequests: number } }

export function Admin() {
  const { state, feed, setFeed } = useLeague();
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [token, setToken] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [ov, setOv] = useState<Overview | null>(null);
  const [reason, setReason] = useState('');
  const load = useCallback(async () => { try { setOv(await adminCall<Overview>('/overview')); setAuthed(true); } catch { setAuthed(false); } }, []);
  useEffect(() => { adminCall<{ admin: boolean }>('/session').then((r) => { setAuthed(r.admin); if (r.admin) void load(); }).catch(() => setAuthed(false)); }, [load]);
  const act = async (path: string, body: Record<string, unknown>, ok = 'Saved') => {
    try { await adminCall(path, { feed, reason, ...body }); setMsg(`${ok}.`); await load(); } catch (e) { setMsg(e instanceof Error ? e.message : 'Failed'); }
  };
  if (authed === null) return <div className="page">Checking access…</div>;
  if (!authed) {
    return (
      <div className="page admin">
        <h1 className="page-title display"><span className="chrome">COMMISSIONER</span> <span className="redmetal">ACCESS</span></h1>
        <form className="panel pad login" onSubmit={async (e) => { e.preventDefault(); try { await adminCall('/login', { token }); setToken(''); await load(); } catch (er) { setMsg(er instanceof Error ? er.message : 'Login failed'); } }}>
          <p className="dim">Viewers have read-only access. Commissioner tools need the private token printed by the server (stored in <code>data/runtime/admin-token.txt</code>, or the <code>ADMIN_TOKEN</code> environment variable).</p>
          <label>Commissioner token <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="current-password" required /></label>
          <button className="tab on" type="submit">Sign in</button>
          {msg && <p className="red">{msg}</p>}
        </form>
      </div>
    );
  }
  if (!ov || !state) return <div className="page">Loading…</div>;
  const o = ov.overrides[feed];
  const teams = [...state.teams].sort((a, b) => a.seed - b.seed);
  const tsel = (name: string) => <select name={name} defaultValue={teams[0]?.id}>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>;
  const form = (fn: (f: FormData) => Record<string, unknown>, path = '/override') => (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); void act(path, fn(new FormData(e.currentTarget))); };
  const h = ov.health;
  return (
    <div className="page admin">
      <h1 className="page-title display"><span className="chrome">COMMISSIONER</span> <span className="redmetal">CONSOLE</span></h1>
      <div className="admin-bar panel pad">
        <span>Editing feed: <b className={feed === 'sim' ? 'blue' : 'green'}>{feed === 'sim' ? 'SIMULATION' : 'LIVE LEAGUE'}</b></span>
        <button className="tab" onClick={() => setFeed(feed === 'sim' ? 'live' : 'sim')}>Switch to {feed === 'sim' ? 'live' : 'simulation'}</button>
        <label className="reason">Reason (required, saved to audit log) <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. ESPN stat correction for Week 15" /></label>
        <button className="tab" onClick={async () => { await adminCall('/logout', {}); setAuthed(false); }}>Sign out</button>
        {msg && <span className="admin-msg gold">{msg}</span>}
      </div>
      <div className="admin-grid">
        <section className="panel pad">
          <h2 className="display">Data integration health</h2>
          <table className="standings"><tbody>
            <tr><td className="l">Last ESPN success</td><td>{timeAgo(h.live.lastSuccessAt)}</td></tr>
            <tr><td className="l">Last attempt</td><td>{timeAgo(h.live.lastAttemptAt)}</td></tr>
            <tr><td className="l">Consecutive failures</td><td className={h.live.consecutiveFailures ? 'red' : 'green'}>{h.live.consecutiveFailures}</td></tr>
            <tr><td className="l">Last error</td><td className="red">{h.live.lastError ?? '—'}</td></tr>
            <tr><td className="l">Poll interval</td><td>{Math.round(h.live.pollIntervalMs / 1000)}s</td></tr>
            <tr><td className="l">ESPN requests this run</td><td>{h.espnRequests}</td></tr>
            <tr><td className="l">Reconciliation</td><td className={state.sync.reconciliation.ok ? 'green' : 'red'}>{state.sync.reconciliation.ok ? 'Engine matches ESPN totals' : `${state.sync.reconciliation.mismatches.length} mismatches`}</td></tr>
          </tbody></table>
          <div className="endpoints">{Object.entries(h.live.endpoints ?? {}).map(([k, v]) => <div key={k}><span className={v.ok ? 'green' : 'red'}>●</span> {k} <span className="dim">{v.status ?? ''} {v.ms}ms {timeAgo(v.at)}</span></div>)}</div>
          <button className="tab on" onClick={() => act('/refresh', {}, 'Refreshed from ESPN')}>Manual refresh now</button>
        </section>
        <section className="panel pad">
          <h2 className="display">Simulated game day</h2>
          <p className="dim">Synthetic plays on the real rosters, scored with the real league rules. Always labeled SIMULATION and kept separate from live data.</p>
          <div className="btn-row">
            {[['kickoff', 'Kickoff (week 14)'], ['week15', 'Round 1 · week 15'], ['championship', 'Finals (week 16)'], ['finale', 'Final minutes (week 17)']].map(([k, l]) => (
              <button key={k} className="tab" onClick={() => act('/sim', { action: 'start', scenario: k }, `Simulation started: ${l}`).then(() => setFeed('sim'))}>{l}</button>
            ))}
          </div>
          <div className="btn-row">
            <button className="tab" onClick={() => act('/sim', { action: 'speed', speed: 1 }, 'Speed 1x')}>1x</button>
            <button className="tab" onClick={() => act('/sim', { action: 'speed', speed: 3 }, 'Speed 3x')}>3x</button>
            <button className="tab" onClick={() => act('/sim', { action: 'speed', speed: 6 }, 'Speed 6x')}>6x</button>
            <button className="tab" onClick={() => act('/sim', { action: 'outage', seconds: 30 }, 'Simulating a 30s ESPN outage')}>Simulate ESPN outage (30s)</button>
            <button className="tab" onClick={() => act('/sim', { action: 'stop' }, 'Simulation stopped')}>Stop</button>
          </div>
          <div className="dim">Status: {h.simRunning ? 'running' : 'stopped'}</div>
        </section>
        <section className="panel pad">
          <h2 className="display">Bracket correction</h2>
          <form onSubmit={form((f) => ({ op: 'seed', teamId: Number(f.get('team')), seed: f.get('seed') ? Number(f.get('seed')) : null }))}>
            <label>Seed override {tsel('team')}<input name="seed" type="number" min={1} max={8} placeholder="1-8 (blank = ESPN)" /></label><button className="tab">Apply seed</button>
          </form>
          <form onSubmit={form((f) => ({ op: 'matchupTeams', matchupId: f.get('m'), teams: f.get('clear') ? null : [Number(f.get('a')), Number(f.get('b'))] }))}>
            <label>Custom matchup <select name="m">{state.bracket.matchups.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.label}</option>)}</select></label>
            <label>Teams {tsel('a')} vs {tsel('b')}</label><label><input type="checkbox" name="clear" /> clear override</label><button className="tab">Apply matchup</button>
          </form>
          <div className="btn-row">
            {[1, 2].map((r) => <span key={r}>
              <button className="tab" onClick={() => act('/override', { op: 'finalizeRound', round: r, value: !o.finalizedRounds.includes(r) })}>{o.finalizedRounds.includes(r) ? `Un-finalize R${r}` : `Finalize R${r} now`}</button>
              <button className="tab" onClick={() => act('/override', { op: 'holdRound', round: r, value: !o.heldRounds.includes(r) })}>{o.heldRounds.includes(r) ? `Release hold R${r}` : `Hold R${r} (pending correction)`}</button>
            </span>)}
          </div>
        </section>
        <section className="panel pad">
          <h2 className="display">Score correction &amp; ties</h2>
          <form onSubmit={form((f) => ({ op: 'scoreAdjust', teamId: Number(f.get('team')), scoringPeriodId: Number(f.get('sp')), delta: Number(f.get('delta')) }))}>
            <label>Team {tsel('team')}</label><label>NFL week <input name="sp" type="number" min={1} max={18} defaultValue={state.currentScoringPeriod} /></label><label>Points (+/-) <input name="delta" type="number" step="0.01" required /></label><button className="tab">Add adjustment</button>
          </form>
          {o.scoreAdjustments.map((a, i) => <div key={i} className="adj">{state.teams.find((t) => t.id === a.teamId)?.name} · wk {a.scoringPeriodId} · {a.delta > 0 ? '+' : ''}{fmt(a.delta)} <span className="dim">({a.reason})</span> <button className="link" onClick={() => act('/override', { op: 'removeAdjustment', index: i })}>remove</button></div>)}
          <form onSubmit={form((f) => ({ op: 'winner', matchupId: f.get('m'), teamId: f.get('clear') ? null : Number(f.get('team')) }))}>
            <label>Resolve tie / force result <select name="m">{state.bracket.matchups.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.status}</option>)}</select></label>
            <label>Higher-score side (winner) {tsel('team')}</label><label><input type="checkbox" name="clear" /> clear</label><button className="tab">Apply</button>
          </form>
        </section>
        <section className="panel pad">
          <h2 className="display">League &amp; season configuration</h2>
          <form onSubmit={form((f) => ({ reconcileHours: Number(f.get('rh')), tieRule: f.get('tie'), thirdPlaceGame: !!f.get('third'), kickerBowl: !!f.get('kicker'), rounds: [{ round: 1, scoringPeriods: String(f.get('r1')).split(',').map(Number) }, { round: 2, scoringPeriods: String(f.get('r2')).split(',').map(Number) }] }), '/config')}>
            <label>ESPN league id <input name="leagueId" defaultValue={ov.config.leagueId} readOnly title="Set with npm run setup (redzone.config.json) or the ESPN_LEAGUE_URL secret" /></label>
            <label>Season <input name="season" type="number" defaultValue={ov.config.season} readOnly title="Set with npm run setup (redzone.config.json) or the ESPN_SEASON secret" /></label>
            <label>Round 1 NFL weeks <input name="r1" defaultValue={ov.config.rounds[0].scoringPeriods.join(',')} /></label>
            <label>Round 2 NFL weeks <input name="r2" defaultValue={ov.config.rounds[1].scoringPeriods.join(',')} /></label>
            <label>Stat-correction window (hours) <input name="rh" type="number" defaultValue={ov.config.reconcileHours} /></label>
            <label>Ties <select name="tie" defaultValue={ov.config.tieRule}><option value="commissioner">Flag for commissioner</option><option value="higher-seed">Higher seed wins</option></select></label>
            <label><input type="checkbox" name="third" defaultChecked={ov.config.championship.thirdPlaceGame} /> Third-place game</label>
            <label><input type="checkbox" name="kicker" defaultChecked={ov.config.toilet.kickerBowl} /> Kicker Bowl (5th place)</label>
            <button className="tab">Save configuration</button>
          </form>
        </section>
        <section className="panel pad">
          <h2 className="display">Broadcast settings</h2>
          <form onSubmit={form((f) => ({ alertsEnabled: !!f.get('alerts'), reducedMotion: !!f.get('rm'), tvRotateSeconds: Number(f.get('rot')), alertCooldownSeconds: Number(f.get('cd')) }), '/settings')}>
            <label><input type="checkbox" name="alerts" defaultChecked={ov.settings.alertsEnabled} /> Broadcast alerts enabled</label>
            <label><input type="checkbox" name="rm" defaultChecked={ov.settings.reducedMotion} /> Reduced motion on TV mode</label>
            <label>TV rotation (seconds) <input name="rot" type="number" defaultValue={ov.settings.tvRotateSeconds} /></label>
            <label>Alert cooldown (seconds) <input name="cd" type="number" defaultValue={ov.settings.alertCooldownSeconds} /></label>
            <button className="tab">Save settings</button>
          </form>
        </section>
        <section className="panel pad">
          <h2 className="display">Historical records</h2>
          <form onSubmit={form((f) => ({ op: 'history', list: f.get('list'), entry: { season: Number(f.get('season')), teamName: f.get('teamName'), owner: f.get('owner'), score: f.get('score'), note: f.get('note') } }))}>
            <label>List <select name="list"><option value="hallOfFame">Hall of Fame (champion)</option><option value="hallOfShame">Hall of Shame (toilet bowl)</option></select></label>
            <label>Season <input name="season" type="number" required /></label><label>Team name <input name="teamName" required /></label><label>Owner <input name="owner" /></label><label>Final score <input name="score" /></label><label>Note <input name="note" /></label>
            <button className="tab">Add verified record</button>
          </form>
          {(['hallOfFame', 'hallOfShame'] as const).map((l) => o.history[l].map((hh, i) => <div key={l + i} className="adj">{l === 'hallOfFame' ? '🏆' : '🚽'} {hh.season} {hh.teamName} <button className="link" onClick={() => act('/override', { op: 'history', list: l, remove: i })}>remove</button></div>))}
        </section>
        <section className="panel pad audit">
          <h2 className="display">Audit log</h2>
          {ov.audit.length === 0 && <div className="dim">No changes yet.</div>}
          {ov.audit.map((a, i) => <div key={i} className="audit-row"><span className="dim">{new Date(a.at).toLocaleString()}</span> <b>{a.action}</b> <span className={a.feed === 'sim' ? 'blue' : 'green'}>[{a.feed}]</span> {a.reason} <code>{JSON.stringify(a.detail).slice(0, 140)}</code></div>)}
        </section>
      </div>
    </div>
  );
}
