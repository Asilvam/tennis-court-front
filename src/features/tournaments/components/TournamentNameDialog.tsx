import { formatDisplayName } from '../../../utils/tournamentDraw';
import { useEffect, useId, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPenToSquare } from '@fortawesome/free-solid-svg-icons';

export default function TournamentNameDialog({ title, initial, close, save }: {
  title: string; initial: string; close: () => void; save: (name: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [value, setValue] = useState(() => formatDisplayName(initial));
  const formatted = formatDisplayName(value);
  const [error, setError] = useState('');
  useEffect(() => { ref.current?.showModal(); input.current?.select(); }, []);
  return <dialog ref={ref} className="ctq-name-dialog" aria-labelledby={id} onCancel={close}>
    <header><FontAwesomeIcon icon={faPenToSquare}/><h3 id={id}>{title}</h3></header>
    <form onSubmit={e => { e.preventDefault(); if (formatted && formatted !== initial) {
      try { save(formatted); } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo actualizar.'); }
    } }}>
      <label>Nombre<input ref={input} value={value} onBlur={() => setValue(formatted)} onChange={e => { setValue(e.target.value); setError(''); }}/></label>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" onClick={close}>Cancelar</button><button className="ap-primary" disabled={!formatted || formatted === initial}>Actualizar</button></footer>
    </form></dialog>;
}
