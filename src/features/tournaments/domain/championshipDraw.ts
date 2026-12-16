import type { Draft } from '../types';
import { draw, drawDoubles, drawSingles, tournamentCategories, validateTeams } from './tournamentDraw';

export function validateDrawRequest(draft: Draft) {
  if (draft.drawn) throw Error('El campeonato ya está sorteado.');
  if (!draft.participantsFinalizedAt || !draft.slots.length) throw Error('Primero debes finalizar la nómina y guardar la configuración deportiva.');
  const occupied = draft.slots.filter(player => player.name.trim());
  if (occupied.some(player => !player.enrollmentId) || new Set(occupied.map(player => player.enrollmentId)).size !== occupied.length) throw Error('Las posiciones no corresponden a inscripciones definitivas.');
  if (draft.teamFormat) validateTeams(occupied, draft.teamFormat);
  else if (!tournamentCategories.some(category => category === draft.category)) throw Error('Selecciona la categoría del cuadro.');
}

export function hasFreePasses(draft: Draft) {
  return draft.format === 'elimination' && draft.slots.some(player => !player.name.trim());
}

export function drawChampionship(draft: Draft): Draft {
  validateDrawRequest(draft);
  const registered = draft.slots.map((player, registrationOrder) => ({ ...player, registrationOrder: player.registrationOrder ?? registrationOrder + 1 }));
  const slots = draft.teamFormat ? draw(draft.format, registered, draft.groups)
    : draft.doubles ? drawDoubles(draft.format, registered, draft.groups, draft.category ?? '')
      : drawSingles(draft.format, registered, draft.groups, draft.category ?? '');
  return { ...draft, slots, drawn: true };
}
