import { useEffect, useId, useState } from 'react';
import { searchEnrollmentMembers, enrollmentCategories, type EnrollmentMember } from '../services/tournamentApi';
export type PlayerChoice = { member: EnrollmentMember; categories: string[]; category: string };
export default function TournamentPlayerSelect({ label, value, excluded, allowed, onChange, disabled }: { label: string; value?: PlayerChoice; excluded: string[]; allowed: string[]; onChange: (choice: PlayerChoice) => void; disabled: boolean }) {
  const id = useId();
  const [open,setOpen] = useState(false);
  const [query,setQuery] = useState('');
  const [results,setResults] = useState<PlayerChoice[]>([]);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState(false);
  const allowedKey = JSON.stringify(allowed);
  const excludedKey = JSON.stringify(excluded);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true); setResults([]); setError(false);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const permitted: string[] = JSON.parse(allowedKey);
          const blocked: string[] = JSON.parse(excludedKey);
          const members = await searchEnrollmentMembers(query.trim(), controller.signal);
          const candidates = members.filter(m => !blocked.includes(m.email.toLowerCase()));
          const choices = await Promise.all(candidates.map(async member => {
            const categories = (await enrollmentCategories(member.email, controller.signal)).filter(c => permitted.includes(c));
            return { member, categories, category: categories[0] };
          }));
          if (!controller.signal.aborted) setResults(choices.filter(c => c.categories.length && /^\+?[0-9][0-9 ()-]{6,24}$/.test(c.member.cellular?.trim() ?? '')));
        } catch { if (!controller.signal.aborted) setError(true); }
        finally { if (!controller.signal.aborted) setLoading(false); }
      })();
    }, 300);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [open, query, allowedKey, excludedKey]);
  const initials = (name: string) => name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase();
  return <div className="ctq-player-picker">
    <label htmlFor={id}>{label}</label>
    <button id={id} type="button" className="ctq-player-trigger" disabled={disabled} aria-expanded={open} aria-controls={id+'-panel'} onClick={() => { setOpen(!open); setQuery(''); }}>
      {value && <span className="ctq-player-avatar">{initials(value.member.namePlayer)}</span>}
      <span>{value?.member.namePlayer ?? 'Selecciona un jugador'}</span><span aria-hidden="true">{open ? '⌃' : '⌄'}</span>
    </button>
    {open && <div id={id+'-panel'} className="ctq-player-panel" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); document.getElementById(id)?.focus(); } }}>
      <input autoFocus aria-label="Buscar jugador" placeholder="Buscar por nombre o correo" value={query} onChange={e => setQuery(e.target.value)} />
      <small>Jugadores elegibles · busca para ver más resultados</small>
      {loading && <p role="status">Consultando jugadores…</p>}
      {error && <p role="alert">No se pudieron consultar los jugadores. Cierra y vuelve a abrir el selector.</p>}
      {!loading && !error && !results.length && <p>No se encontraron jugadores elegibles.</p>}
      <div className="ctq-player-results">{results.map(choice => <button type="button" key={choice.member._id} className="ctq-player-option" onClick={() => { onChange(choice); setOpen(false); document.getElementById(id)?.focus(); }}><span className="ctq-player-avatar">{initials(choice.member.namePlayer)}</span><span><strong>{choice.member.namePlayer}</strong><small>{choice.categories.join(' · ')}</small></span><span aria-hidden="true">{value?.member._id === choice.member._id ? '✓' : '+'}</span></button>)}</div>
    </div>}
  </div>;
}
