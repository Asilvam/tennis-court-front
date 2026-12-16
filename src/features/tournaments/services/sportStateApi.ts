import axios from 'axios';
import { getTokenFromLocalStorage } from '../../../utils/tokenUtils';
import { extraPlaces } from '../domain/roundRobin';
import type { Draft } from '../types';

const endpoint = `${import.meta.env.VITE_API_URL}/tournaments/admin`;
const auth = () => ({ Authorization: `Bearer ${getTokenFromLocalStorage()}` });

export type SportData = Pick<Draft, 'groups' | 'qualifiers' | 'bestNext' | 'slots' | 'drawn' | 'changes' | 'results' | 'teamFormat' |
  'doubles' | 'pairNamesInitialized' | 'teamSeedsInitialized' | 'tieOrder' | 'decisions' | 'series' | 'suspended'>;

export type SportState = {
  revision: number;
  schemaVersion: 1;
  data: SportData | null;
  updatedAt?: string;
  updatedBy?: string;
};

export function sportData(draft: Draft): SportData {
  const { slots, drawn, changes, results, teamFormat, doubles, pairNamesInitialized,
    teamSeedsInitialized, tieOrder, decisions, series, suspended } = draft;
  return { groups: draft.groups, qualifiers: draft.qualifiers ?? 0, bestNext: Boolean(draft.bestNext), slots, drawn, changes, results, teamFormat, doubles, pairNamesInitialized,
    teamSeedsInitialized, tieOrder, decisions, series, suspended };
}

function stateUrl(id: string) {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error('El campeonato todavía no tiene identificador del servidor.');
  return `${endpoint}/${id}/sport-state`;
}

export async function loadSportState(id: string, signal?: AbortSignal): Promise<SportState> {
  const { data } = await axios.get<SportState>(stateUrl(id), { headers: auth(), signal });
  return data;
}

export async function saveSportState(id: string, revision: number, draft: Draft): Promise<SportState> {
  const { data } = await axios.put<SportState>(stateUrl(id), { revision, data: sportData(draft), bestNextCount: draft.format === 'rr' && draft.bestNext ? extraPlaces(draft.groups, draft.qualifiers ?? 0) : 0 }, { headers: auth() });
  return data;
}
