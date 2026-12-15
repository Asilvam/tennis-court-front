import { programmingProgress } from './programmingProgress';
import type { Draft } from '../types';
import { championshipFinish } from './roundRobin';
import { scheduleMatches } from './tournamentSchedule';
import type { Programming } from './mastersSchedule';

export type TournamentStatus = 'Borrador' | 'Inscripciones' | 'Sorteado' | 'Programado' | 'En curso' | 'Finalizado';

export function tournamentStatus(draft: Draft, plans: Programming[]): TournamentStatus {
  if (championshipFinish(draft)) return 'Finalizado';
  if (!draft.drawn) return draft.slots.some(slot => slot.roster ? slot.roster.some(player => player.name.trim()) : slot.name.trim()) ? 'Inscripciones' : 'Borrador';
  if (Object.keys(draft.results ?? {}).length || Object.keys(draft.suspended ?? {}).length || scheduleMatches(draft).some(match => match.score)) return 'En curso';
  const plan = plans.find(item => item.drawIds.includes(draft.id ?? 'local') && item.confirmed);
  const matches = scheduleMatches(draft);
  return plan && programmingProgress(matches, plan).complete ? 'Programado' : 'Sorteado';
}
