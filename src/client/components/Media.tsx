import { useState } from 'react';
import type { Pos, Team } from '../../core/types';
import { headshotUrl, proTeamLogo, PRO_TEAMS } from '../../core/constants';

const PALETTE = ['#d62b2b', '#f4c34a', '#3fb6ff', '#39d353', '#a970ff', '#ff8a3d', '#e84a8f', '#2ad4c4'];
function initials(name: string) {
  const w = name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean);
  return (w.length >= 2 ? w[0][0] + w[1][0] : (w[0] ?? '?').slice(0, 2)).toUpperCase();
}

/** Team logo from ESPN with a styled helmet-badge fallback (no broken images). */
export function TeamLogo({ team, size = 44, ring }: { team?: Team; size?: number; ring?: 'gold' | 'red' | 'green' | null }) {
  const [failed, setFailed] = useState(false);
  const color = PALETTE[((team?.id ?? 0) - 1 + PALETTE.length) % PALETTE.length];
  const ringStyle = ring ? { boxShadow: `0 0 0 2px ${ring === 'gold' ? 'var(--gold)' : ring === 'red' ? 'var(--red)' : 'var(--green)'}, 0 0 12px ${ring === 'gold' ? 'rgba(244,195,74,.5)' : ring === 'red' ? 'rgba(255,45,45,.5)' : 'rgba(57,255,106,.5)'}` } : {};
  return (
    <span className="team-logo" style={{ width: size, height: size, ...ringStyle }} title={team?.name}>
      {team?.logo && !failed ? (
        <img src={team.logo} alt="" width={size} height={size} loading="lazy" onError={() => setFailed(true)} referrerPolicy="no-referrer" />
      ) : (
        <span className="logo-fallback" style={{ background: `radial-gradient(circle at 35% 30%, ${color}, #111 85%)`, fontSize: size * 0.38 }}>{initials(team?.name ?? '?')}</span>
      )}
    </span>
  );
}

export function ProLogo({ proTeamId, size = 22 }: { proTeamId: number; size?: number }) {
  const [failed, setFailed] = useState(false);
  const url = proTeamLogo(proTeamId);
  const ab = PRO_TEAMS[proTeamId]?.abbrev ?? '';
  if (!url || failed) return <span className="pro-fallback" style={{ width: size, height: size, fontSize: size * 0.36 }}>{ab}</span>;
  return <img className="pro-logo" src={url} alt={ab} width={size} height={size} loading="lazy" onError={() => setFailed(true)} referrerPolicy="no-referrer" />;
}

export function PlayerHead({ playerId, position, proTeamId, name, size = 34 }: { playerId: number; position: Pos; proTeamId: number; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const url = headshotUrl(playerId, position, proTeamId);
  if (!url || failed || playerId < -100000) {
    return <span className="head-fallback" style={{ width: size, height: size, fontSize: size * 0.36 }}>{initials(name)}</span>;
  }
  return <span className="player-head" style={{ width: size, height: size }}><img src={url} alt="" loading="lazy" onError={() => setFailed(true)} referrerPolicy="no-referrer" /></span>;
}
