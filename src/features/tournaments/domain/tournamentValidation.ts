import { registrationEnded } from './registrationDates';
import type { Draft } from '../types';
import { tournamentCategories } from './tournamentDraw';
import { validateTeamComposition } from './teamComposition';

export function configurationErrors(d: Draft, publishing = false, now = Date.now()): string[] {
  const errors: string[] = [];
  const r = d.registration;
  const date = (value?: string) => value ? Date.parse(value) : NaN;
  if (!d.title.trim() || d.title.trim().length > 160) errors.push('Ingresa un nombre de hasta 160 caracteres.');
  if (!tournamentCategories.some(c => c === d.category)) errors.push('Selecciona la categoría.');
  if (!Number.isSafeInteger(d.capacity) || (d.capacity ?? 0) < 2 || (d.capacity ?? 0) > 64) errors.push('Indica una capacidad entre 2 y 64.');
  if (!['rr', 'elimination'].includes(d.format) || !['PUBLIC', 'MEMBERS'].includes(d.visibility ?? '')) errors.push('Revisa el formato y tipo de campeonato.');
  const s = d.scoring;
  if (!s || ![4,6,9].includes(s.gamesPerSet) || ![1,3,5].includes(s.bestOf) || ![7,10].includes(s.tieBreakPoints) || !['FULL_SET','SUPER_TIEBREAK'].includes(s.decidingSet) || typeof s.noAd !== 'boolean') errors.push('Revisa las reglas de puntuación.');
  if (d.teamFormat || d.modality === 'TEAMS') {
    const t = d.teamFormat;
    if (!t || !d.teamComposition) errors.push('Completa la configuración de equipos.');
    else {
      try { validateTeamComposition(d.teamComposition, t.rosterSize); } catch (e) { errors.push(e instanceof Error ? e.message : 'Revisa la composición de equipos.'); }
      if (![t.singles,t.doubles].every(n => Number.isInteger(n) && n >= 0 && n <= 9) || t.singles + t.doubles === 0) errors.push('Revisa los partidos por serie.');
    }
  }
  if ((d.startsAt && !Number.isFinite(date(d.startsAt))) || (d.endsAt && !Number.isFinite(date(d.endsAt))) || date(d.startsAt) > date(d.endsAt)) errors.push('Revisa las fechas del campeonato.');
  if (publishing && (!d.startsAt || !d.endsAt)) errors.push('Define inicio y término del campeonato.');
  if (!r) { errors.push('Completa la configuración de inscripciones.'); return errors; }
  if (![r.memberFee,r.externalFee].every(n => Number.isSafeInteger(n) && n >= 0)) errors.push('Ingresa montos enteros no negativos.');
  if ((r.opensAt && !Number.isFinite(date(r.opensAt))) || (r.closesAt && !Number.isFinite(date(r.closesAt))) || date(r.opensAt) >= date(r.closesAt)) errors.push('El cierre debe ser posterior a la apertura.');
  if (r.enabled && (r.memberFee > 0 || d.visibility === 'PUBLIC' && r.externalFee > 0) && !r.paymentMethods.length) errors.push('Selecciona un medio de pago.');
  if (publishing) {
    if (!r.enabled) errors.push('Habilita las inscripciones en la configuración.');
    if (!r.opensAt || !r.closesAt) errors.push('Define apertura y cierre de inscripciones.');
    else if (registrationEnded(r.closesAt, now)) errors.push('El cierre de inscripciones debe estar en el futuro.');
    if (r.allowExternal !== (d.visibility === 'PUBLIC')) errors.push('Revisa el tipo de participación.');
  }
  return errors;
}
