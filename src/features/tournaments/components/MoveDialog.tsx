import { useEffect, useRef, useState } from 'react';
import { DateTime } from 'luxon';
import { moveDay, nextDate, type Programming, type ScheduleMatch, type Turn, type OccupiedTurn } from '../domain/mastersSchedule';
import ScheduleDate from './ScheduleDate';
const zone = 'America/Santiago';
const dateLabel = (date: string) => DateTime.fromISO(date, { zone }).toFormat('dd-MM-yyyy');
const turnLabel = (turn: Turn) => `${DateTime.fromISO(turn.date).setLocale('es-CL').toFormat('d MMM')} · ${turn.time.split('-')[0]} · ${turn.court}`;

export default function MoveDialog({ day, plan, matches, available, occupied, calendarStatus, close, apply }: {
  day: string; plan: Programming; matches: ScheduleMatch[]; available: Turn[] | null;
  occupied: OccupiedTurn[]; calendarStatus: string; close: () => void; apply: (next: Programming) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const min = [nextDate(day), DateTime.now().setZone(zone).toISODate()!].sort()[1];
  const [target, setTarget] = useState(min);
  const [reason, setReason] = useState('Lluvia');
  const [detail, setDetail] = useState('');
  const [cascade, setCascade] = useState(false);
  const [proposal, setProposal] = useState<Programming>();
  const [error, setError] = useState('');
  const move = proposal?.moves?.at(-1);
  return <dialog ref={dialog} onCancel={close} className="ctq-name-dialog ctq-result" aria-label="Reprogramar jornada">
    <header><h3>Reprogramar · {dateLabel(day)}</h3></header>
    <form onSubmit={e => {
      e.preventDefault();
      if (proposal) { apply(proposal); return; }
      if (!available) return;
      try {
        setProposal(moveDay(plan, matches, available, occupied, day, target, reason === 'Otro' ? detail : reason, cascade));
        setError('');
      } catch (err) { setError((err as Error).message); }
    }}>
      {move ? <>
        <strong>{move.reason} · Cambios en el borrador</strong>
        {Object.entries(move.after).map(([id, turn]) => <p key={id}>
          {matches.find(m => m.id === id)?.label} {plan.fixedMatchIds?.includes(id) && ' · Aceptado'}
          <br/>{turnLabel(move.before[id])} → {turnLabel(turn)}
        </p>)}
      </> : min > plan.to ? <p>Edita las fechas oficiales del campeonato para elegir una nueva jornada.</p> : <>
        <div className="score-options">{['Lluvia','Mantenimiento','Otro'].map(value =>
          <button key={value} type="button" aria-pressed={reason === value} onClick={() => setReason(value)}>{value}</button>)}</div>
        {reason === 'Otro' && <label>Motivo<input required value={detail} onChange={e => setDetail(e.target.value)} /></label>}
        <ScheduleDate label="Nueva fecha" min={min} max={plan.to} value={target} onSelect={setTarget} disabled={false}/>
        <fieldset className="ctq-masters-courts"><label><input type="checkbox" checked={cascade} onChange={e => setCascade(e.target.checked)}/>Desplazar también las rondas posteriores</label></fieldset>
        {cascade && <p>Se moverán las siguientes rondas de los cuadros afectados y, si corresponde, la jornada común de finales.</p>}
        <p>Se conservan los partidos terminados. No se modifican reservas reales.</p>
        <p role="status">{calendarStatus || error}</p>
      </>}
      <footer><button type="button" onClick={() => proposal ? setProposal(undefined) : close()}>{proposal ? 'Volver' : 'Cancelar'}</button>
        <button className="ap-primary" disabled={!available || min > plan.to || (reason === 'Otro' && !detail.trim())}>{proposal ? 'Confirmar cambios' : 'Revisar cambios'}</button></footer>
    </form>
  </dialog>;
}
