import axios from 'axios';
import { safeMembershipCheckoutUrl } from '../../../utils/memberPayments';
import { validId, validTournamentReference, type VisibleTournament, type MemberProfile, type MemberEnrollment, type PaymentMethod } from '../domain/memberTournaments';

const api = () => `${import.meta.env.VITE_API_URL}/tournaments`;
const memberOptions = (token: string, signal?: AbortSignal) => ({ headers: { Authorization: `Bearer ${token}` }, signal, timeout: 20000 });
const validCounts = (t: VisibleTournament) => [t.capacity,t.occupied,t.confirmed,t.available,t.waiting].every(n => Number.isSafeInteger(n) && n >= 0);
function checkedTournament(t: VisibleTournament) {
  if (!t || !validId(t._id) || !t.registration || !validCounts(t) || typeof t.registrationAvailable !== 'boolean') throw Error('No se pudo verificar el estado del campeonato.');
  return t;
}
export async function publicTournaments(signal?: AbortSignal) {
  const {data} = await axios.get<VisibleTournament[]>(api(), {signal,timeout:15000});
  if (!Array.isArray(data)) throw Error('Catálogo inválido.');
  return data.map(checkedTournament);
}
export async function publicTournament(id: string, signal?: AbortSignal) {
  if (!validId(id)) throw Error('Identificador de campeonato inválido.');
  const {data} = await axios.get<VisibleTournament>(`${api()}/${id}`, {signal,timeout:15000});
  return checkedTournament(data);
}
export const posterUrl = (id: string) => `${api()}/${id}/poster`;
export async function memberProfile(token: string, signal?: AbortSignal) {
  const {data} = await axios.get<MemberProfile>(`${api()}/members/profile`, memberOptions(token,signal));
  if (!data || !Array.isArray(data.categories) || typeof data.canEnroll !== 'boolean') throw Error('Perfil no disponible.');
  return data;
}
export async function myTournamentEnrollments(token: string, signal?: AbortSignal) {
  const {data} = await axios.get<MemberEnrollment[]>(`${api()}/members/enrollments/me`, memberOptions(token,signal));
  if (!Array.isArray(data) || data.some(row => !validId(row.id) || !validId(row.tournamentId) || !validTournamentReference(row.publicReference) || !row.payment || !Array.isArray(row.participants))) throw Error('No se pudo verificar tu inscripción.');
  return data;
}
export async function enrollSingle(token: string, id: string, profile: MemberProfile, category: string, method: PaymentMethod | '') {
  if (!validId(id)) throw Error('Identificador inválido.');
  const {data} = await axios.post<{id:string;publicReference:string;status:string}>(`${api()}/members/${id}/enrollments`, {
    participants:[{name:profile.name.trim(),email:profile.email.trim().toLowerCase(),cellular:profile.cellular.trim(),category}],rulesAccepted:true,
    ...(method ? {paymentMethod:method} : {}),
  }, memberOptions(token));
  if (!validId(data?.id) || !validTournamentReference(data?.publicReference) || !['ACTIVE','WAITLISTED'].includes(data?.status)) throw Error('No se confirmó la inscripción. Consulta tu estado antes de reintentar.');
}
async function paymentAction<T>(token: string, entry: MemberEnrollment, action: string, extra = {}) {
  if (!validId(entry.tournamentId) || !validTournamentReference(entry.publicReference)) throw Error('Inscripción inválida.');
  const {data} = await axios.post<T>(`${api()}/members/${entry.tournamentId}/enrollments/${action}`,{publicReference:entry.publicReference,...extra},memberOptions(token));
  return data;
}
export async function startTournamentCheckout(token:string,entry:MemberEnrollment) {
  const {initPoint} = await paymentAction<{initPoint:string}>(token,entry,'checkout');
  const url = safeMembershipCheckoutUrl(initPoint);
  if (!url) throw Error('Mercado Pago devolvió una dirección no válida.');
  return url;
}
export const reconcileTournamentPayment = (token:string,entry:MemberEnrollment) => paymentAction(token,entry,'reconcile');
export const reportTournamentTransfer = (token:string,entry:MemberEnrollment,reference:string) => paymentAction(token,entry,'report-transfer',{reference});
export function tournamentError(error:unknown, fallback:string) {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return message.join(' ');
  }
  return error instanceof Error && !axios.isAxiosError(error) ? error.message : fallback;
}
