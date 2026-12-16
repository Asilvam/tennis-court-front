import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import TournamentPlayerSelect, { type PlayerChoice } from './TournamentPlayerSelect';
import { memberCategories } from '../domain/teamComposition';
import type { Draft } from '../types';
import { createAdminEnrollment, eligibleTournamentMembers, type EligibleTournamentMember, type AdminEnrollment, type EnrollmentMember } from '../services/tournamentApi';
type Choice = PlayerChoice;
export function registrationAvailable(draft: Draft) {
  const r = draft.registration;
  return Boolean(draft.published && !draft.registrationClosedAt && !draft.participantsFinalizedAt && !draft.drawn && r?.enabled && r.opensAt && r.closesAt && Date.now() >= Date.parse(r.opensAt) && Date.now() < Date.parse(r.closesAt));
}
export default function AdminEnrollmentDialog({ draft, rows, close, saved }: { draft: Draft; rows: AdminEnrollment[]; close: () => void; saved: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const [eligible, setEligible] = useState<EligibleTournamentMember[]>([]);
  const [eligibleLoading, setEligibleLoading] = useState(true);
  const [eligibleError, setEligibleError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    if (!draft.id) { setEligibleLoading(false); return; }
    setEligibleLoading(true); setEligibleError(false);
    void eligibleTournamentMembers(draft.id, controller.signal).then(data => { if (!controller.signal.aborted) setEligible(data); }).catch(() => { if (!controller.signal.aborted) setEligibleError(true); }).finally(() => { if (!controller.signal.aborted) setEligibleLoading(false); });
    return () => controller.abort();
  }, [draft.id]);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [teamName, setTeamName] = useState('');
  const [captain, setCaptain] = useState('');
  const [method, setMethod] = useState<'BANK_TRANSFER' | 'MERCADO_PAGO' | ''>('');
  const [accepted, setAccepted] = useState(false);
  const team = Boolean(draft.teamFormat || draft.modality === 'TEAMS');
  const expected = team ? draft.teamFormat?.rosterSize ?? 0 : draft.doubles || draft.modality === 'DOUBLES' ? 2 : 1;
  const r = draft.registration;
  const occupied = rows.filter(row => row.status === 'ACTIVE' || row.status === 'WAITLISTED').flatMap(row => row.participants);
  const used = (m: EnrollmentMember) => occupied.some(p => p.memberId === m._id || p.email?.toLowerCase() === m.email.toLowerCase());
  const amount = (r?.memberFee ?? 0) * choices.length;
  const composition = draft.teamComposition;
  const categories = choices.map(c => c.category);
  const compositionOk = !team || !composition || (categories.every(c => composition.allowedCategories.includes(c)) && (composition.mode !== 'SINGLE' || new Set(categories).size === 1) && (composition.mode !== 'QUOTA' || (composition.quotas ?? []).every(q => categories.filter(c => c === q.category).length === q.count)));
  const valid = Boolean(draft.id && registrationAvailable(draft) && expected > 0 && choices.length === expected && choices.every(c => c.categories.includes(c.category) && !used(c.member) && /^\+?[0-9][0-9 ()-]{6,24}$/.test(c.member.cellular.trim()) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.member.email) && c.member.namePlayer.trim().length > 0) && compositionOk && (!team || teamName.trim() && choices.some(c => c.member.email === captain)) && Number.isSafeInteger(amount) && amount >= 0 && (amount === 0 || method && r?.paymentMethods.includes(method)) && accepted);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="ctq-name-dialog ctq-result ctq-enrollment-dialog" aria-label="Inscribir jugadores" onCancel={e => { e.preventDefault(); if (!busy.current) close(); }}>
    <header><h3>{team ? 'Inscribir equipo' : expected === 2 ? 'Inscribir pareja' : 'Inscribir jugador'}</h3></header>
    <form onSubmit={async e => { e.preventDefault(); if (!valid || !draft.id || busy.current) return; busy.current = true; setSaving(true); setError('');
      try { await createAdminEnrollment(draft.id, { participants: choices.map(c => ({ name: c.member.namePlayer.trim(), email: c.member.email.trim().toLowerCase(), cellular: c.member.cellular.trim(), category: c.category })), rulesAccepted: true, ...(amount && method ? { paymentMethod: method } : {}), ...(team ? { teamName: teamName.trim(), captainEmail: captain } : {}) }); saved(); }
      catch (e) { setError(axios.isAxiosError(e) ? String(e.response?.data?.message ?? 'Inscripción no confirmada. Actualiza el listado antes de reintentar.') : 'Inscripción no confirmada.'); }
      finally { busy.current = false; setSaving(false); }
    }}>
      <div className="ctq-enrollment-summary"><strong>{draft.title}</strong><small>{team ? "Equipos" : expected === 2 ? "Dobles" : "Individual"} · {draft.category} · {choices.length} de {expected} participantes</small></div>
      <fieldset disabled={saving}>
        {Array.from({ length: Math.min(expected, choices.length + 1) }, (_, index) => <div key={index} className="ctq-player-slot">
          <TournamentPlayerSelect members={eligible} loading={eligibleLoading} error={eligibleError} label={expected === 1 ? 'Jugador' : 'Jugador ' + (index + 1)} value={choices[index]} disabled={saving} allowed={team ? composition?.allowedCategories ?? [...memberCategories] : draft.category ? [draft.category] : []} excluded={[...occupied.map(p => p.email?.toLowerCase()).filter(Boolean), ...choices.filter((_, i) => i !== index).map(c => c.member.email.toLowerCase())]} onChange={choice => { setChoices(old => { const next = [...old]; next[index] = choice; return next; }); setAccepted(false); setError(''); }} />
          {choices[index]?.categories.length > 1 && <label>Categoría<select className="ctq-visible-select" value={choices[index].category} onChange={e => setChoices(old => old.map((c,i) => i === index ? { ...c, category: e.target.value } : c))}>{choices[index].categories.map(cat => <option key={cat}>{cat}</option>)}</select></label>}
        </div>)}
        {team && <><label>Nombre del equipo<input maxLength={160} value={teamName} onChange={e => setTeamName(e.target.value)} /></label><label>Capitán<select className="ctq-visible-select" value={captain} onChange={e => setCaptain(e.target.value)}><option value="">Seleccionar</option>{choices.map(c => <option key={c.member.email} value={c.member.email}>{c.member.namePlayer}</option>)}</select></label></>}
        {amount > 0 && <div className="ctq-payment-options" role="group" aria-label="Medio de pago"><strong>Medio de pago</strong>{r?.paymentMethods.map(m => <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}><span>{m === "BANK_TRANSFER" ? "Transferencia bancaria" : "Mercado Pago"}</span><span aria-hidden="true">{method === m ? "●" : "○"}</span></button>)}</div>}
        <div className="ctq-enrollment-summary"><small>Valor de inscripción</small><strong className="ctq-enrollment-amount">{new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'}).format(amount)}</strong></div>
        {amount > 0 && <p>La inscripción quedará pendiente de pago.</p>}
        {rows.filter(row => row.status === 'ACTIVE').length >= (draft.capacity ?? 0) && <p>Sin cupos: ingreso a lista de espera.</p>}
        {!compositionOk && <p role="alert">La composición del equipo no cumple las categorías requeridas.</p>}
        <label className="ctq-enrollment-accept"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} /> Confirmo que los participantes aceptaron el reglamento.</label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={saving} onClick={close}>Cancelar</button><button className="ap-primary" disabled={!valid || saving}>{saving ? 'Inscribiendo…' : 'Inscribir'}</button></footer>
    </form>
  </dialog>;
}
