import axios from 'axios';
import { getTokenFromLocalStorage } from '../../../utils/tokenUtils';
import { extraPlaces } from '../domain/roundRobin';
import { type SportState } from './sportStateApi';
import type { Draft } from '../types';

export function tournamentPayload(draft: Draft) {
  if (!draft.category || !draft.visibility || !draft.registration || !draft.scoring)
    throw Error('Completa la configuración del campeonato.');
  const qualifiers = draft.qualifiers ?? 0;
  return {
    title: draft.title, category: draft.category, format: draft.format,
    modality: draft.teamFormat ? 'TEAMS' : draft.doubles ? 'DOUBLES' : 'SINGLES',
    visibility: draft.visibility, capacity: draft.capacity, groups: draft.groups,
    qualifiers, bestNext: draft.format === 'rr' && draft.bestNext ? extraPlaces(draft.groups, qualifiers) : 0,
    teamFormat: draft.teamFormat, teamSize: draft.teamFormat?.rosterSize, teamComposition: draft.teamComposition,
    startsAt: draft.startsAt, endsAt: draft.endsAt,
    registration: { ...draft.registration, allowExternal: draft.visibility === 'PUBLIC', externalFee: draft.visibility === 'PUBLIC' ? draft.registration.externalFee : 0 }, scoring: draft.scoring,
  };
}

export async function createTournament(draft: Draft): Promise<Draft> {
  const { data } = await axios.post<{ _id: string; sportState: SportState }>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin`, tournamentPayload(draft),
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
  );
  if (!/^[a-f0-9]{24}$/i.test(data._id)) throw Error('El servidor no devolvió un identificador válido.');
  if (!data.sportState?.data || data.sportState.revision !== 1 || data.sportState.schemaVersion !== 1)
    throw Error('No se confirmó el estado deportivo inicial. Recarga el listado antes de volver a crear.');
  return { ...draft, ...data.sportState.data, id: data._id, modality: tournamentPayload(draft).modality as Draft['modality'], published: false, sportRevision: data.sportState.revision };
}

export async function listTournaments(signal?: AbortSignal): Promise<Draft[]> {
  const { data } = await axios.get<Array<Omit<Draft, 'id' | 'bestNext'> & { _id: string; bestNext: number; sportState?: SportState }>>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin`,
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` }, signal },
  );
  return data.flatMap(row => {
    const state = row.sportState;
    if (!state?.data) throw Error('Existe un campeonato sin estado deportivo inicial. Se requiere revisión del servidor.');
    const { _id, bestNext, sportState: _sportState, ...config } = row;
    return [{ ...config, ...state.data, id: _id, doubles: config.modality === 'DOUBLES', bestNext: state.data.bestNext ?? bestNext > 0, sportRevision: state.revision }];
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

export async function renameTournament(id: string, title: string): Promise<string> {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw Error('Identificador inválido.');
  const { data } = await axios.patch<{ title: string }>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/title`, { title },
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
  );
  if (typeof data.title !== 'string' || !data.title.trim()) throw Error('No se confirmó el nombre. Consulta el servidor antes de reintentar.');
  return data.title;
}

export async function updateTournamentDates(id: string, dates: { startsAt: string; endsAt: string; expectedStart: string; expectedEnd: string }) {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw Error('Identificador inválido.');
  try {
    const { data } = await axios.patch<{ startsAt: string; endsAt: string }>(
      `${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/dates`, dates,
      { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
    );
    if (data.startsAt !== dates.startsAt || data.endsAt !== dates.endsAt)
      throw Error('No se confirmaron las fechas. Recarga el campeonato antes de reintentar.');
    return data;
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
    if (typeof message === 'string') throw Error(message);
    throw error instanceof Error ? error : Error('No se pudieron modificar las fechas oficiales.');
  }
}

export async function changeTournamentCategory(id: string, category: string): Promise<string> {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw Error('Identificador inválido.');
  const { data } = await axios.patch<{ category: string }>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/category`, { category },
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
  );
  if (data.category !== category) throw Error('No se confirmó la categoría.');
  return data.category;
}

export async function closeRegistration(id: string) {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw Error('Identificador inválido.');
  const { data } = await axios.post<{ closedAt: string; confirmed: number; pending: number; waiting: number; available: number }>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/registration/close`, {},
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
  );
  if (!data.closedAt || !Number.isFinite(Date.parse(data.closedAt)) || ![data.confirmed, data.pending, data.waiting, data.available].every(value => Number.isSafeInteger(value) && value >= 0))
    throw Error('Resumen de cierre inválido.');
  return data;
}

