import { formatDisplayName } from '../domain/tournamentDraw';
import { useEffect, useId, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPenToSquare } from '@fortawesome/free-solid-svg-icons';

export default function TournamentNameDialog({ title, initial, close, save, preserveCase = false, maxLength }: {
  title: string; initial: string; close: () => void; save: (name: string) => void | Promise<void>; preserveCase?: boolean; maxLength?: number;
}) {
  const ref = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [value, setValue] = useState(() => preserveCase ? initial : formatDisplayName(initial));
  const formatted = preserveCase ? value.trim() : formatDisplayName(value);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState('');
  useEffect(() => { ref.current?.showModal(); input.current?.select(); }, []);
  return <dialog ref={ref} className="ctq-name-dialog" aria-labelledby={id} onCancel={e => { e.preventDefault(); if (!busy.current) close(); }}>
    <header><FontAwesomeIcon icon={faPenToSquare}/><h3 id={id}>{title}</h3></header>
    <form onSubmit={async e => { e.preventDefault(); if (!busy.current && formatted && formatted !== initial) {
      busy.current = true; setSaving(true); setError('');
      try { await save(formatted); } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo actualizar.'); } finally { busy.current = false; setSaving(false); }
    } }}>
      <label>Nombre<input ref={input} disabled={saving} maxLength={maxLength} value={value} onBlur={() => setValue(formatted)} onChange={e => { setValue(e.target.value); setError(''); }}/></label>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={saving} onClick={close}>Cancelar</button><button className="ap-primary" disabled={saving || !formatted || formatted === initial}>{saving ? 'Guardando…' : 'Actualizar'}</button></footer>
    </form></dialog>;
}
