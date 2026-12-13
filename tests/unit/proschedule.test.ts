import { describe, it, expect } from 'vitest';
import { parseProSchedule } from '../../src/core/espn';

const kick = Date.parse('2026-12-13T18:00:00Z');
const resp = { settings: { proTeams: [
  { id: 11, proGamesByScoringPeriod: { '14': [{ id: 401873114, date: kick, homeProTeamId: 21, awayProTeamId: 11, statsOfficial: false }] } },
  { id: 21, proGamesByScoringPeriod: { '14': [{ id: 401873114, date: kick, homeProTeamId: 21, awayProTeamId: 11, statsOfficial: false }] } },
] } };
const ab = { 11: 'IND', 21: 'PHI' };

describe('fantasy pro-schedule fallback (NFL scoreboard unreachable)', () => {
  it('dedupes games and infers pre/in/post from kickoff, marked estimated with no fake score', () => {
    const pre = parseProSchedule(resp, 14, ab, new Date(kick - 60000));
    expect(pre).toHaveLength(1);
    expect(pre[0]).toMatchObject({ id: '401873114', home: 'PHI', away: 'IND', state: 'pre', estimated: true, homeScore: 0, awayScore: 0 });
    expect(parseProSchedule(resp, 14, ab, new Date(kick + 3600e3))[0].state).toBe('in');
    expect(parseProSchedule(resp, 14, ab, new Date(kick + 5 * 3600e3))[0].state).toBe('post');
    const off = structuredClone(resp); off.settings.proTeams[0].proGamesByScoringPeriod['14'][0].statsOfficial = true;
    expect(parseProSchedule(off, 14, ab, new Date(kick + 3600e3))[0].state).toBe('post');
  });
});
