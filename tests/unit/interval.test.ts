import { describe, it, expect } from 'vitest';
import { nextInterval } from '../../src/server/liveIngest';
import type { NflGame } from '../../src/core/types';

const now = new Date('2026-12-13T17:55:00Z');
const g = (state: NflGame['state'], kickoff: string): Record<string, NflGame> => ({ a: { id: 'a', week: 14, home: 'PHI', away: 'IND', homeScore: 0, awayScore: 0, state, detail: '', clock: '', quarter: 0, kickoff, progress: 0 } });

describe('poll cadence', () => {
  it('runs at live speed during games and from 10 minutes before kickoff', () => {
    expect(nextInterval(g('in', '2026-12-13T17:00:00Z'), 14, now, 20000)).toBe(20000);
    expect(nextInterval(g('pre', '2026-12-13T18:00:00Z'), 14, now, 20000)).toBe(20000);
  });
  it('slows down before, after and between games', () => {
    expect(nextInterval(g('pre', '2026-12-13T18:40:00Z'), 14, now, 20000)).toBe(60000);
    expect(nextInterval(g('post', '2026-12-13T14:00:00Z'), 14, now, 20000)).toBe(120000);
    expect(nextInterval(g('pre', '2026-12-14T18:00:00Z'), 14, now, 20000)).toBe(600000);
  });
});
