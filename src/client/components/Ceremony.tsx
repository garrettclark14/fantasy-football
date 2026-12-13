/* Championship + Toilet Bowl ceremonies. Replayable. */
import { useEffect, useMemo, useState } from 'react';
import type { LeagueState } from '../../core/types';
import { fmt, team } from '../select';
import { GoldenToilet, Trophy } from './Art';
import { TeamLogo } from './Media';

function Confetti({ colors, count = 90 }: { colors: string[]; count?: number }) {
  const pieces = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: (i * 37) % 100, delay: (i % 17) * 0.18, dur: 3 + ((i * 7) % 10) / 4, color: colors[i % colors.length], rot: (i * 47) % 360, w: 6 + (i % 4) * 2,
  })), [colors, count]);
  return <div className="confetti" aria-hidden="true">{pieces.map((p, i) => <i key={i} style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, background: p.color, transform: `rotate(${p.rot}deg)`, width: p.w }} />)}</div>;
}

export function Ceremony({ s, kind, preview }: { s: LeagueState; kind: 'champion' | 'toilet'; preview?: number | null }) {
  const [run, setRun] = useState(0);
  const decided = kind === 'champion' ? s.bracket.champion : s.bracket.toiletChampion;
  const teamId = decided ?? preview ?? null;
  const m = s.bracket.matchups.find((x) => x.id === (kind === 'champion' ? 'CH-F' : 'TB-F'));
  const t = team(s, teamId);
  const other = m?.sides.find((x) => x && x.teamId !== teamId);
  const mine = m?.sides.find((x) => x && x.teamId === teamId);
  useEffect(() => { setRun((r) => r + 1); }, [teamId]);
  if (!t) {
    return (
      <div className={`ceremony ${kind} pending`}>
        {kind === 'champion' ? <Trophy size={180} /> : <GoldenToilet size={180} />}
        <h1 className={`display ${kind === 'champion' ? 'goldmetal' : 'redmetal'}`}>{kind === 'champion' ? 'LEAGUE CHAMPION' : 'TOILET BOWL CHAMPION'}</h1>
        <p className="muted">Not decided yet. The ceremony unlocks once the final is official (all games final and reconciled).</p>
      </div>
    );
  }
  return (
    <div key={run} className={`ceremony ${kind}`}>
      <div className="cer-lights" />
      <Confetti colors={kind === 'champion' ? ['#f4c34a', '#fff3c4', '#ffffff', '#c8901d'] : ['#ff2d2d', '#f4c34a', '#5a0a0a', '#ffffff']} />
      <div className="cer-stage">
        <div className="cer-season display">{s.league.season} {kind === 'champion' ? `${s.league.name.toUpperCase()} CHAMPIONSHIP` : 'TOILET BOWL CHAMPIONSHIP'}</div>
        <div className="cer-trophy">{kind === 'champion' ? <Trophy size={210} /> : <GoldenToilet size={210} />}</div>
        <TeamLogo team={t} size={120} ring={kind === 'champion' ? 'gold' : 'red'} />
        <h1 className={`cer-title display ${kind === 'champion' ? 'goldmetal' : 'redmetal'}`}>{kind === 'champion' ? 'LEAGUE CHAMPION' : 'TOILET BOWL CHAMPION'}</h1>
        <div className="cer-team display chrome">{t.name}</div>
        <div className="cer-owner">{t.owner}</div>
        {mine && other && <div className="cer-score num">{fmt(mine.total)} <span className="dim">–</span> {fmt(other.total)} <span className="dim">vs {team(s, other.teamId)?.name}</span></div>}
        <div className="cer-banner">{kind === 'champion' ? 'Enshrined in the Hall of Fame' : 'Permanently enshrined in the Hall of Shame. Long may they reign.'}</div>
        {(s.mode === 'simulation' || !decided) && <div className="cer-sim">{s.mode === 'simulation' ? 'SIMULATION — NOT A REAL RESULT' : 'PREVIEW — NOT DECIDED'}</div>}
        <button className="tab on replay" onClick={() => setRun((r) => r + 1)}>Replay ceremony</button>
      </div>
    </div>
  );
}
