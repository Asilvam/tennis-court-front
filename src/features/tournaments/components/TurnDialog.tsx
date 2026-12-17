import { useEffect, useId, useRef, useState } from 'react';
import { DateTime } from 'luxon';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarAlt, faXmark } from '@fortawesome/free-solid-svg-icons';
import { turnKey, type ScheduleMatch, type Turn } from '../domain/mastersSchedule';

const dayLabel = (date: string) => DateTime.fromISO(date).setLocale('es-CL').toFormat('ccc d MMM');
const hour = (turn: Turn) => turn.time.split('-')[0];

export function dailyAlternatives(options: Turn[], active: string, current?: Turn) {
  return options.filter(t => t.date === active && (!current || turnKey(t) !== turnKey(current)))
    .sort((a,b) => a.time.localeCompare(b.time) || a.court.localeCompare(b.court));
}

export function TurnGrid({ turns, courts, choice, disabled, choose }: {
  turns: Turn[]; courts: string[]; choice: string; disabled: boolean; choose: (key: string) => void;
}) {
  const columns = [...new Set([...courts, ...turns.map(t => t.court)])]
    .sort((a,b) => a.localeCompare(b, 'es', { numeric:true }));
  const rows = new Map<string, Map<string, Turn>>();
  for (const turn of turns) {
    const row = rows.get(turn.time) ?? new Map<string, Turn>();
    row.set(turn.court, turn);
    rows.set(turn.time, row);
  }
  return <table aria-label="Canchas disponibles por horario">
    <thead><tr><th scope="col">Hora</th><th colSpan={columns.length} scope="colgroup">Canchas disponibles</th></tr></thead>
    <tbody>{[...rows].map(([time, row]) => <tr key={time}>
      <th scope="row">{time.split('-')[0]}</th>
      {columns.map(court => {
        const turn = row.get(court);
        if (!turn) return <td key={court} />;
        const key = turnKey(turn);
        return <td key={court}><button type="button" disabled={disabled}
          aria-label={dayLabel(turn.date) + ' ' + hour(turn) + ' ' + court}
          aria-pressed={choice === key} onClick={() => choose(key)}>
          {court.replace(/^Cancha\s+(?=\d+$)/i, '')}
        </button></td>;
      })}
    </tr>)}</tbody>
  </table>;
}

export default function TurnDialog({ match, current, courts = [], from, to, dateIssue, load, close, apply }: {
  courts?: string[];
  dateIssue?: (date: string) => string | null;
  match: ScheduleMatch; current?: Turn; from: string; to: string;
  load: (date: string, signal: AbortSignal) => Promise<Turn[]>;
  close: () => void; apply: (turn: Turn) => Promise<string | undefined>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [choice, setChoice] = useState('');
  const dates = Array.from({length:31}, (_,i) => DateTime.fromISO(from).plus({days:i}).toISODate()!)
    .filter(day => day <= to);
  const allowed = dates.filter(day => !dateIssue?.(day));
  const [date, setDate] = useState(current?.date);
  const active = date && allowed.includes(date) ? date : allowed[0];
  const [options, setOptions] = useState<Turn[]>();
  const [retry, refresh] = useState(0);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const choose = (key: string) => { setChoice(key); setError(''); };
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setOptions(undefined);
    setFailed(false);
    load(active, controller.signal).then(rows => {
      if (!controller.signal.aborted) setOptions(rows);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [active, retry, load]);
  useEffect(() => {
    dialog.current?.querySelector('.ctq-turn-days [aria-pressed=true]')?.scrollIntoView({block:'nearest', inline:'nearest'});
  }, [active]);
  const daily = dailyAlternatives(options ?? [], active, current);
  const selected = daily.find(t => turnKey(t) === choice);
  return <dialog ref={dialog} className="ctq-name-dialog ctq-result ctq-turn-dialog" onCancel={e => saving ? e.preventDefault() : close()} aria-labelledby={title}>
    <header>
      <span className="score-heading-icon"><FontAwesomeIcon icon={faCalendarAlt}/></span>
      <h3 id={title}>{current ? 'Ajustar turno' : 'Asignar turno'}</h3>
      <button type="button" disabled={saving} aria-label="Cerrar" title="Cerrar" onClick={close}><FontAwesomeIcon icon={faXmark}/></button>
    </header>
    <form onSubmit={async event => {
      event.preventDefault();
      if (saving || !selected) return;
      setSaving(true);
      try {
        const message = await apply(selected);
        if (message) { setChoice(''); setError(message); refresh(n => n+1); }
      }
      catch { setError('No se pudo validar la disponibilidad. Intenta nuevamente.'); }
      finally { setSaving(false); }
    }}>
      <small>{match.stage}</small>
      <strong>{match.label}</strong>
      {current && <p><b>Turno actual:</b> {dayLabel(current.date)} · {hour(current)} · {current.court}</p>}
      {dates.length > 0 && <div className="ctq-turn-days" role="group" aria-label="Fechas disponibles">
        {dates.map(day => <button type="button" key={day} disabled={saving || !allowed.includes(day)} title={dateIssue?.(day) ?? undefined} aria-pressed={day === active}
          onClick={() => { setDate(day); choose(''); refresh(n => n+1); }}>{dayLabel(day)}</button>)}
      </div>}
      <div className="ctq-turn-options" role="group" aria-label="Turnos disponibles">
        {!!daily.length && <TurnGrid turns={daily} courts={courts} choice={choice} disabled={saving} choose={choose} />}
        {!active ? <p role="status">No hay fechas compatibles. Revisa las rondas pendientes o amplía el rango.</p>
          : failed ? <button type="button" onClick={() => refresh(n => n+1)}>No se pudo consultar. Reintentar</button>
          : !options ? <p role="status">Consultando turnos…</p>
          : !daily.length && <p role="status">No hay otros turnos disponibles para este día.</p>}
      </div>
      <p role="status">{selected && <>Nuevo turno · {dayLabel(selected.date)} · {hour(selected)} · {selected.court}</>}</p>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={saving} onClick={close}>Cancelar</button>
        <button className="ap-primary" disabled={saving || !selected}>{saving ? 'Validando…' : current ? 'Aplicar cambio' : 'Asignar turno'}</button>
      </footer>
    </form>
  </dialog>;
}
