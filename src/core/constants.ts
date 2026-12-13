// ESPN fantasy football id maps (verified against a real ESPN league, Dec 2026).
import type { Pos, Slot } from './types';

export const POSITION_BY_ID: Record<number, Pos> = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' };

export const SLOT_BY_ID: Record<number, Slot> = {
  0: 'QB', 2: 'RB', 4: 'WR', 6: 'TE', 16: 'D/ST', 17: 'K', 20: 'BE', 21: 'IR', 23: 'FLEX',
  // Other ESPN flex-style slots count as starters and show as FLEX: 1 TQB, 3 RB/WR, 5 WR/TE, 7 OP (superflex).
  1: 'FLEX', 3: 'FLEX', 5: 'FLEX', 7: 'FLEX',
};
/** Order starters are displayed in (matches ESPN lineup order). */
export const SLOT_ORDER: Slot[] = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'D/ST', 'K', 'BE', 'IR'];
export const STARTER_SLOTS = new Set<Slot>(['QB', 'RB', 'WR', 'TE', 'FLEX', 'D/ST', 'K']);

export const PRO_TEAMS: Record<number, { abbrev: string; name: string; espn: string }> = {
  0: { abbrev: 'FA', name: 'Free Agent', espn: '' },
  1: { abbrev: 'ATL', name: 'Falcons', espn: 'atl' }, 2: { abbrev: 'BUF', name: 'Bills', espn: 'buf' },
  3: { abbrev: 'CHI', name: 'Bears', espn: 'chi' }, 4: { abbrev: 'CIN', name: 'Bengals', espn: 'cin' },
  5: { abbrev: 'CLE', name: 'Browns', espn: 'cle' }, 6: { abbrev: 'DAL', name: 'Cowboys', espn: 'dal' },
  7: { abbrev: 'DEN', name: 'Broncos', espn: 'den' }, 8: { abbrev: 'DET', name: 'Lions', espn: 'det' },
  9: { abbrev: 'GB', name: 'Packers', espn: 'gb' }, 10: { abbrev: 'TEN', name: 'Titans', espn: 'ten' },
  11: { abbrev: 'IND', name: 'Colts', espn: 'ind' }, 12: { abbrev: 'KC', name: 'Chiefs', espn: 'kc' },
  13: { abbrev: 'LV', name: 'Raiders', espn: 'lv' }, 14: { abbrev: 'LAR', name: 'Rams', espn: 'lar' },
  15: { abbrev: 'MIA', name: 'Dolphins', espn: 'mia' }, 16: { abbrev: 'MIN', name: 'Vikings', espn: 'min' },
  17: { abbrev: 'NE', name: 'Patriots', espn: 'ne' }, 18: { abbrev: 'NO', name: 'Saints', espn: 'no' },
  19: { abbrev: 'NYG', name: 'Giants', espn: 'nyg' }, 20: { abbrev: 'NYJ', name: 'Jets', espn: 'nyj' },
  21: { abbrev: 'PHI', name: 'Eagles', espn: 'phi' }, 22: { abbrev: 'ARI', name: 'Cardinals', espn: 'ari' },
  23: { abbrev: 'PIT', name: 'Steelers', espn: 'pit' }, 24: { abbrev: 'LAC', name: 'Chargers', espn: 'lac' },
  25: { abbrev: 'SF', name: '49ers', espn: 'sf' }, 26: { abbrev: 'SEA', name: 'Seahawks', espn: 'sea' },
  27: { abbrev: 'TB', name: 'Buccaneers', espn: 'tb' }, 28: { abbrev: 'WSH', name: 'Commanders', espn: 'wsh' },
  29: { abbrev: 'CAR', name: 'Panthers', espn: 'car' }, 30: { abbrev: 'JAX', name: 'Jaguars', espn: 'jax' },
  33: { abbrev: 'BAL', name: 'Ravens', espn: 'bal' }, 34: { abbrev: 'HOU', name: 'Texans', espn: 'hou' },
};
export const PRO_TEAM_ID_BY_ABBREV: Record<string, number> = Object.fromEntries(
  Object.entries(PRO_TEAMS).map(([id, t]) => [t.abbrev, Number(id)]),
);

export function proTeamLogo(proTeamId: number): string | null {
  const t = PRO_TEAMS[proTeamId];
  return t && t.espn ? `https://a.espncdn.com/i/teamlogos/nfl/500/${t.espn}.png` : null;
}
export function headshotUrl(playerId: number, position: Pos, proTeamId: number): string | null {
  if (position === 'D/ST' || playerId < 0) return proTeamLogo(proTeamId);
  return `https://a.espncdn.com/i/headshots/nfl/players/full/${playerId}.png`;
}

/** ESPN stat ids used by the play-attribution engine. */
export const STAT = {
  PASS_YDS: 3, PASS_TD: 4, PASS_INT: 20, PASS_2PT: 19,
  RUSH_YDS: 24, RUSH_TD: 25, RUSH_2PT: 26,
  REC: 53, REC_YDS: 42, REC_TD: 43, REC_2PT: 44,
  FUMBLE_LOST: 72, KR_TD: 101, PR_TD: 102, FUM_REC_TD: 63,
  FG_0_39: 80, FG_40_49: 77, FG_50_59: 198, FG_60: 201, FG_MISS: 85, PAT: 86,
  DST_SACK: 99, DST_INT: 95, DST_FUM_REC: 96, DST_BLOCK: 97, DST_SAFETY: 98,
  DST_INT_TD: 103, DST_FUM_TD: 104, DST_BLK_TD: 93,
} as const;
export const TOUCHDOWN_STATS = [4, 25, 43, 63, 93, 101, 102, 103, 104];
