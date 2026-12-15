import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { startProgramming, scheduleCapacity, regenerateSchedule } from '../../../utils/mastersSchedule';
import { canConfirmSchedule, moveDay, reviseFilters, savedPlans, roundDateIssue } from '../../../utils/mastersSchedule';
import axios from 'axios';
import DatePicker from 'react-datepicker';
import { es } from 'date-fns/locale/es';
import { shift } from '@floating-ui/react';
import { faCalendarAlt } from '@fortawesome/free-solid-svg-icons';
import 'react-datepicker/dist/react-datepicker.css';
import '../../../styles/MultipleBookingForm.css';
import { DateTime } from 'luxon';
import Swal from 'sweetalert2';
import TurnDialog from './TurnDialog';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faFolderOpen, faPlus, faDownload, faPen, faRotateRight, faTrash } from '@fortawesome/free-solid-svg-icons';
import { restorePrograms, savePrograms } from '../../../utils/programmingStorage';
import { agendaDays, canCreateProgramming, nextDate, otherProgrammingForDraw, removeProgramming, selectedTurns } from '../../../utils/mastersSchedule';
import { matchesForProgramming, newProgramming, programmingLabel, proposeSchedule, scheduleIssue, selectProgrammingDraws, storeProgramming, unassignMatch } from '../../../utils/mastersSchedule';
import type { OccupiedTurn, Programming, ScheduleDraw, ScheduleMatch, Turn } from '../../../utils/mastersSchedule';

type Availability = { time: string; slots: { court: string; available: boolean }[] }[];
type Reservation = { dateToPlay: string; court: string; turn: string; isBlockedByAdmin?: boolean; player1?: string; player2?: string; player3?: string; player4?: string };
const reservationTurns = (rows: Reservation[] | null): OccupiedTurn[] => (rows ?? []).map(r => ({
  date: r.dateToPlay, court: r.court, time: r.turn,
  players: r.isBlockedByAdmin ? [] : [r.player1, r.player2, r.player3, r.player4].filter((p): p is string => !!p),
}));
const zone = 'America/Santiago';
function ScheduleDate({ label, value, min, max, disabled, onSelect }: {
  label: string; value: string; min: string; max?: string; disabled: boolean; onSelect: (iso: string) => void;
}) {
  const id = useId();
  return <div className="ctq-schedule-date">
    <label htmlFor={id}>{label}</label>
    <DatePicker id={id} locale={es} dateFormat="dd-MM-yyyy" disabled={disabled}
      selected={value ? DateTime.fromISO(value).toJSDate() : null}
      minDate={DateTime.fromISO(min).toJSDate()} maxDate={max ? DateTime.fromISO(max).toJSDate() : undefined}
      onChange={date => { if (date) onSelect(DateTime.fromJSDate(date).toISODate()!); }}
      calendarClassName="mbf-calendar" popperClassName="mbf-calendar-popper" wrapperClassName="mbf-datepicker-wrapper"
      popperPlacement="bottom-start" popperModifiers={[shift({ padding: 8, crossAxis: true })]}
      previousMonthAriaLabel="Mes anterior" nextMonthAriaLabel="Mes siguiente"
      previousMonthButtonLabel="Mes anterior" nextMonthButtonLabel="Mes siguiente"
      chooseDayAriaLabelPrefix="Elegir" disabledDayAriaLabelPrefix="No disponible"
      showIcon icon={<FontAwesomeIcon icon={faCalendarAlt} />} toggleCalendarOnIconClick />
  </div>;
}
const api = `${import.meta.env.VITE_API_URL}/court-reserve`;
const notify = (text: string) => void Swal.fire({ icon: 'warning', title: 'Programación de campeonatos', text, confirmButtonText: 'Aceptar' });
const dateLabel = (date: string) => DateTime.fromISO(date, { zone }).toFormat('dd-MM-yyyy');
const turnLabel = (turn: Turn) => `${DateTime.fromISO(turn.date).setLocale('es-CL').toFormat('d MMM')} · ${turn.time.split('-')[0]} · ${turn.court}`;



