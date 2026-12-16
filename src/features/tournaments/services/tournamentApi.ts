import axios from 'axios';
import { getTokenFromLocalStorage } from '../../../utils/tokenUtils';
import { extraPlaces } from '../domain/roundRobin';
import type { Draft } from '../types';

export function tournamentPayload(draft: Draft) {
  if (!draft.category || !draft.visibility || !draft.registration || !draft.scoring)
    throw Error('Completa la configuración del campeonato.');
  const qualifiers = draft.qualifiers ?? 0;
  return {
    title: draft.title, category: draft.category, format: draft.format,
    modality: draft.teamFormat ? 'TEAMS' : draft.doubles ? 'DOUBLES' : 'SINGLES',
    visibility: draft.visibility, capacity: draft.slots.length, groups: draft.groups,
    qualifiers, bestNext: draft.format === 'rr' && draft.bestNext ? extraPlaces(draft.groups, qualifiers) : 0,
    teamSize: draft.teamFormat?.rosterSize, teamComposition: draft.teamComposition,
    startsAt: draft.startsAt, endsAt: draft.endsAt,
    registration: draft.registration, scoring: draft.scoring,
  };
}

export async function createTournament(draft: Draft): Promise<Draft> {
  const { data } = await axios.post<{ _id: string }>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin`, tournamentPayload(draft),
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
  );
  if (!/^[a-f0-9]{24}$/i.test(data._id)) throw Error('El servidor no devolvió un identificador válido.');
  return { ...draft, id: data._id };
}
