import type { ScoringItem } from './types';

/** Round to 2 decimals the way ESPN displays fantasy points. */
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Deterministic league scoring: sum(stat value * points), using a position-specific
 * override when present (ESPN keys overrides by slot id; 16 = D/ST).
 * Validated against all 128 rostered players for week 13 of the 2026 season.
 */
export function scoreStats(stats: Record<string, number> | undefined, items: ScoringItem[], positionSlotId: number): number {
  if (!stats) return 0;
  let total = 0;
  for (const it of items) {
    const v = stats[it.statId];
    if (v == null || v === 0) continue;
    const ov = it.pointsOverrides?.[String(positionSlotId)];
    total += v * (ov != null ? ov : it.points);
  }
  return r2(total);
}

/**
 * ESPN keys pointsOverrides by lineup slot id, not position id (e.g. TE premium is {"6": 1.5}).
 * Maps a player's defaultPositionId to that key: QB 1->0, RB 2->2, WR 3->4, TE 4->6, K 5->17, D/ST 16->16.
 */
const OVERRIDE_KEY_BY_POSITION: Record<number, number> = { 1: 0, 2: 2, 3: 4, 4: 6, 5: 17, 16: 16 };
export function positionSlotKey(defaultPositionId: number): number {
  return OVERRIDE_KEY_BY_POSITION[defaultPositionId] ?? defaultPositionId;
}

export function pointsFor(items: ScoringItem[], statId: number, positionSlotId = 0): number {
  const it = items.find((i) => i.statId === statId);
  if (!it) return 0;
  const ov = it.pointsOverrides?.[String(positionSlotId)];
  return ov != null ? ov : it.points;
}
