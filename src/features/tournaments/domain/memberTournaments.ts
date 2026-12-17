import type { RegistrationConfig } from '../types';

export type PaymentMethod = 'MERCADO_PAGO' | 'BANK_TRANSFER';
export type VisibleTournament = {
  _id: string; title: string; category: string; modality: 'SINGLES' | 'DOUBLES' | 'TEAMS';
  visibility: 'PUBLIC' | 'MEMBERS'; format: 'rr' | 'elimination';
  startsAt?: string; endsAt?: string; description?: string; rules?: string; prizes?: string;
  capacity: number; occupied: number; confirmed: number; waiting: number; available: number;
  registrationAvailable: boolean; registrationClosedAt?: string; participantsFinalizedAt?: string;
  registration: RegistrationConfig; hasPoster: boolean;
  scoring?: { bestOf: number; gamesPerSet: number; tieBreakPoints: number; decidingSet: string; noAd?: boolean };
};
export type MemberProfile = { name: string; email: string; cellular: string; categories: string[]; canEnroll: boolean; enrollmentBlockReason?: string };
export type MemberEnrollment = {
  id: string; tournamentId: string; publicReference: string; status: 'ACTIVE' | 'WAITLISTED' | 'CANCELLED' | 'EXPIRED';
  expiresAt?: string; teamName?: string; participants: {name: string; category: string}[]; canReportTransfer: boolean;
  payment: { amount: number; currency: 'CLP'; method?: PaymentMethod; status: string; transferReported: boolean };
};
export const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);
export const validTournamentReference = (value: unknown): value is string => typeof value === 'string' && /^tournament-[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value);
export const activeEnrollment = (entry: MemberEnrollment) => entry.status === 'ACTIVE' || entry.status === 'WAITLISTED';
export function enrollmentFor(rows: MemberEnrollment[], id: string) {
  const matches = rows.filter(row => row.tournamentId === id);
  return matches.find(activeEnrollment) ?? matches[0];
}
export function registrationState(tournament: VisibleTournament, now = Date.now()) {
  const r = tournament.registration;
  const opens = Date.parse(r.opensAt ?? ''), closes = Date.parse(r.closesAt ?? '');
  if (tournament.registrationClosedAt || tournament.participantsFinalizedAt) return 'CLOSED';
  if (!r.enabled || !Number.isFinite(opens) || !Number.isFinite(closes) || opens >= closes) return 'CLOSED';
  if (now < opens) return 'UPCOMING';
  if (now >= closes || !tournament.registrationAvailable) return 'CLOSED';
  return tournament.available > 0 ? 'OPEN' : 'WAITLIST';
}
export const registrationLabel = (state: ReturnType<typeof registrationState>) =>
  ({ UPCOMING:'Próximas inscripciones', OPEN:'Inscripciones abiertas', WAITLIST:'Lista de espera', CLOSED:'Inscripciones cerradas' })[state];
export function dateLabel(value?: string, withTime = false) {
  if (!value) return 'Sin definir';
  if (!withTime) {
    const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    return parts ? `${parts[3]}/${parts[2]}/${parts[1]}` : 'Sin definir';
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('es-CL', {timeZone:'America/Santiago', dateStyle:'short', timeStyle:'short'}).format(date) : 'Sin definir';
}
export function todayInChile(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function highlightTournament(rows: VisibleTournament[], now = new Date()) {
  const current = rows.filter(row => row.endsAt && row.endsAt.slice(0,10) >= todayInChile(now));
  return current.find(row => registrationState(row,now.getTime()) === 'OPEN') ??
    current.find(row => registrationState(row,now.getTime()) === 'WAITLIST') ?? current[0];
}
export const currency = (amount: number) => new Intl.NumberFormat('es-CL', { style:'currency', currency:'CLP', maximumFractionDigits:0 }).format(amount);
export const modalityLabel = (modality: VisibleTournament['modality']) => ({ SINGLES:'Singles', DOUBLES:'Dobles', TEAMS:'Equipos' })[modality];
export function categoriesFor(t: VisibleTournament, profile: MemberProfile) {
  return profile.categories.filter(c => t.category === 'Todo competidor' ? c !== 'Dobles' : c === t.category);
}
export function singleEnrollmentIssue(t: VisibleTournament, profile: MemberProfile, category: string, method: PaymentMethod | '', accepted: boolean, now = Date.now()) {
  if (t.modality !== 'SINGLES') return 'La inscripción de parejas y equipos se gestionará con la administración del club.';
  if (!['OPEN','WAITLIST'].includes(registrationState(t,now))) return 'Las inscripciones no están abiertas.';
  if (!profile.canEnroll) return 'Tu cuenta no está habilitada para inscribirse.';
  if (!profile.name?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email) || !/^\+?[0-9][0-9 ()-]{6,24}$/.test(profile.cellular?.trim() ?? ''))
    return 'Actualiza tus datos de contacto en tu perfil.';
  if (!categoriesFor(t,profile).includes(category)) return 'No tienes una categoría habilitada para este campeonato.';
  if (!Number.isSafeInteger(t.registration.memberFee) || t.registration.memberFee < 0) return 'Importe no disponible.';
  if (t.registration.memberFee > 0 && (!method || !t.registration.paymentMethods.includes(method))) return 'Selecciona un medio de pago.';
  if (!accepted) return 'Debes aceptar el reglamento.';
  return '';
}
export function pendingCheckout(entry: MemberEnrollment, now = Date.now()) {
  return entry.status === 'ACTIVE' && entry.payment.status === 'PENDING' && entry.payment.amount > 0 &&
    entry.payment.method === 'MERCADO_PAGO' && Date.parse(entry.expiresAt ?? '') > now;
}
export function enrollmentLabel(entry: MemberEnrollment) {
  if (entry.status === 'WAITLISTED') return 'Lista de espera';
  if (entry.status === 'CANCELLED') return 'Inscripción cancelada';
  if (entry.status === 'EXPIRED') return 'Inscripción vencida';
  return entry.payment.status === 'CONFIRMED' ? 'Inscripción confirmada' : entry.payment.status === 'REVIEW_REQUIRED' ? 'Pago en revisión' : entry.payment.status === 'REVERSED' ? 'Pago revertido' : 'Inscripción pendiente de pago';
}
