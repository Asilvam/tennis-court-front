import type { Draft } from '../types';
import { draw, drawDoubles, drawSingles, tournamentCategories, validateTeams } from './tournamentDraw';

export function validateDrawRequest(draft: Draft) {
  if (draft.drawn) throw Error('El campeonato ya está sorteado.');
  if (draft.teamFormat) validateTeams(draft.slots, draft.teamFormat);
  else if (!tournamentCategories.some(category => category === draft.category)) throw Error('Selecciona la categoría del cuadro.');
}

export function hasFreePasses(draft: Draft) {
  return draft.format === 'elimination' && draft.slots.some(player => !player.name.trim());
}

export function drawChampionship(draft: Draft): Draft {
  validateDrawRequest(draft);
  const registered = draft.slots.map((player, registrationOrder) => ({ ...player, registrationOrder }));
  const slots = draft.teamFormat ? draw(draft.format, registered, draft.groups)
    : draft.doubles ? drawDoubles(draft.format, registered, draft.groups, draft.category ?? '')
      : drawSingles(draft.format, registered, draft.groups, draft.category ?? '');
  return { ...draft, slots, drawn: true };
}
