import type { NflPlay, ScoringItem } from './types';
import { STAT } from './constants';
import { pointsFor, r2 } from './scoring';

/**
 * Attribute fantasy points from a single NFL play to the athletes involved, using
 * the league's real scoring items. This is an estimate used only to *label* official
 * stat changes; the official total always comes from ESPN stats. An event is marked
 * "verified play" only when this estimate matches the official change for that player.
 */
export function playFantasyPoints(play: NflPlay, items: ScoringItem[]): Map<string, { points: number; touchdown: boolean }> {
  const out = new Map<string, { points: number; touchdown: boolean }>();
  const add = (id: string | undefined, pts: number, td = false) => {
    if (!id) return;
    const cur = out.get(id) ?? { points: 0, touchdown: false };
    cur.points = r2(cur.points + pts);
    cur.touchdown = cur.touchdown || td;
    out.set(id, cur);
  };
  const p = (s: number) => pointsFor(items, s);
  const role = (t: string) => play.participants.find((x) => x.type === t)?.athleteId;
  const text = play.text.toUpperCase();
  const type = play.typeText.toLowerCase();
  if (type.includes('penalty') || /NO PLAY/.test(text) || /REVERSED/.test(text) && /NULLIFIED/.test(text)) return out;
  const yds = play.yards || 0;
  const td = play.scoringPlay && /TOUCHDOWN/.test(text);
  const passer = role('passer');
  const receiver = role('receiver');
  const rusher = role('rusher');

  if (type.includes('pass reception') || type.includes('passing touchdown')) {
    add(passer, yds * p(STAT.PASS_YDS) + (td ? p(STAT.PASS_TD) : 0), td);
    add(receiver, p(STAT.REC) + yds * p(STAT.REC_YDS) + (td ? p(STAT.REC_TD) : 0), td);
  } else if (type.includes('rush') && !type.includes('fumble')) {
    add(rusher, yds * p(STAT.RUSH_YDS) + (td ? p(STAT.RUSH_TD) : 0), td);
  } else if (type.includes('interception')) {
    add(passer, p(STAT.PASS_INT));
  } else if (type.includes('sack')) {
    // sacks do not count against passing yards in ESPN scoring
  } else if (type.includes('field goal good')) {
    const k = role('kicker');
    const s = yds >= 60 ? STAT.FG_60 : yds >= 50 ? STAT.FG_50_59 : yds >= 40 ? STAT.FG_40_49 : STAT.FG_0_39;
    add(k, p(s));
  } else if (type.includes('field goal missed')) {
    add(role('kicker'), p(STAT.FG_MISS));
  } else if ((type.includes('kickoff') || type.includes('punt')) && td) {
    add(role('returner'), p(type.includes('punt') ? STAT.PR_TD : STAT.KR_TD), true);
  }
  // Extra point / two-point conversion attached to a TD play
  if (play.scoringPlay) {
    if (/EXTRA POINT IS GOOD/.test(text)) add(role('patScorer') ?? role('kicker'), p(STAT.PAT));
    if (/TWO-POINT CONVERSION ATTEMPT/.test(text) && /(SUCCEEDS|IS COMPLETE|COMPLETE\.|ATTEMPT SUCCEEDS)/.test(text)) {
      const pp = role('patPasser');
      const ps = role('patScorer');
      if (pp && ps && pp !== ps) { add(pp, p(STAT.PASS_2PT)); add(ps, p(STAT.REC_2PT)); }
      else if (ps) add(ps, p(STAT.RUSH_2PT));
    }
  }
  return out;
}

/** Human short description e.g. "75-yd TD reception" built only from the play itself. */
export function describePlay(play: NflPlay, athleteId: string): string {
  const role = play.participants.find((x) => x.athleteId === athleteId)?.type ?? '';
  const td = play.scoringPlay && /TOUCHDOWN/i.test(play.text);
  const y = play.yards;
  const type = play.typeText.toLowerCase();
  if (type.includes('field goal good')) return `${y}-yd field goal`;
  if (type.includes('field goal missed')) return `Missed ${y}-yd FG`;
  if (type.includes('interception')) return 'Interception thrown';
  if (role === 'receiver') return `${y}-yd ${td ? 'TD reception' : 'reception'}`;
  if (role === 'passer') return `${y}-yd ${td ? 'TD pass' : 'completion'}`;
  if (role === 'rusher') return `${y}-yd ${td ? 'TD run' : 'rush'}`;
  if (role === 'returner' && td) return `${y}-yd return TD`;
  if (role === 'patScorer' || role === 'kicker') return 'Extra point';
  return play.typeText;
}
