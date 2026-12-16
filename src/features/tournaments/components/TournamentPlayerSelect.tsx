import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { searchEnrollmentMembers, enrollmentCategories, type EnrollmentMember } from '../services/tournamentApi';
export type PlayerChoice = { member: EnrollmentMember; categories: string[]; category: string };
export default function TournamentPlayerSelect({ label, value, excluded, allowed, onChange, disabled }: { label: string; value?: PlayerChoice; excluded: string[]; allowed: string[]; onChange: (choice: PlayerChoice) => void; disabled: boolean }) {
  const id = useId();
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open,setOpen] = useState(false);
  const [query,setQuery] = useState('');
  const [results,setResults] = useState<PlayerChoice[]>([]);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState(false);
  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      const anchor = trigger.current;
      const popup = panel.current;
      if (!anchor || !popup) return;
      const rect = anchor.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const upward = below < 280 && above > below;
      const available = Math.max(0, upward ? above : below);
      popup.style.left = rect.left + 'px';
      popup.style.width = rect.width + 'px';
      popup.style.maxHeight = Math.min(350, available) + 'px';
      popup.style.top = upward ? 'auto' : (rect.bottom + 6) + 'px';
      popup.style.bottom = upward ? (window.innerHeight - rect.top + 6) + 'px' : 'auto';
    };
    position();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);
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
  return <div ref={picker} className="ctq-player-picker">
    <label htmlFor={id}>{label}</label>
    <button ref={trigger} id={id} type="button" className="ctq-player-trigger" disabled={disabled} aria-expanded={open} aria-controls={id+'-panel'} onClick={() => { setOpen(!open); setQuery(''); }}>
      {value && <span className="ctq-player-avatar">{initials(value.member.namePlayer)}</span>}
      <span>{value?.member.namePlayer ?? 'Selecciona un jugador'}</span><span aria-hidden="true">{open ? '⌃' : '⌄'}</span>
    </button>
    {open && <div ref={panel} id={id+'-panel'} className="ctq-player-panel" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); document.getElementById(id)?.focus(); } }}>
      <input autoFocus aria-label="Buscar jugador" placeholder="Buscar por nombre o correo" value={query} onChange={e => setQuery(e.target.value)} />
      <small>Jugadores elegibles · busca para ver más resultados</small>
      {loading && <p role="status">Consultando jugadores…</p>}
      {error && <p role="alert">No se pudieron consultar los jugadores. Cierra y vuelve a abrir el selector.</p>}
      {!loading && !error && !results.length && <p>No se encontraron jugadores elegibles.</p>}
      <div className="ctq-player-results">{results.map(choice => <button type="button" key={choice.member._id} className="ctq-player-option" onClick={() => { onChange(choice); setOpen(false); document.getElementById(id)?.focus(); }}><span className="ctq-player-avatar">{initials(choice.member.namePlayer)}</span><span><strong>{choice.member.namePlayer}</strong><small>{choice.categories.join(' · ')}</small></span><span aria-hidden="true">{value?.member._id === choice.member._id ? '✓' : '+'}</span></button>)}</div>
    </div>}
  </div>;
}
