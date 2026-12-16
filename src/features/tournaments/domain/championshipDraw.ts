import { configureSport } from './sportConfiguration';
import type { Draft } from '../types';
import { draw, drawDoubles, drawSingles, tournamentCategories, validateTeams } from './tournamentDraw';

export function validateDrawRequest(draft: Draft) {
  if (draft.drawn) throw Error('El campeonato ya está sorteado.');
  if (!draft.participantsFinalizedAt || !draft.slots.length) throw Error('Primero debes finalizar la nómina y guardar la configuración deportiva.');
  const occupied = draft.slots.filter(player => player.name.trim());
  if (occupied.some(player => !player.enrollmentId) || new Set(occupied.map(player => player.enrollmentId)).size !== occupied.length) throw Error('Las posiciones no corresponden a inscripciones definitivas.');
  const config = configureSport(draft.format, occupied.length, draft.groups, draft.qualifiers ?? 0, Boolean(draft.bestNext));
  if (config.size !== draft.slots.length) throw Error('El tamaño del cuadro no corresponde a la nómina definitiva.');
  if (draft.teamFormat) validateTeams(occupied, draft.teamFormat);
  else if (!tournamentCategories.some(category => category === draft.category)) throw Error('Selecciona la categoría del cuadro.');
}

export function hasFreePasses(draft: Draft) {
  return draft.format === 'elimination' && draft.slots.some(player => !player.name.trim());
}

export function drawChampionship(draft: Draft, random = Math.random): Draft {
  validateDrawRequest(draft);
  const registered = draft.slots.map((player, registrationOrder) => ({ ...player, registrationOrder: player.registrationOrder ?? registrationOrder + 1 }));
  const slots = draft.teamFormat ? draw(draft.format, registered, draft.groups, random)
    : draft.doubles ? drawDoubles(draft.format, registered, draft.groups, draft.category ?? '', random)
      : drawSingles(draft.format, registered, draft.groups, draft.category ?? '', random);
  const expected = new Set(registered.filter(player => player.name.trim()).map(player => player.enrollmentId));
  const actual = slots.filter(player => player.name.trim());
  if (actual.length !== expected.size || actual.some(player => !expected.delete(player.enrollmentId)))
    throw Error('El sorteo no conserva la nómina definitiva.');
  if (draft.format === 'elimination' && slots.some((player, index) => index % 2 === 0 && !player.name.trim() && !slots[index + 1].name.trim()))
    throw Error('El sorteo contiene un partido sin participantes.');
  if (draft.format === 'rr') {
    const groupSize = slots.length / draft.groups;
    for (let group = 0; group < draft.groups; group++) {
      const members = slots.slice(group * groupSize, (group + 1) * groupSize);
      if (members.length !== groupSize || members.some(player => !player.name.trim()))
        throw Error('El sorteo contiene un grupo incompleto.');
    }
  }
  return { ...draft, slots, drawn: true };
}
