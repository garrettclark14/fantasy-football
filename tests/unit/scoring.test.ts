import { describe, expect, it } from 'vitest';
import { fx, rules } from './helpers';
import { scoreStats, positionSlotKey } from '../../src/core/scoring';
import { playFantasyPoints } from '../../src/core/plays';
import { parseCorePlays } from '../../src/core/espn';

describe('league scoring engine', () => {
  it('reproduces ESPN appliedTotal for real week-13 stat lines (RB, TE, QB, D/ST)', () => {
    for (const p of fx.week13Verification.players) {
      expect(scoreStats(p.stats, rules.items, positionSlotKey(p.defaultPositionId)), p.name).toBeCloseTo(p.appliedTotal, 2);
    }
  });
  it('is PPR with 0.04 pass yd, 6pt pass TD, -2 INT, 6pt rush/rec TD', () => {
    expect(scoreStats({ 3: 300, 4: 2, 20: 1 }, rules.items, 1)).toBe(22); // this league awards 6 per passing TD
    expect(scoreStats({ 53: 7, 42: 75, 43: 1 }, rules.items, 3)).toBe(20.5);
    expect(scoreStats({ 24: 100, 25: 1, 72: 1 }, rules.items, 2)).toBe(14);
  });
  it('uses D/ST overrides (shutout = +5, 0-99 yds = +5, sack = 1)', () => {
    expect(scoreStats({ 89: 1, 128: 1, 99: 3 }, rules.items, 16)).toBe(13);
  });
  it('kicker distance buckets', () => {
    expect(scoreStats({ 80: 1, 77: 1, 198: 1, 86: 2, 85: 1 }, rules.items, 5)).toBe(13);
  });
});

describe('play attribution', () => {
  it('awards both QB and receiver on the same passing TD (real ESPN play shape)', () => {
    const [play] = parseCorePlays({ items: [{ ...fx.samplePlay, participants: fx.samplePlay.participants.map((p: { type: string; athleteId: string }) => ({ type: p.type, athlete: { $ref: `http://x/athletes/${p.athleteId}?lang=en` } })) }] }, '401873096');
    const pts = playFantasyPoints(play, rules.items);
    expect(pts.get('12483')?.points).toBeCloseTo(16 * 0.04 + 6, 2); // passer
    expect(pts.get('4833029')?.points).toBeCloseTo(1 + 1.6 + 6, 2); // receiver
    expect(pts.get('4833029')?.touchdown).toBe(true);
    expect(pts.get('16339')?.points).toBe(1); // PAT
  });
  it('ignores penalty plays', () => {
    const pts = playFantasyPoints({ id: 'x', gameId: 'g', text: 'K.Walker right guard for 9 yards. PENALTY on KC', typeId: '8', typeText: 'Penalty', yards: -10, scoringPlay: false, scoreValue: 0, quarter: 1, clock: '1:00', wallclock: null, participants: [{ type: 'rusher', athleteId: '1' }] }, rules.items);
    expect(pts.size).toBe(0);
  });
});
