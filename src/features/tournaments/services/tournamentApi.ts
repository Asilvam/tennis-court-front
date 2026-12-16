import axios from 'axios';
import { getTokenFromLocalStorage } from '../../../utils/tokenUtils';
import { extraPlaces } from '../domain/roundRobin';
import type { SportState } from './sportStateApi';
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
    registration: { ...draft.registration, allowExternal: draft.visibility === 'PUBLIC', externalFee: draft.visibility === 'PUBLIC' ? draft.registration.externalFee : 0 }, scoring: draft.scoring,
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

export async function listTournaments(signal?: AbortSignal): Promise<Draft[]> {
  const { data } = await axios.get<Array<Omit<Draft, 'id' | 'bestNext'> & { _id: string; bestNext: number; sportState?: SportState }>>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin`,
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` }, signal },
  );
  return data.flatMap(row => {
    const state = row.sportState;
    if (!state?.data) return [];
    const { _id, bestNext, ...config } = row;
    return [{ ...config, ...state.data, id: _id, bestNext: bestNext > 0, sportRevision: state.revision }];
  });
}

export async function deleteTournament(id: string): Promise<void> {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw Error('Identificador inválido.');
  const { data } = await axios.delete<{ deleted: boolean }>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin/${id}`,
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
  );
  if (data.deleted !== true) throw Error('No se confirmó la eliminación.');
}
