import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import type { Draft } from '../types';
import { createAdminEnrollment, enrollmentCategories, searchEnrollmentMembers, type AdminEnrollment, type EnrollmentMember } from '../services/tournamentApi';
type Choice = { member: EnrollmentMember; categories: string[]; category: string };
export function registrationAvailable(draft: Draft) {
  const r = draft.registration;
  return Boolean(draft.published && !draft.registrationClosedAt && !draft.participantsFinalizedAt && !draft.drawn && r?.enabled && r.opensAt && r.closesAt && Date.now() >= Date.parse(r.opensAt) && Date.now() < Date.parse(r.closesAt));
}
export default function AdminEnrollmentDialog({ draft, rows, close, saved }: { draft: Draft; rows: AdminEnrollment[]; close: () => void; saved: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const lookup = useRef<AbortController | null>(null);
  const [query, setQuery] = useState('');
  const [members, setMembers] = useState<EnrollmentMember[]>([]);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [loading, setLoading] = useState(false);
  const [selecting, setSelecting] = useState(false);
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
  useEffect(() => { ref.current?.showModal(); return () => lookup.current?.abort(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    setMembers([]); setLoading(false);
    if (query.trim().length < 2) return;
    setLoading(true);
    const timer = window.setTimeout(() => { void searchEnrollmentMembers(query.trim(), controller.signal).then(data => { if (!controller.signal.aborted) setMembers(data); }).catch(() => { if (!controller.signal.aborted) setError('No se pudieron consultar los socios.'); }).finally(() => { if (!controller.signal.aborted) setLoading(false); }); }, 300);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query]);
  const add = async (member: EnrollmentMember) => {
    if (selecting || choices.length >= expected || used(member) || choices.some(c => c.member.email === member.email)) return;
    const controller = new AbortController(); lookup.current = controller; setSelecting(true); setError('');
    try {
      const active = await enrollmentCategories(member.email, controller.signal);
      const allowed = active.filter(c => team ? !composition || composition.allowedCategories.includes(c) : c === draft.category);
      if (!allowed.length) throw Error('El socio no tiene una categoría activa admitida.');
      if (!controller.signal.aborted) { setChoices(old => [...old, { member, categories: allowed, category: allowed[0] }]); setQuery(''); }
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'No se pudo consultar la categoría.'); }
    finally { if (!controller.signal.aborted) setSelecting(false); }
  };
  return <dialog ref={ref} className="ctq-name-dialog ctq-result ctq-enrollment-dialog" aria-label="Inscribir jugadores" onCancel={e => { e.preventDefault(); if (!busy.current) close(); }}>
    <header><h3>{team ? 'Inscribir equipo' : expected === 2 ? 'Inscribir pareja' : 'Inscribir jugador'}</h3></header>
    <form onSubmit={async e => { e.preventDefault(); if (!valid || !draft.id || busy.current) return; busy.current = true; setSaving(true); setError('');
      try { await createAdminEnrollment(draft.id, { participants: choices.map(c => ({ name: c.member.namePlayer.trim(), email: c.member.email.trim().toLowerCase(), cellular: c.member.cellular.trim(), category: c.category })), rulesAccepted: true, ...(amount && method ? { paymentMethod: method } : {}), ...(team ? { teamName: teamName.trim(), captainEmail: captain } : {}) }); saved(); }
      catch (e) { setError(axios.isAxiosError(e) ? String(e.response?.data?.message ?? 'Inscripción no confirmada. Actualiza el listado antes de reintentar.') : 'Inscripción no confirmada.'); }
      finally { busy.current = false; setSaving(false); }
    }}>
      <p>{draft.title} · {choices.length} de {expected} participantes</p>
      <fieldset disabled={saving}>
        {choices.map(c => <div key={c.member.email} className="ctq-enrollment-choice"><strong>{c.member.namePlayer}</strong><label>Categoría<select value={c.category} onChange={e => setChoices(old => old.map(item => item.member.email === c.member.email ? { ...item, category: e.target.value } : item))}>{c.categories.map(cat => <option key={cat}>{cat}</option>)}</select></label><button type="button" onClick={() => setChoices(old => old.filter(item => item.member.email !== c.member.email))}>Quitar</button></div>)}
        {choices.length < expected && <><label>Buscar socio<input value={query} onChange={e => { setQuery(e.target.value); setError(''); }} placeholder="Nombre o correo" /></label>
        {loading && <p role="status">Buscando socios…</p>}
        {query.trim().length >= 2 && !loading && !members.length && <p>No hay resultados.</p>}
        {members.map(m => <button className="ctq-enrollment-member" type="button" key={m._id} disabled={selecting || used(m) || choices.some(c => c.member.email === m.email)} onClick={() => void add(m)}>{m.namePlayer}{used(m) ? ' · Ya inscrito' : ''}</button>)}</>}
        {team && <><label>Nombre del equipo<input maxLength={160} value={teamName} onChange={e => setTeamName(e.target.value)} /></label><label>Capitán<select value={captain} onChange={e => setCaptain(e.target.value)}><option value="">Seleccionar</option>{choices.map(c => <option key={c.member.email} value={c.member.email}>{c.member.namePlayer}</option>)}</select></label></>}
        {amount > 0 && <label>Medio de pago<select value={method} onChange={e => setMethod(e.target.value as typeof method)}><option value="">Seleccionar</option>{r?.paymentMethods.map(m => <option key={m} value={m}>{m === 'BANK_TRANSFER' ? 'Transferencia bancaria' : 'Mercado Pago'}</option>)}</select></label>}
        <p>Valor: {new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'}).format(amount)}</p>
        {amount > 0 && <p>La inscripción quedará pendiente de pago.</p>}
        {rows.filter(row => row.status === 'ACTIVE').length >= (draft.capacity ?? 0) && <p>Sin cupos: ingreso a lista de espera.</p>}
        {!compositionOk && <p role="alert">La composición del equipo no cumple las categorías requeridas.</p>}
        <label className="ctq-enrollment-accept"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} /> Confirmo que los participantes aceptaron el reglamento.</label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={saving} onClick={close}>Cancelar</button><button className="ap-primary" disabled={!valid || saving || selecting}>{saving ? 'Inscribiendo…' : 'Inscribir'}</button></footer>
    </form>
  </dialog>;
}