export async function finalizeParticipants(id: string) {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw Error('Identificador inválido.');
  const { data } = await axios.post<{ finalizedAt: string; confirmed: number }>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/registration/finalize`, {},
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
  );
  if (!data.finalizedAt || !Number.isFinite(Date.parse(data.finalizedAt)) || !Number.isSafeInteger(data.confirmed) || data.confirmed < 2)
    throw Error('Cierre definitivo inválido.');
  return data;
}

export type FinalizedEntry = { enrollmentId: string; teamName?: string; participants: { name: string; category: string }[] };

export async function loadFinalizedRoster(id: string, signal?: AbortSignal): Promise<FinalizedEntry[]> {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw Error('Identificador inválido.');
  const { data } = await axios.get<{ finalizedAt: string; roster: FinalizedEntry[] }>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/registration/finalized-roster`,
    { signal, headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
  );
  if (!Array.isArray(data.roster) || data.roster.length < 2 || !data.roster.every(entry =>
    /^[a-f0-9]{24}$/i.test(entry.enrollmentId) && Array.isArray(entry.participants) && entry.participants.length > 0 &&
    entry.participants.every(player => typeof player.name === 'string' && !!player.name.trim() && typeof player.category === 'string')
  ) || new Set(data.roster.map(entry => entry.enrollmentId)).size !== data.roster.length) throw Error('Nómina definitiva inválida.');
  return data.roster;
}

export async function updateTournament(draft: Draft): Promise<Draft> {
  if (!draft.id || !/^[a-f0-9]{24}$/i.test(draft.id)) throw Error('Identificador inválido.');
  const { data } = await axios.put<{ _id: string; sportState: SportState }>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin/${draft.id}`, tournamentPayload(draft),
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
  );
  if (data._id !== draft.id || !data.sportState?.data) throw Error('Configuración no confirmada.');
  return { ...draft, ...data.sportState.data, modality: tournamentPayload(draft).modality as Draft['modality'], sportRevision: data.sportState.revision };
}

export async function publishTournament(draft: Draft): Promise<Draft> {
  if (!draft.id) throw Error('Identificador inválido.');
  const { data } = await axios.post<{ _id: string; published: boolean }>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin/${draft.id}/publish`, {},
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
  );
  if (data._id !== draft.id || data.published !== true) throw Error('Publicación no confirmada.');
  return { ...draft, published: true };
}

