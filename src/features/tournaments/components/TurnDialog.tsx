import { useEffect, useId, useRef, useState } from 'react';
import { DateTime } from 'luxon';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarAlt } from '@fortawesome/free-solid-svg-icons';
import { turnKey, type ScheduleMatch, type Turn } from '../../../utils/mastersSchedule';

const dayLabel = (date: string) => DateTime.fromISO(date).setLocale('es-CL').toFormat('ccc d MMM');
const hour = (turn: Turn) => turn.time.split('-')[0];

export function dailyAlternatives(options: Turn[], active: string, current?: Turn) {
  return options.filter(t => t.date === active && (!current || turnKey(t) !== turnKey(current)))
    .sort((a,b) => a.time.localeCompare(b.time) || a.court.localeCompare(b.court));
}

export default function TurnDialog({ match, current, from, to, dateIssue, load, close, apply }: {
  dateIssue?: (date: string) => string | null;
  match: ScheduleMatch; current?: Turn; from: string; to: string;
  load: (date: string, signal: AbortSignal) => Promise<Turn[]>;
  close: () => void; apply: (turn?: Turn) => Promise<string | undefined>;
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
  const remove = !!current && choice === 'remove';
  return <dialog ref={dialog} className="ctq-name-dialog ctq-result ctq-turn-dialog" onCancel={e => saving ? e.preventDefault() : close()} aria-labelledby={title}>
    <header><FontAwesomeIcon icon={faCalendarAlt}/><h3 id={title}>{current ? 'Ajustar turno' : 'Asignar turno'}</h3></header>
    <form onSubmit={async event => {
      event.preventDefault();
      if (saving || (!selected && !remove)) return;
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
      {current && <p>Turno actual · {dayLabel(current.date)} · {hour(current)} · {current.court}</p>}
      {dates.length > 0 && <div className="ctq-turn-days" role="group" aria-label="Fechas disponibles">
        {dates.map(day => <button type="button" key={day} disabled={saving || !allowed.includes(day)} title={dateIssue?.(day) ?? undefined} aria-pressed={day === active}
          onClick={() => { setDate(day); choose(''); refresh(n => n+1); }}>{dayLabel(day)}</button>)}
      </div>}
      <div className="ctq-turn-options" role="group" aria-label="Turnos disponibles">
        {daily.map(turn => {
          const key = turnKey(turn);
          const day = dayLabel(turn.date);
          return <div key={key}>
            <button type="button" disabled={saving} aria-label={day + ' ' + hour(turn) + ' ' + turn.court}
              aria-pressed={choice === key} onClick={() => choose(key)}>
              <span>{hour(turn)}</span>{turn.court}
            </button>
          </div>;
        })}
        {!active ? <p role="status">No hay fechas compatibles. Revisa las rondas pendientes o amplía el rango.</p>
          : failed ? <button type="button" onClick={() => refresh(n => n+1)}>No se pudo consultar. Reintentar</button>
          : !options ? <p role="status">Consultando turnos…</p>
          : !daily.length && <p role="status">No hay otros turnos disponibles para este día.</p>}
      </div>
      {current && <button className="ctq-turn-remove" type="button" disabled={saving} aria-pressed={remove}
        onClick={() => choose(remove ? '' : 'remove')}>Dejar sin programar</button>}
      {remove && <p role="alert">También se quitarán los turnos no aceptados que dependan de este partido.</p>}
      {selected && <p role="status">Nuevo turno · {dayLabel(selected.date)} · {hour(selected)} · {selected.court}</p>}
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={saving} onClick={close}>Cancelar</button>
        <button className="ap-primary" disabled={saving || (!selected && !remove)}>{saving ? 'Validando…' : remove ? 'Quitar turno' : current ? 'Guardar cambio' : 'Asignar turno'}</button>
      </footer>
    </form>
  </dialog>;
}
