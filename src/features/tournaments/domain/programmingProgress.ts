import type { Programming, ScheduleMatch } from './mastersSchedule';

export function programmingProgress(matches: ScheduleMatch[], plan?: Programming) {
  const assigned = matches.filter(match => Boolean(plan?.assignments[match.id])).length;
  const playedWithoutTurn = matches.filter(match => match.score && !plan?.assignments[match.id]).length;
  const pending = matches.length - assigned - playedWithoutTurn;
  return { assigned, playedWithoutTurn, pending, total: matches.length, complete: matches.length > 0 && pending === 0 };
}