export default function MastersSchedule({ origin, draws, renderFixture, onResult }: { origin?: string; onResult: (match: ScheduleMatch) => void; draws: ScheduleDraw[]; renderFixture: (id: string, plan: Programming) => import('react').ReactNode }) {
  const [state, setState] = useState(() => ({ ...restorePrograms(draws), selected: '' }));
  const plan = state.plans.find(item => item.id === state.selected);
  const canCreate = canCreateProgramming(draws, state.plans);
  const [available, setAvailable] = useState<Turn[] | null>(null);
  const [reservations, setOccupied] = useState<OccupiedTurn[]>([]);
  const players = new Map(draws.flatMap(draw => draw.matches.map(m => [m.id, m.players] as const)));
  const elsewhere = state.plans.filter(p => p.id !== plan?.id).flatMap(p =>
    Object.entries(p.assignments).map(([id, turn]) => ({ ...turn, players: players.get(id) ?? [] })));
  const occupied = [...reservations, ...elsewhere];
  const [courtOptions, setCourtOptions] = useState<string[]>([]);
  const [hours, setHours] = useState<string[]>([]);
  const [preview, setPreview] = useState('');
  const [moving, setMoving] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const [calendarStatus, setCalendarStatus] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const save = useCallback((next: typeof state) => {
    try {
      savePrograms(next.plans);
      setState(next);
      return true;
    }
    catch { notify('No se pudo guardar el borrador en este navegador.'); }
    return false;
  }, []);
  const open = useCallback((selected: string, plans = state.plans) => {
    if (!save({ plans, selected })) return;
    setAvailable(null); setOccupied([]); setCourtOptions([]); setEditing(null); setPreview('');
  }, [save, state.plans]);
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !origin) return;
    started.current = true;
    const draft = newProgramming(crypto.randomUUID(), 'Nueva programación', DateTime.now().setZone(zone).toISODate()!);
    const next = startProgramming(draws, state.plans, draft, origin);
    open(next.id, storeProgramming(state.plans, next));
  }, [origin, state.plans, draws, open]);
  const change = (patch: Partial<Programming>) => {
    if (plan?.confirmed && patch.confirmed !== false) return false;
    return plan && save({ ...state, plans: storeProgramming(state.plans, { ...plan, ...patch }) });
  };
  const from = plan?.from, to = plan?.to, planId = plan?.id;
  useEffect(() => {
    setAvailable(null); setCourtOptions([]); setHours([]); setOccupied([]); setBusy(false);
    if (!planId || !from || !to || plan?.confirmed) return;
    const start = DateTime.fromISO(from, { zone });
    const end = DateTime.fromISO(to, { zone });
    const today = DateTime.now().setZone(zone).startOf('day');
    const days = end.diff(start, 'days').days;
    if (!start.isValid || !end.isValid || end < today || days <= 0 || days > 30) {
      setCalendarStatus('Escoge fechas desde hoy, en un rango de hasta 31 días.');
      return;
    }
    setBusy(true);
    setCalendarStatus('Consultando calendario…');
    const controller = new AbortController();
    const load = async () => {
    try {
      const dates = Array.from({ length: days + 1 }, (_, i) => start.plus({ days: i }).toISODate()!);
      const [calendar, reservations] = await Promise.all([
        Promise.all(dates.map(async date => {
          const response = await axios.get<Availability>(`${api}/available/${date}`, { timeout: 10000, signal: controller.signal });
          return { date, turns: response.data };
        })),
        axios.get<Reservation[] | null>(api, { timeout: 10000, signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      const courts = new Set<string>();
      const now = DateTime.now().setZone(zone);
      const slots = calendar.flatMap(({ date, turns }) => turns.flatMap(({ time, slots }) => {
        const startTime = DateTime.fromISO(`${date}T${time.split('-')[0]}`, { zone });
        return slots.flatMap(slot => {
          courts.add(slot.court);
          return slot.available && startTime >= now ? [{ date, court: slot.court, time }] : [];
        });
      }));
      setCourtOptions([...courts].sort());
      setHours([...new Set(calendar.flatMap(day => day.turns.map(turn => turn.time)))].sort());
      setOccupied(reservationTurns(reservations.data).filter(r => dates.includes(r.date)));
      setAvailable(slots);
      setCalendarStatus('');
    } catch {
      if (!controller.signal.aborted) setCalendarStatus('No se pudo consultar el calendario. Pulsa «Validar disponibilidad» para reintentar.');
    } finally { if (!controller.signal.aborted) setBusy(false); }
    };
    void load();
    return () => controller.abort();
  }, [planId, from, to, revision, plan?.confirmed]);
  const matches = matchesForProgramming(draws, plan?.drawIds ?? []);
  const turns = selectedTurns(available ?? [], plan?.courts ?? [], plan?.times);
  const capacity = plan && !plan.confirmed && matches.length ? scheduleCapacity(plan, matches, turns, occupied) : null;
  const selected = matches.filter(match => match.score || plan?.assignments[match.id]).length;
  const playedWithoutTurn = matches.filter(m => m.score && !plan?.assignments[m.id]).length;
  const editFilters = async (patch: Parameters<typeof reviseFilters>[2]) => {
    if (!plan || plan.confirmed) return;
    try {
      const { next, removed } = reviseFilters(plan, matches, patch);
      if (removed.length && !(await Swal.fire({
        icon:'warning', title:'¿Cambiar la configuración?',
        text:'Turnos fuera de la selección: ' + removed.length + '. Quedarán pendientes de programación. Se conservan los aceptados y jugados.',
        showCancelButton:true, focusCancel:true, cancelButtonText:'Cancelar', confirmButtonText:'Aplicar cambios',
      })).isConfirmed) return;
      change(next);
    } catch (e) { notify((e as Error).message); }
  };
  const fixed = new Set(plan?.fixedMatchIds ?? []);
  const canRegenerate = plan && matches.some(m => !m.score && plan.assignments[m.id] && !fixed.has(m.id));
  const propose = async (regenerate: boolean) => {
    if (!plan || plan.confirmed || busy || !available || !turns.length) return;
    if (regenerate) {
      const next = regenerateSchedule(plan,matches,available,occupied);
      if (!next.changed) {
        notify('No hay cambios posibles con las fechas y turnos seleccionados.');
        return;
      }
      const result = await Swal.fire({
        icon:'question', title:'¿Regenerar propuesta?',
        text:'Partidos con cambios: ' + next.changed + '. Pendientes tras el cambio: ' + next.pending +
          '. Los partidos jugados y los turnos aceptados se conservan.',
        showCancelButton:true, cancelButtonText:'Cancelar', confirmButtonText:'Regenerar propuesta', focusCancel:true,
      });
      if (result.isConfirmed) change({assignments:next.assignments});
      return;
    }
    const assignments = proposeSchedule(matches,turns,occupied,0,plan.assignments);
    if (!change({assignments})) return;
    const pending = matches.filter(m => !m.score && !assignments[m.id]);
    if (pending.length) notify('Partidos sin turno compatible: ' + pending.length + '. Revisa las jornadas, canchas y horarios disponibles.');
  };
  const issue = (match: ScheduleMatch, turn: Turn, manual = false) =>
    plan ? scheduleIssue(match, turn, matches, plan.assignments, available ?? [], occupied, 0, manual, true) : null;
  const checkDay = async (match: ScheduleMatch, date: string, signal?: AbortSignal) => {
    if (!plan || date < plan.from || date > plan.to) throw Error('Fecha fuera de rango');
    const reason = roundDateIssue(match, date, matches, plan.assignments);
    if (reason) throw Error(reason);
    const config = { timeout: 10000, signal };
    const [day, bookings] = await Promise.all([
      axios.get<Availability>(api + '/available/' + date, config),
      axios.get<Reservation[] | null>(api, config),
    ]);
    signal?.throwIfAborted();
    const fresh = reservationTurns(bookings.data);
    const now = DateTime.now();
    const free = day.data.flatMap(({ time, slots }) =>
      DateTime.fromISO(date + 'T' + time.split('-')[0], { zone }) >= now
        ? slots.filter(s => s.available).map(s => ({ date, time, court: s.court })) : []);
    const busyTurns = [...fresh, ...elsewhere];
    const choices = free.filter(t => !scheduleIssue(match, t, matches, plan.assignments, free, busyTurns, 0, true, true));
    return { free, fresh, choices };
  };
  return <section className="ctq-masters" aria-label="Programación de campeonatos">
    {!plan ? <>
    <div className="ctq-tournaments-bar">
      <div className="ctq-tournaments-summary"><h2>Programaciones vigentes</h2></div>
      <button className="ap-primary" type="button" disabled={busy || !canCreate} onClick={() => {
        if (!canCreate) return;
        const draft = newProgramming(crypto.randomUUID(), 'Nueva programación', DateTime.now().setZone(zone).toISODate()!);
        setState({plans:[...state.plans,draft],selected:draft.id});
      }}><FontAwesomeIcon icon={faPlus} /> Nueva programación</button>
    </div>
    {!canCreate && <p role="status">No hay campeonatos sorteados disponibles para una nueva programación.</p>}
    {canCreate && !state.plans.length && <p role="status">No hay programaciones guardadas.</p>}
    <ol className="ctq-tournaments-matches">{state.plans.map(item => {
      const name = programmingLabel(item, draws);
      const rows = matchesForProgramming(draws, item.drawIds);
      return <li key={item.id}><div className="ctq-tournaments-bar">
        <div className="ctq-tournaments-summary"><strong>{name}</strong>
          <p>{dateLabel(item.from)} al {dateLabel(item.to)} · {rows.filter(row => !row.score && !item.assignments[row.id]).length} por programar
            <span className="ctq-tournaments-status">{item.confirmed ? 'Confirmada' : 'Borrador'}</span></p>
        </div>
        <button type="button" className="ap-icon" title="Abrir programación" aria-label={`Abrir ${name}`} onClick={() => open(item.id)}>
          <FontAwesomeIcon icon={faFolderOpen} />
        </button>
      </div></li>;
    })}</ol>
    </> : <div className="ctq-tournaments-bar ctq-detail-bar">
      <button type="button" className="ap-icon" title="Volver al listado" aria-label="Volver al listado" onClick={() => setState({ plans:savedPlans(state.plans), selected: '' })}>
        <FontAwesomeIcon icon={faArrowLeft} />
      </button>
      <div className="ctq-tournaments-summary">
        <div className="ctq-detail-title"><h2>{programmingLabel(plan, draws)}</h2></div>
      </div>
      {plan.confirmed && <button type="button" onClick={() => change({confirmed:false})}><FontAwesomeIcon icon={faPen} /> Editar programación</button>}
      {!plan.confirmed && plan.drawIds.length > 0 && <button type="button" title="Eliminar borrador" aria-label="Eliminar borrador" disabled={busy} onClick={async () => {
        const result = await Swal.fire({ icon: 'warning', title: '¿Eliminar este borrador?',
          text: `${programmingLabel(plan, draws)} (${dateLabel(plan.from)}): se perderán los turnos asignados en este borrador. Los campeonatos, resultados y reservas no cambian.`,
          showCancelButton: true, focusCancel: true, cancelButtonText: 'Cancelar', confirmButtonText: 'Eliminar borrador' });
        if (!result.isConfirmed) return;
        const next = removeProgramming(state.plans, plan.id);
        open('', next.plans);
      }}><FontAwesomeIcon icon={faTrash} /></button>}
    </div>}
    {plan && <>
    {!plan.confirmed && <>
    <fieldset className="ctq-masters-courts ctq-masters-draws" disabled={busy}>
      <legend>Cuadros sorteados</legend>
      {!draws.length && <span>No hay cuadros sorteados.</span>}
      {draws.map(draw => {
        const checked = plan.drawIds.includes(draw.id);
        if (!checked && (draw.finished || otherProgrammingForDraw(state.plans, plan.id, draw.id))) return null;
        return <label key={draw.id}><input type="checkbox" checked={checked} onChange={async () => {
          const ids = checked ? plan.drawIds.filter(id => id !== draw.id) : [...plan.drawIds, draw.id];
          try {
            const next = selectProgrammingDraws(plan, draws, ids, state.plans);
            const count = draw.matches.filter(m => plan.assignments[m.id]).length;
            if (checked && (count || !ids.length) && !(await Swal.fire({
              icon:'warning', title:'¿Quitar ' + draw.label + '?',
              text:(count ? 'Se quitarán sus turnos asignados (' + count + '), incluidos los aceptados. ' : '') +
                (!ids.length ? 'El borrador dejará de estar guardado. ' : '') + 'El campeonato y sus resultados se conservan.',
              showCancelButton:true, focusCancel:true, cancelButtonText:'Cancelar', confirmButtonText:'Quitar campeonato',
            })).isConfirmed) return;
            change(next);
          } catch (e) { notify((e as Error).message); }
      }} /> {draw.label}</label>;
      })}
    </fieldset>
    <div className="ctq-tournaments-fields ctq-masters-dates">
      <ScheduleDate label="Desde" disabled={busy} min={DateTime.now().setZone(zone).toISODate()!} value={plan.from} onSelect={from => {
        const limit = DateTime.fromISO(from).plus({ days: 30 }).toISODate()!;
        void editFilters({ from, to: plan.to > from && plan.to <= limit ? plan.to : nextDate(from) });
      }} />
      <ScheduleDate label="Hasta" disabled={busy} min={nextDate(plan.from)} max={DateTime.fromISO(plan.from).plus({ days: 30 }).toISODate()!}
        value={plan.to > plan.from ? plan.to : ''} onSelect={to => {
        void editFilters({ to });
      }} />
      <button type="button" onClick={() => refresh(n => n + 1)} disabled={busy}><FontAwesomeIcon icon={faRotateRight} />{busy ? 'Validando…' : 'Validar disponibilidad'}</button>
    </div>
    {calendarStatus && <p role="status">{calendarStatus}</p>}
    <fieldset className="ctq-masters-courts" disabled={busy}>
      <legend>Canchas</legend>
      {[...new Set([...courtOptions, ...plan.courts])].map(court => <label key={court}><input type="checkbox" checked={plan.courts.includes(court)}
        onChange={() => void editFilters({ courts: plan.courts.includes(court) ? plan.courts.filter(value => value !== court) : [...plan.courts, court] })} /> {court}</label>)}
    </fieldset>
    <fieldset className="ctq-masters-courts" disabled={busy}>
      <legend>Turnos a utilizar</legend>
      {available && !hours.length && <span>No hay horarios disponibles para estas fechas.</span>}
      {hours.map(time => <label key={time}><input type="checkbox" checked={plan.times?.includes(time) ?? false}
        onChange={event => {
          const selectedTimes = plan.times ?? [];
          void editFilters({ times: event.target.checked ? [...selectedTimes, time] : selectedTimes.filter(value => value !== time) });
        }} /> {time.split('-')[0]}</label>)}
    </fieldset>
    {capacity && <div className="ctq-capacity" role="status">
      <span>Campeonatos <strong>{plan.drawIds.length}</strong></span>
      <span>Partidos <strong>{matches.length}</strong></span>
      <span>Por programar <strong>{capacity.pending}</strong></span>
      <span>Jornadas mínimas pendientes <strong>{capacity.days}</strong></span>
      <span>Turnos libres <strong>{available && plan.courts.length && plan.times?.length ? capacity.free : '—'}</strong></span>
      {available && !!plan.courts.length && !!plan.times?.length && (capacity.missingDays > 0 || capacity.missingTurns > 0) &&
        <p>Capacidad insuficiente: {[
          capacity.missingDays && 'faltan jornadas (' + capacity.missingDays + ')',
          capacity.missingTurns && 'faltan turnos (' + capacity.missingTurns + ')',
        ].filter(Boolean).join(' y ')}. Amplía las fechas o la disponibilidad.</p>}
    </div>}
    </>}
    <div className="ctq-tournaments-actions">
      <span role="status">{selected - playedWithoutTurn} de {matches.length} programados{playedWithoutTurn > 0 && ' · ' + playedWithoutTurn + ' jugados sin turno'} · {plan.confirmed ? 'Confirmada' : 'Borrador'}</span>
      <div className="ctq-masters-match-actions">
        {!plan.confirmed && <button className={selected < matches.length ? 'ap-primary' : undefined} type="button"
          title="Asignar fechas y turnos a los partidos pendientes"
          disabled={busy || !turns.length || matches.every(m => m.score || plan.assignments[m.id])}
          onClick={() => void propose(false)}>Proponer fechas</button>}
        {!plan.confirmed && canRegenerate && <button type="button" disabled={busy || !turns.length}
          onClick={() => void propose(true)}><FontAwesomeIcon icon={faRotateRight} /> Regenerar propuesta</button>}
        {!plan.confirmed && <button className={selected === matches.length ? 'ap-primary' : undefined} type="button"
          disabled={busy || !canConfirmSchedule(plan,matches,available,occupied)}
          onClick={async () => {
            const result = await Swal.fire({ icon:'question', title:'¿Confirmar borrador?',
              text:'Se bloquearán las fechas, canchas y turnos. Podrás volver a editar la programación. No se publicarán reservas.',
              showCancelButton:true, cancelButtonText:'Cancelar', confirmButtonText:'Confirmar borrador' });
            if (result.isConfirmed && change({ confirmed:true })) setPreview('');
          }}>Confirmar borrador</button>}
        <button type="button" className={plan.confirmed ? 'ap-primary' : undefined}
          disabled={!plan.confirmed} onClick={() => void Swal.fire({
            icon: 'info', title: 'Publicar fixture y agendar',
            text: 'Aquí se integrará el backend para publicar el fixture y reservar las canchas. Por ahora no se publicó ni se agendó nada.',
            confirmButtonText: 'Aceptar',
          })}>Publicar y agendar</button>
        <span title="La descarga del fixture aún no está disponible"><button type="button" disabled><FontAwesomeIcon icon={faDownload} /> Descargar fixture</button></span>
      </div>
    </div>
    <div className="ctq-masters-match-actions ctq-agenda-heading">
      <h2>Agenda</h2>
      {plan.drawIds.map(id => <button type="button" key={id} aria-expanded={preview === id}
        onClick={() => setPreview(preview === id ? '' : id)}>{preview === id ? 'Ocultar cuadro' : 'Ver cuadro'} · {draws.find(draw => draw.id === id)?.label}</button>)}
    </div>
    {preview && plan.drawIds.includes(preview) && renderFixture(preview, plan)}
    {agendaDays(matches, plan.assignments).map(([day, rows]) => <section key={day}>
      <h3 className="ctq-tournaments-bar">{day ? DateTime.fromISO(day).setLocale('es-CL').toFormat('cccc d MMMM yyyy') : rows.every(m => m.score) ? 'Jugados sin turno' : 'Sin turno asignado'}
        {!plan.confirmed && day && rows.some(m => !m.score) && <button type="button" disabled={busy} onClick={() => {
          setMoving(day); setAvailable(null); refresh(n => n+1);
        }}>Reprogramar jornada</button>}
      </h3>
      {moving === day && day && <MoveDialog {...{day, plan, matches, available, occupied, calendarStatus}}
        close={() => setMoving('')} apply={next => {
          if (save({ ...state, plans: storeProgramming(state.plans, next) })) {
            setEditing(null); setMoving('');
          }
        }} />}

    <ol className="ctq-tournaments-matches">{rows.map(match => {
      const current = plan.assignments[match.id];
      const conflict = current && !match.score && available ? issue(match, current) : null;
      return <li className="ctq-agenda-row" key={match.id}>
        <div className="ctq-agenda-info">
        {current && <strong>{current.time.split('-')[0]} · {current.court}</strong>}
        {!current && match.score && <small>Jugado sin turno</small>}
        <small>{match.stage}</small>
        <strong>{match.label}</strong>
        {match.provisional && <small>Participantes por confirmar</small>}
        {conflict && <p role="status">{conflict}</p>}
        </div>
        <div>{match.score}
          {current && fixed.has(match.id) && <span className="ctq-tournaments-status">Aceptado</span>}
        </div>
        {!match.provisional && <div className="ctq-masters-match-actions">
          <button type="button" title={match.score ? 'Editar resultado' : 'Ingresar resultado'} aria-label={(match.score ? 'Editar resultado: ' : 'Ingresar resultado: ') + match.label} onClick={() => onResult(match)}><FontAwesomeIcon icon={faPen} /></button>
        </div>}
        {!plan.confirmed && !match.score && <div className="ctq-masters-match-actions">
          {current && <button type="button" disabled={busy} onClick={() => {
            const next = new Set(fixed);
            if (next.has(match.id)) next.delete(match.id); else next.add(match.id);
            change({ fixedMatchIds: [...next] });
          }}>{fixed.has(match.id) ? 'Quitar aceptación' : 'Aceptar turno'}</button>}
          <button type="button" disabled={!available || busy || fixed.has(match.id)}
            onClick={() => setEditing(match.id)}>{current ? 'Ajustar turno' : 'Asignar turno'}</button>
        </div>}
        {editing === match.id && <TurnDialog match={match} current={current} from={plan.from} to={plan.to}
          dateIssue={day => roundDateIssue(match, day, matches, plan.assignments)}
          load={async (date, signal) => (await checkDay(match, date, signal)).choices}
          close={() => setEditing(null)} apply={async next => {
            if (!available || busy || fixed.has(match.id) || match.score) return 'No se puede modificar este partido.';
            if (next) {
              const { free, fresh, choices } = await checkDay(match, next.date);
              setOccupied(fresh);
              setAvailable([...available.filter(t => t.date !== next.date), ...free]);
              if (!choices.some(t => t.time === next.time && t.court === next.court))
                return 'El turno ya no está disponible. Elige otro.';
            }
            const assignments = next ? { ...plan.assignments, [match.id]: next }
              : unassignMatch(matches, plan.assignments, match.id, [...fixed]);
            const fixedMatchIds = next ? [...fixed, match.id] : [...fixed].filter(id => assignments[id]);
            if (change({ assignments, fixedMatchIds })) setEditing(null);
            else return 'No se pudo guardar el turno.';
          }} />}
      </li>;
    })}</ol></section>)}
    {!!plan.moves?.length && <details><summary>Historial de reprogramaciones</summary>
      {plan.moves.map((move,i) => <p key={i}>{move.reason} · {dateLabel(Object.values(move.before)[0].date)} → {dateLabel(Object.values(move.after)[0].date)} · {Object.keys(move.after).length} partidos</p>)}
    </details>}
    </>}
  </section>;
}

function MoveDialog({ day, plan, matches, available, occupied, calendarStatus, close, apply }: {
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
      </> : min > plan.to ? <p>Amplía la fecha Hasta para elegir una nueva jornada.</p> : <>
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
