import { programmingProgress } from './programmingProgress';
import type { Draft } from '../types';
import { championshipFinish } from './roundRobin';
import { scheduleMatches } from './tournamentSchedule';
import type { Programming } from './mastersSchedule';

export type TournamentStatus = 'Borrador' | 'Publicado' | 'Inscripciones' | 'Inscripciones pendientes' | 'Inscripciones cerradas' | 'Nómina definitiva' | 'Listo para sortear' | 'Sorteado' | 'Programado' | 'En curso' | 'Finalizado';

export function tournamentStatus(draft: Draft, plans: Programming[]): TournamentStatus {
  if (!draft.drawn) {
    if (draft.participantsFinalizedAt) return draft.slots.length ? 'Listo para sortear' : 'Nómina definitiva';
    if (draft.registrationClosedAt) return 'Inscripciones cerradas';
    if (!draft.published) return 'Borrador';
    if (!draft.registration?.enabled) return 'Publicado';
    const now = Date.now();
    if (draft.registration.closesAt && Date.parse(draft.registration.closesAt) <= now) return 'Inscripciones cerradas';
    if (draft.registration.opensAt && Date.parse(draft.registration.opensAt) > now) return 'Inscripciones pendientes';
    return 'Inscripciones';
  }
  if (championshipFinish(draft)) return 'Finalizado';
  const matches = scheduleMatches(draft);
  if (Object.keys(draft.results ?? {}).length || Object.keys(draft.suspended ?? {}).length || matches.some(match => match.score)) return 'En curso';
  const plan = plans.find(item => item.drawIds.includes(draft.id ?? 'local') && item.confirmed);
  return plan && programmingProgress(matches, plan).complete ? 'Programado' : 'Sorteado';
}
