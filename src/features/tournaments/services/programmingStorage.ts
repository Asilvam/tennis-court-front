import { removeDrawFromProgramming, savedPlans, synchronizeProgrammingDates, type Programming, type ScheduleDraw } from '../domain/mastersSchedule';

const storageKey = 'ctq-programming-v1';

export function savePrograms(plans: Programming[]) {
  localStorage.setItem(storageKey, JSON.stringify({ plans: savedPlans(plans), selected: '' }));
}

export function deleteDrawSchedule(draws: ScheduleDraw[], drawId: string) {
  const state = restorePrograms(draws, true);
  if (state.plans.some(plan => plan.drawIds.includes(drawId))) {
    localStorage.setItem(storageKey, JSON.stringify(removeDrawFromProgramming(state, drawId)));
  }
}

export function restorePrograms(draws: ScheduleDraw[], strict = false): { plans: Programming[]; selected: string } {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return { plans: savedPlans(JSON.parse(saved).plans).map(plan => draws.length ? synchronizeProgrammingDates(plan, draws) : plan), selected: '' };
    const legacy = localStorage.getItem('ctq-masters-schedule-v1');
    if (legacy) {
      const previous: Pick<Programming, 'assignments' | 'from' | 'to' | 'courts' | 'rest'> = JSON.parse(legacy);
      const drawIds = draws.filter(draw => draw.matches.some(match => previous.assignments[match.id])).map(draw => draw.id);
      const plan = { ...previous, id: 'legacy-masters', name: 'Masters', drawIds };
      return { plans: [synchronizeProgrammingDates(plan, draws)], selected: plan.id };
    }
  } catch {
    if (strict) throw Error('No se pudo leer la programación. No se eliminó el campeonato.');
  }
  return { plans: [], selected: '' };
}


export function savedTurns(id: string) {
  try {
    const { plans } = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    return plans?.find((plan: { drawIds: string[] }) => plan.drawIds.includes(id))?.assignments ?? {};
  } catch { return {}; }
}