export async function validateTournamentDeletion(id: string): Promise<void> {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw Error('Identificador inválido.');
  type Payment = { amount: number; status: string; method?: string; issues?: unknown[] } & Partial<Record<'preferenceId' | 'checkoutUrl' | 'checkoutStartedAt' | 'collectorId' | 'paymentId' | 'bankReference' | 'confirmedAt' | 'confirmedBy', unknown>>;
  const { data } = await axios.get<{ status: string; payment: Payment }[]>(
    `${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/enrollments`,
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` } },
  );
  if (!Array.isArray(data) || data.some(entry => {
    const p = entry.payment;
    return entry.status !== 'CANCELLED' || !p ||
      !(p.amount === 0 && p.status === 'CONFIRMED' || p.amount > 0 && p.status === 'PENDING' && p.method === 'BANK_TRANSFER') ||
      Boolean(p.issues?.length) ||
      ['preferenceId','checkoutUrl','checkoutStartedAt','collectorId','paymentId','bankReference','confirmedAt','confirmedBy'].some(key => key in p);
  })) throw Error('Existen inscripciones no canceladas o con historial financiero.');
}

export type AdminEnrollment = {
  _id: string; status: 'ACTIVE' | 'WAITLISTED' | 'CANCELLED' | 'EXPIRED';
  participants: { name: string; email: string; memberId?: string; category?: string }[]; teamName?: string;
  payment: { amount: number; status: string; method?: string; bankReference?: string; paymentId?: string; preferenceId?: string };
};

export async function listAdminEnrollments(id: string, signal?: AbortSignal): Promise<AdminEnrollment[]> {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw Error('Identificador inválido.');
  const { data } = await axios.get<AdminEnrollment[]>(`${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/enrollments`,
    { headers: { Authorization: `Bearer ${getTokenFromLocalStorage()}` }, signal });
  if (!Array.isArray(data)) throw Error('Listado de inscripciones inválido.');
  return data;
}

export type EnrollmentMember = { _id: string; namePlayer: string; email: string; cellular: string; statePlayer: boolean };
export type EnrollmentParticipant = { name: string; email: string; cellular: string; category: string };
const enrollmentHeaders = () => ({ Authorization: `Bearer ${getTokenFromLocalStorage()}` });
export async function searchEnrollmentMembers(search: string, signal: AbortSignal) {
  const { data } = await axios.get<{ items: EnrollmentMember[] }>(`${import.meta.env.VITE_API_URL}/admin-directory/members`, { params: { search, page: 1, pageSize: 25 }, headers: enrollmentHeaders(), signal });
  return data.items.filter(member => member.statePlayer);
}
export async function enrollmentCategories(email: string, signal: AbortSignal) {
  const { data } = await axios.get<{ player: { active: boolean }; categories: { category: string; isActive: boolean }[] }>(`${import.meta.env.VITE_API_URL}/player-category-points/${encodeURIComponent(email)}/editor`, { headers: enrollmentHeaders(), signal });
  return data.player.active ? data.categories.filter(row => row.isActive).map(row => row.category) : [];
}
export async function createAdminEnrollment(id: string, payload: { participants: EnrollmentParticipant[]; rulesAccepted: true; paymentMethod?: 'BANK_TRANSFER' | 'MERCADO_PAGO'; teamName?: string; captainEmail?: string }) {
  const { data } = await axios.post<{ id: string; status: string }>(`${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/enrollments`, payload, { headers: enrollmentHeaders() });
  if (!data.id || !['ACTIVE','WAITLISTED'].includes(data.status)) throw Error('Inscripción no confirmada. Actualiza el listado antes de reintentar.');
}

export type EligibleTournamentMember = EnrollmentMember & { categories: string[] };
export async function eligibleTournamentMembers(id: string, signal: AbortSignal) {
  const { data } = await axios.get<EligibleTournamentMember[]>(`${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/eligible-members`, { headers: enrollmentHeaders(), signal });
  return data;
}

export type EditablePayment = { status: 'PENDING' | 'CONFIRMED'; method: 'BANK_TRANSFER' | 'MERCADO_PAGO' };
export async function editEnrollmentPayment(id: string, enrollmentId: string, payment: EditablePayment) {
  if (![id, enrollmentId].every(value => /^[a-f0-9]{24}$/i.test(value))) throw Error('Identificador inválido.');
  const { data } = await axios.patch<EditablePayment>(`${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/enrollments/${enrollmentId}/payment`, payment, { headers: enrollmentHeaders() });
  if (data.status !== payment.status || data.method !== payment.method) throw Error('Cambio no confirmado.');
}

export async function cancelAdminEnrollment(id: string, enrollmentId: string) {
  if (![id, enrollmentId].every(value => /^[a-f0-9]{24}$/i.test(value))) throw Error('Identificador inválido.');
  const { data } = await axios.post<{ status: string; reopened?: boolean }>(`${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/enrollments/${enrollmentId}/cancel`, { reason: 'Cancelación administrativa' }, { headers: enrollmentHeaders() });
  if (data.status !== 'CANCELLED') throw Error('Cancelación no confirmada.');
  return data;
}

export type ClubRanking = Record<string, { id: string; rank: number; puntos: number }[]>;
export async function loadClubRanking(signal: AbortSignal): Promise<ClubRanking> {
  const { data } = await axios.get<ClubRanking>(`${import.meta.env.VITE_API_URL}/match-ranking/ranking`, { signal });
  return data;
}
export function findClubRanking(ranking: ClubRanking | null, player: AdminEnrollment['participants'][number]) {
  return ranking?.[player.category ?? '']?.find(row => row.id.toLowerCase() === player.email.toLowerCase());
}

export async function uploadTournamentPoster(id:string,file:File) {
  if (!/^[a-f0-9]{24}$/i.test(id) || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size<=0 || file.size>5*1024*1024) throw Error('Afiche inválido.');
  const form=new FormData();
  form.append('file',file);
  try {
    const {data}=await axios.post<{hasPoster:boolean}>(`${import.meta.env.VITE_API_URL}/tournaments/admin/${id}/poster`,form,{headers:enrollmentHeaders(),timeout:45000});
    if(data.hasPoster!==true) throw Error('No se confirmó la carga del afiche.');
  } catch(e) {
    const message=axios.isAxiosError(e)?e.response?.data?.message:undefined;
    throw Error(typeof message==='string'?message:'No se confirmó la carga. Recarga el campeonato antes de reintentar.');
  }
}
