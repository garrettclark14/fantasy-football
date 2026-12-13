/* Broadcast alert overlay: queued, rate-limited, never repeats, respects reduced motion. */
import { useEffect, useRef, useState } from 'react';
import type { BroadcastAlert, LeagueState } from '../../core/types';
import { alertMeta } from './Broadcast';
import { Icon, Trophy, GoldenToilet } from './Art';
import { TeamLogo } from './Media';
import { team } from '../select';

const BIG = new Set(['TOUCHDOWN', 'BIGGEST_PLAY', 'LEAD_CHANGE', 'UPSET_ALERT', 'COMEBACK_ALERT', 'CHOKE_ALERT', 'NAIL_BITER', 'MATCHUP_FINAL', 'ADVANCEMENT_CLINCHED', 'SAFE_FROM_TOILET', 'TOILET_BOWL_CHAMPION', 'LEAGUE_CHAMPION', 'HEATING_UP', 'TOILET_WATCH', 'BENCH_REGRET']);

export function useAlertQueue(s: LeagueState | null, opts: { enabled: boolean; cooldownMs: number; onShow?: (a: BroadcastAlert) => void }) {
  const [current, setCurrent] = useState<BroadcastAlert | null>(null);
  const queue = useRef<BroadcastAlert[]>([]);
  const seen = useRef<Set<string> | null>(null);
  const busyUntil = useRef(0);
  useEffect(() => {
    if (!s) return;
    if (!seen.current) { seen.current = new Set(s.alerts.map((a) => a.id)); return; } // don't replay history on load
    for (const a of [...s.alerts].reverse()) {
      if (seen.current.has(a.id)) continue;
      seen.current.add(a.id);
      if (!BIG.has(a.type)) continue;
      queue.current.push(a);
    }
    // collapse floods: keep the highest priority + newest few
    queue.current.sort((x, y) => x.priority - y.priority);
    queue.current = queue.current.slice(0, 4);
  }, [s?.alerts]);
  useEffect(() => {
    const t = setInterval(() => {
      if (!opts.enabled) { queue.current = []; return; }
      if (Date.now() < busyUntil.current || !queue.current.length) return;
      const next = queue.current.shift()!;
      setCurrent(next);
      opts.onShow?.(next);
      const dur = next.priority === 1 ? 6000 : 4200;
      busyUntil.current = Date.now() + dur + opts.cooldownMs;
      setTimeout(() => setCurrent((c) => (c?.id === next.id ? null : c)), dur);
    }, 400);
    return () => clearInterval(t);
  }, [opts.enabled, opts.cooldownMs]);
  return { current, dismiss: () => setCurrent(null) };
}

export function AlertOverlay({ s, alert, onDismiss, variant = 'banner' }: { s: LeagueState; alert: BroadcastAlert | null; onDismiss: () => void; variant?: 'banner' | 'tv' }) {
  if (!alert) return null;
  const meta = alertMeta(alert);
  const t = team(s, alert.teamId);
  const toilet = alert.type === 'TOILET_BOWL_CHAMPION' || alert.type === 'TOILET_WATCH' || alert.type === 'SAFE_FROM_TOILET';
  return (
    <div className={`alert-overlay ${variant} ${meta.cls}`} role="alert" onClick={onDismiss}>
      <div className="ao-sweep" />
      <div className="ao-inner">
        <div className="ao-icon">{alert.type === 'LEAGUE_CHAMPION' ? <Trophy size={54} /> : alert.type === 'TOILET_BOWL_CHAMPION' ? <GoldenToilet size={54} /> : <Icon name={meta.icon} size={40} />}</div>
        <div className="ao-text">
          <div className={`ao-title display ${toilet ? 'redmetal' : meta.cls === 'gold' ? 'goldmetal' : 'chrome'}`}>{alert.title}</div>
          <div className="ao-msg">{alert.message}</div>
          {alert.simulated && <div className="ao-sim">SIMULATION</div>}
        </div>
        {t && <TeamLogo team={t} size={58} />}
      </div>
    </div>
  );
}
