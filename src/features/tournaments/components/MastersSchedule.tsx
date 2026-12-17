import { programmingProgress } from '../domain/programmingProgress';
import { confirmDiscardCategoryChanges } from '../../../utils/categoryConfirmation';
import MoveDialog from './MoveDialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import { startProgramming, scheduleCapacity, regenerateSchedule, programmingDates, synchronizeProgrammingDates, outsideOfficialDates, releaseOutsideDates, officialDateIssue, validCalendarDate } from '../domain/mastersSchedule';
import { canConfirmSchedule, reviseFilters, savedPlans, roundDateIssue } from '../domain/mastersSchedule';
import axios from 'axios';
import 'react-datepicker/dist/react-datepicker.css';
import '../../../styles/MultipleBookingForm.css';
import { DateTime } from 'luxon';
import Swal from 'sweetalert2';
import TurnDialog from './TurnDialog';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faFolderOpen, faPlus, faDownload, faPen, faRotateRight, faTrash } from '@fortawesome/free-solid-svg-icons';
import { agendaDays, canCreateProgramming, otherProgrammingForDraw, removeProgramming, selectedTurns } from '../domain/mastersSchedule';
import { matchesForProgramming, newProgramming, programmingLabel, proposeSchedule, scheduleIssue, selectProgrammingDraws, storeProgramming } from '../domain/mastersSchedule';
import type { OccupiedTurn, Programming, ScheduleDraw, ScheduleMatch, Turn } from '../domain/mastersSchedule';

type Availability = { time: string; slots: { court: string; available: boolean }[] }[];
type Reservation = { dateToPlay: string; court: string; turn: string; isBlockedByAdmin?: boolean; player1?: string; player2?: string; player3?: string; player4?: string };
const reservationTurns = (rows: Reservation[] | null): OccupiedTurn[] => (rows ?? []).map(r => ({
  date: r.dateToPlay, court: r.court, time: r.turn,
  players: r.isBlockedByAdmin ? [] : [r.player1, r.player2, r.player3, r.player4].filter((p): p is string => !!p),
}));
const zone = 'America/Santiago';
const api = `${import.meta.env.VITE_API_URL}/court-reserve`;
const notify = (text: string) => void Swal.fire({ icon: 'warning', title: 'Programación de campeonatos', text, confirmButtonText: 'Aceptar' });
const dateLabel = (date: string) => validCalendarDate(date) ? DateTime.fromISO(date, { zone }).toFormat('dd-MM-yyyy') : 'Sin definir';



export default function MastersSchedule({ origin, draws, renderFixture, onResult, onChangeDates, plans, dirty, onEdit, onSavePlans, onReload }: { origin?: string; onReload: () => void; plans: Programming[]; dirty: boolean; onEdit: (plans: Programming[] | null) => void; onSavePlans: (plans: Programming[]) => Promise<Programming[]>; onChangeDates: (id: string, from: string, to: string) => Promise<{ startsAt: string; endsAt: string }>; onResult: (match: ScheduleMatch) => void; draws: ScheduleDraw[]; renderFixture: (id: string, plan: Programming) => import('react').ReactNode }) {
  const [selected, setSelected] = useState('');
  const storedPlan = plans.find(item => item.id === selected);
  const plan = storedPlan && synchronizeProgrammingDates(storedPlan, draws);
  const canCreate = canCreateProgramming(draws, plans);
  const [available, setAvailable] = useState<Turn[] | null>(null);
  const [reservations, setOccupied] = useState<OccupiedTurn[]>([]);
  const players = new Map(draws.flatMap(draw => draw.matches.map(m => [m.id, m.players] as const)));
  const elsewhere = plans.filter(p => p.id !== plan?.id).flatMap(p =>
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
  const [dateEdit, setDateEdit] = useState<{ id: string; from: string; to: string } | null>(null);
  const [dateSaving, setDateSaving] = useState(false);
  const today = DateTime.now().setZone(zone).toISODate()!;
  const savingPlan = useRef(false);
  const [persisting, setPersisting] = useState(false);
  const save = async (confirm = false) => {
    if (savingPlan.current) return false;
    savingPlan.current = true;
    setPersisting(true);
    try {
      const next = confirm && plan ? storeProgramming(plans, { ...plan, confirmed:true }) : plans;
      await onSavePlans(savedPlans(next));
      if (!plan?.drawIds.length) setSelected('');
      return true;
    } catch (error) { notify(error instanceof Error ? error.message : 'No se pudo guardar la programación.'); }
    finally { savingPlan.current = false; setPersisting(false); }
    return false;
  };
  const open = useCallback((selected: string, next?: Programming[]) => {
    if (savingPlan.current) return;
    onEdit(next ?? null);
    setSelected(selected);
    setAvailable(null); setOccupied([]); setCourtOptions([]); setEditing(null); setPreview(''); setDateEdit(null); setMoving('');
  }, [onEdit]);
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !origin) return;
    started.current = true;
    const draft = newProgramming(crypto.randomUUID(), 'Nueva programación', DateTime.now().setZone(zone).toISODate()!);
    try {
      const next = startProgramming(draws, plans, draft, origin);
      if (plans.some(item => item.id === next.id)) void open(next.id);
      else void open(next.id, storeProgramming(plans, next));
    } catch (error) { notify(error instanceof Error ? error.message : 'No se pudo abrir la programación.'); }
  }, [origin, plans, draws, open]);
  const change = async (patch: Partial<Programming>) => {
    if (!plan || savingPlan.current || (plan.confirmed && patch.confirmed !== false)) return false;
    onEdit(storeProgramming(plans, { ...plan, ...patch }));
    return true;
  };
  const from = plan?.from, to = plan?.to, planId = plan?.id;
  useEffect(() => {
    setAvailable(null); setCourtOptions([]); setHours([]); setOccupied([]); setBusy(false);
    setCalendarStatus('');
    if (!planId || plan?.confirmed || !plan?.drawIds.length) return;
    if (!from || !to) { setCalendarStatus('Define las fechas oficiales de todos los campeonatos seleccionados.'); return; }
    const start = DateTime.fromISO(from < today ? today : from, { zone });
    const end = DateTime.fromISO(to, { zone });
    const todayStart = DateTime.fromISO(today, { zone });
    const days = end.diff(start, 'days').days;
    if (!start.isValid || !end.isValid || end < todayStart || days < 0 || days > 30) {
      setCalendarStatus('El calendario permite consultar hasta 31 días futuros. Revisa las fechas oficiales o programa los campeonatos por separado.');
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
  }, [planId, from, to, revision, plan?.confirmed, plan?.drawIds.length, today]);
  const matches = matchesForProgramming(draws, plan?.drawIds ?? []);
  const invalid = plan ? outsideOfficialDates(plan, matches) : [];
  const needsReconcile = invalid.length > 0;
  const saveDates = async () => {
    if (!plan || !dateEdit || dateSaving || busy || plan.confirmed) return;
    const { id, from, to } = dateEdit;
    const draw = draws.find(d => d.id === id);
    if (!draw || !validCalendarDate(from) || !validCalendarDate(to) || from > to || to < today) {
      notify('Revisa las fechas oficiales. El término no puede preceder al inicio ni estar en el pasado.');
      return;
    }
    const old = programmingDates(draw);
    if (old?.from === from && old?.to === to) { setDateEdit(null); return; }
    if (draw.activityRecorded && (!old || from > old.from || to < old.to)) {
      notify('Hay actividad deportiva registrada. Solo se permite ampliar el período sin excluir fechas anteriores.'); return;
    }
    if (from < today && from !== old?.from && !draw.activityRecorded) {
      notify('La nueva fecha de inicio no puede estar en el pasado.'); return;
    }
    const changedDraws = draws.map(d => d.id === id ? { ...d, startsAt: from, endsAt: to } : d);
    const nextMatches = matchesForProgramming(changedDraws, plan.drawIds);
    const revised = synchronizeProgrammingDates(plan, changedDraws);
    // Only this championship's conflicting pending turns are released; other draws are untouched.
    const affected = outsideOfficialDates(revised, nextMatches.filter(m => draw.matches.some(original => original.id === m.id)));
    if (affected.some(m => m.score || plan.fixedMatchIds?.includes(m.id))) {
      notify('Las fechas excluirían un partido jugado o un turno aceptado. Corrige el período o quita la aceptación antes de continuar.');
      return;
    }
    setDateSaving(true);
    try {
      const result = await Swal.fire({ icon: 'warning', title: '¿Cambiar fechas oficiales?',
        text: affected.length ? `Se liberarán ${affected.length} turnos pendientes fuera del nuevo período. Los demás se conservan. El cambio se aplicará al campeonato en el servidor.`
          : 'Se actualizarán las fechas oficiales del campeonato en el servidor. Se conservan los turnos compatibles.',
        showCancelButton: true, focusCancel: true, cancelButtonText: 'Cancelar', confirmButtonText: 'Cambiar fechas' });
      if (!result.isConfirmed) return;
      await onChangeDates(id, from, to);
      const assignments = { ...revised.assignments };
      affected.forEach(m => delete assignments[m.id]);
      const next = { ...revised, assignments, confirmed: false };
      setAvailable(null); setOccupied([]); setEditing(null); setMoving('');
      onEdit(storeProgramming(plans, next));
      setDateEdit(null); refresh(n => n + 1);
    } catch (e) { notify(e instanceof Error ? e.message : 'No se pudieron modificar las fechas oficiales.'); }
    finally { setDateSaving(false); }
  };
  const reconcile = async () => {
    if (!plan || plan.confirmed || dateSaving || !plan.from || !plan.to) return;
    try {
      const { next, removed } = releaseOutsideDates(plan, matches);
      if (!removed) return;
      const result = await Swal.fire({ icon:'warning', title:'¿Liberar turnos fuera del período oficial?',
        text: `${removed} partidos volverán a quedar pendientes. Los turnos compatibles se conservan.`,
        showCancelButton:true, focusCancel:true, cancelButtonText:'Cancelar', confirmButtonText:'Liberar turnos' });
      if (result.isConfirmed) await change(next);
    } catch (e) { notify((e as Error).message); }
  };
  const turns = selectedTurns(available ?? [], plan?.courts ?? [], plan?.times);
  const capacity = plan && !plan.confirmed && matches.length ? scheduleCapacity(plan, matches, turns, occupied) : null;
  const progress = programmingProgress(matches, plan);
  const editFilters = async (patch: Parameters<typeof reviseFilters>[2]) => {
    if (!plan || plan.confirmed || needsReconcile || !plan.from || !plan.to || dateSaving) return;
    try {
      const { next, removed } = reviseFilters(plan, matches, patch);
      if (removed.length && !(await Swal.fire({
        icon:'warning', title:'¿Cambiar la configuración?',
        text:'Turnos fuera de la selección: ' + removed.length + '. Quedarán pendientes de programación. Se conservan los aceptados y jugados.',
        showCancelButton:true, focusCancel:true, cancelButtonText:'Cancelar', confirmButtonText:'Aplicar cambios',
      })).isConfirmed) return;
      await change(next);
    } catch (e) { notify((e as Error).message); }
  };
  const fixed = new Set(plan?.fixedMatchIds ?? []);
  const canRegenerate = plan && matches.some(m => !m.score && plan.assignments[m.id] && !fixed.has(m.id));
  const propose = async (regenerate: boolean) => {
    if (!plan || plan.confirmed || busy || dateSaving || needsReconcile || !available || !turns.length) return;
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
      if (result.isConfirmed) await change({assignments:next.assignments});
      return;
    }
    const assignments = proposeSchedule(matches,turns,occupied,0,plan.assignments);
    if (!await change({assignments})) return;
    const pending = matches.filter(m => !m.score && !assignments[m.id]);
    if (pending.length) notify('Partidos sin turno compatible: ' + pending.length + '. Revisa las jornadas, canchas y horarios disponibles.');
  };
  const issue = (match: ScheduleMatch, turn: Turn, manual = false) =>
    plan ? scheduleIssue(match, turn, matches, plan.assignments, available ?? [], occupied, 0, manual, true) : null;
  const checkDay = async (match: ScheduleMatch, date: string, signal?: AbortSignal) => {
    if (!plan || date < plan.from || date > plan.to) throw Error('Fecha fuera de rango');
    const dateError = officialDateIssue(match, date);
    if (dateError) throw Error(dateError);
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
  const saveDraft = <button type="button" disabled={!dirty || persisting || dateSaving || !!dateEdit || needsReconcile || (plan && !plan.drawIds.length)}
    onClick={() => void save()}>Guardar borrador</button>;
  if (!plan && dirty) return <section className="ctq-masters ctq-tournaments-bar" aria-busy={persisting}>
    <span role="status">Eliminación pendiente · Cambios sin guardar</span>
    <button type="button" disabled={persisting} onClick={() => open('')}>Deshacer eliminación</button>
    {saveDraft}
  </section>;
  return <section className="ctq-masters" aria-label="Programación de campeonatos" aria-busy={persisting}>
    {!plan ? <>
    <div className="ctq-tournaments-bar">
      <div className="ctq-tournaments-summary"><h2>Programaciones vigentes</h2></div>
      <button type="button" disabled={persisting} onClick={onReload}><FontAwesomeIcon icon={faRotateRight} /> Recargar programación</button>
      <button className="ap-primary" type="button" disabled={persisting || busy || !canCreate} onClick={() => {
        if (!canCreate) return;
        const draft = newProgramming(crypto.randomUUID(), 'Nueva programación', DateTime.now().setZone(zone).toISODate()!);
        open(draft.id,[...plans,draft]);
      }}><FontAwesomeIcon icon={faPlus} /> Nueva programación</button>
    </div>
    {!canCreate && <p role="status">No hay campeonatos sorteados disponibles para una nueva programación.</p>}
    {canCreate && !plans.length && <p role="status">No hay programaciones guardadas.</p>}
    <ol className="ctq-tournaments-matches">{plans.map(item => {
      const name = programmingLabel(item, draws);
      const rows = matchesForProgramming(draws, item.drawIds);
      return <li key={item.id}><div className="ctq-tournaments-bar">
        <div className="ctq-tournaments-summary"><strong>{name}</strong>
          <p>{dateLabel(item.from)} al {dateLabel(item.to)} · {rows.filter(row => !row.score && !item.assignments[row.id]).length} por programar
            <span className="ctq-tournaments-status">{item.confirmed ? 'Confirmada' : 'Borrador'}</span></p>
        </div>
        <button type="button" className="ap-icon" disabled={persisting} title="Abrir programación" aria-label={`Abrir ${name}`} onClick={() => open(item.id)}>
          <FontAwesomeIcon icon={faFolderOpen} />
        </button>
      </div></li>;
    })}</ol>
    </> : <div className="ctq-tournaments-bar ctq-detail-bar">
      <button type="button" className="ap-icon" title="Volver al listado" aria-label="Volver al listado" disabled={persisting || dateSaving} onClick={async () => {
        if (!dirty || await confirmDiscardCategoryChanges('leave','programming')) open('');
      }}>
        <FontAwesomeIcon icon={faArrowLeft} />
      </button>
      <div className="ctq-tournaments-summary">
        <div className="ctq-detail-title"><h2>{programmingLabel(plan, draws)}</h2><span className="ctq-tournaments-status">{plan.confirmed ? "Confirmada" : "Borrador"}</span></div>
        {dirty && <span role="status">Cambios sin guardar</span>}
      </div>
      {!plan.confirmed && saveDraft}
      {plan.confirmed && <button type="button" disabled={persisting} onClick={() => void change({confirmed:false})}><FontAwesomeIcon icon={faPen} /> Editar programación</button>}
      {!plan.confirmed && plan.drawIds.length > 0 && <button type="button" title="Eliminar borrador" aria-label="Eliminar borrador" disabled={persisting || busy || dateSaving} onClick={async () => {
        const result = await Swal.fire({ icon: 'warning', title: '¿Eliminar este borrador?',
          text: `${programmingLabel(plan, draws)} (${dateLabel(plan.from)}): al guardar se eliminarán sus turnos del borrador. Los campeonatos, resultados y reservas no cambian.`,
          showCancelButton: true, focusCancel: true, cancelButtonText: 'Cancelar', confirmButtonText: 'Eliminar borrador' });
        if (!result.isConfirmed) return;
        open('', removeProgramming(plans, plan.id).plans);
      }}><FontAwesomeIcon icon={faTrash} /></button>}
    </div>}
    {plan && <>
    {!plan.confirmed && <>
    <fieldset className="ctq-masters-courts ctq-masters-draws" disabled={persisting || busy || dateSaving}>
      <legend>Cuadros sorteados</legend>
      {!draws.length && <span>No hay cuadros sorteados.</span>}
      {draws.map(draw => {
        const checked = plan.drawIds.includes(draw.id);
        if (!checked && (draw.finished || otherProgrammingForDraw(plans, plan.id, draw.id))) return null;
        return <label key={draw.id}><input type="checkbox" checked={checked} onChange={async () => {
          const ids = checked ? plan.drawIds.filter(id => id !== draw.id) : [...plan.drawIds, draw.id];
          try {
            const next = selectProgrammingDraws(plan, draws, ids, plans);
            const count = draw.matches.filter(m => plan.assignments[m.id]).length;
            if (checked && (count || !ids.length) && !(await Swal.fire({
              icon:'warning', title:'¿Quitar ' + draw.label + '?',
              text:(count ? 'Se quitarán sus turnos asignados (' + count + '), incluidos los aceptados. ' : '') +
                (!ids.length ? 'Selecciona otro cuadro antes de guardar. ' : '') + 'El campeonato y sus resultados se conservan.',
              showCancelButton:true, focusCancel:true, cancelButtonText:'Cancelar', confirmButtonText:'Quitar campeonato',
            })).isConfirmed) return;
            await change(next);
          } catch (e) { notify((e as Error).message); }
      }} /> {draw.label}</label>;
      })}
    </fieldset>
    <section className="ctq-masters-availability" aria-label="Disponibilidad de canchas"><h3>Disponibilidad de canchas</h3>
    <div className="ctq-tournaments-fields ctq-masters-dates">
      <label>Desde (oficial)<input type="text" readOnly value={plan.drawIds.length ? dateLabel(plan.from) : 'Selecciona un campeonato'} /></label>
      <label>Hasta (oficial)<input type="text" readOnly value={plan.drawIds.length ? dateLabel(plan.to) : 'Selecciona un campeonato'} /></label>
      <button type="button" onClick={() => refresh(n => n + 1)} disabled={persisting || busy || dateSaving || !plan.from || !plan.to || !plan.drawIds.length}><FontAwesomeIcon icon={faRotateRight} />{busy ? 'Validando…' : 'Validar disponibilidad'}</button>
    </div>
    {draws.filter(draw => plan.drawIds.includes(draw.id)).map(draw => {
      const range = programmingDates(draw);
      return <div className="ctq-tournaments-bar" key={draw.id}>
        <span>{draw.label} · {range ? dateLabel(range.from) + ' — ' + dateLabel(range.to) : 'Fechas oficiales sin definir'}</span>
        {!draw.finished && <button type="button" disabled={persisting || busy || dateSaving} onClick={() => setDateEdit({ id: draw.id, from: range?.from ?? '', to: range?.to ?? '' })}>
          <FontAwesomeIcon icon={faPen} /> Editar fechas oficiales
        </button>}
      </div>;
    })}
    {dateEdit && plan.drawIds.includes(dateEdit.id) && <form className="ctq-tournaments-fields" onSubmit={event => { event.preventDefault(); void saveDates(); }}>
      <label>Inicio oficial<input required type="date" value={dateEdit.from} disabled={persisting || dateSaving} onChange={event => setDateEdit({ ...dateEdit, from: event.target.value })} /></label>
      <label>Término oficial<input required type="date" min={dateEdit.from || today} value={dateEdit.to} disabled={persisting || dateSaving} onChange={event => setDateEdit({ ...dateEdit, to: event.target.value })} /></label>
      <button type="button" disabled={persisting || dateSaving} onClick={() => setDateEdit(null)}>Cancelar</button>
      <button className="ap-primary" type="submit" disabled={persisting || dateSaving || busy}>{dateSaving ? 'Guardando…' : 'Guardar fechas oficiales'}</button>
    </form>}
    {calendarStatus && <p role="status">{calendarStatus}</p>}
    <fieldset className="ctq-masters-courts ctq-masters-choice" disabled={persisting || busy || dateSaving || needsReconcile || !plan.from || !plan.to}>
      <legend>Canchas a utilizar</legend>
      {[...new Set([...courtOptions, ...plan.courts])].map(court => <label key={court}><input type="checkbox" checked={plan.courts.includes(court)}
        onChange={() => void editFilters({ courts: plan.courts.includes(court) ? plan.courts.filter(value => value !== court) : [...plan.courts, court] })} /> {court}</label>)}
    </fieldset>
    <fieldset className="ctq-masters-courts ctq-masters-choice" disabled={persisting || busy || dateSaving || needsReconcile || !plan.from || !plan.to}>
      <legend>Turnos a utilizar</legend>
      {available && !hours.length && <span>No hay horarios disponibles para estas fechas.</span>}
      {hours.map(time => <label key={time}><input type="checkbox" checked={plan.times?.includes(time) ?? false}
        onChange={event => {
          const selectedTimes = plan.times ?? [];
          void editFilters({ times: event.target.checked ? [...selectedTimes, time] : selectedTimes.filter(value => value !== time) });
        }} /> {time.split('-')[0]}</label>)}
    </fieldset>
    </section>
    {needsReconcile && <div role="alert">
      <p>{invalid.length} turnos están fuera de las fechas oficiales. Revisa el período antes de continuar.</p>
      <button type="button" disabled={persisting || dateSaving || !plan.from || !plan.to} onClick={() => void reconcile()}>Revisar y liberar turnos incompatibles</button>
    </div>}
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
        ].filter(Boolean).join(' y ')}. Revisa las fechas oficiales o la disponibilidad.</p>}
    </div>}
    </>}
    <div className="ctq-tournaments-actions">
      <span role="status">{progress.assigned} de {progress.total} programados · {progress.pending} pendientes{progress.playedWithoutTurn > 0 && ' · ' + progress.playedWithoutTurn + ' jugados sin turno'} · {plan.confirmed ? 'Confirmada' : 'Borrador'}</span>
      <div className="ctq-masters-match-actions">
        {!plan.confirmed && <button className={!progress.complete ? 'ap-primary' : undefined} type="button"
          title="Asignar fechas y turnos a los partidos pendientes"
          disabled={persisting || busy || dateSaving || needsReconcile || !turns.length || matches.every(m => m.score || plan.assignments[m.id])}
          onClick={() => void propose(false)}>Asignar partidos pendientes</button>}
        {!plan.confirmed && canRegenerate && <button type="button" disabled={persisting || busy || dateSaving || needsReconcile || !turns.length}
          onClick={() => void propose(true)}><FontAwesomeIcon icon={faRotateRight} /> Regenerar propuesta</button>}
        {!plan.confirmed && <button className={progress.complete ? 'ap-primary' : undefined} type="button"
          disabled={persisting || busy || dateSaving || !!dateEdit || needsReconcile || !canConfirmSchedule(plan,matches,available,occupied)}
          onClick={async () => {
            const result = await Swal.fire({ icon:'question', title:'¿Confirmar programación?',
              text:'Se bloquearán las fechas, canchas y turnos. Podrás volver a editar la programación. No se publicarán reservas.',
              showCancelButton:true, cancelButtonText:'Cancelar', confirmButtonText:'Confirmar programación' });
            if (result.isConfirmed && await save(true)) setPreview('');
          }}>Confirmar programación</button>}
        <button type="button" className={plan.confirmed ? 'ap-primary' : undefined}
          disabled={persisting || !plan.confirmed || needsReconcile} onClick={() => void Swal.fire({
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
        {!plan.confirmed && day && rows.some(m => !m.score) && <button type="button" disabled={persisting || busy || dateSaving || needsReconcile} onClick={() => {
          setMoving(day); setAvailable(null); refresh(n => n+1);
        }}>Reprogramar jornada</button>}
      </h3>
      {moving === day && day && <MoveDialog {...{day, plan, matches, available, occupied, calendarStatus}}
        close={() => setMoving('')} apply={async next => {
          if (await change(next)) {
            setEditing(null); setMoving('');
          }
        }} />}

    <ol className="ctq-tournaments-matches">{rows.map(match => {
      const current = plan.assignments[match.id];
      const dateConflict = current ? officialDateIssue(match, current.date) : null;
      const conflict = dateConflict || (current && !match.score && available ? issue(match, current) : null);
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
          <button type="button" title={match.score ? 'Editar resultado' : 'Ingresar resultado'} aria-label={(match.score ? 'Editar resultado: ' : 'Ingresar resultado: ') + match.label} disabled={persisting} onClick={() => onResult(match)}><FontAwesomeIcon icon={faPen} /></button>
        </div>}
        {!plan.confirmed && !match.score && <div className="ctq-masters-match-actions">
          {current && <button type="button" disabled={persisting || busy || dateSaving || (!!dateConflict && !fixed.has(match.id))} onClick={() => {
            const next = new Set(fixed);
            if (next.has(match.id)) next.delete(match.id); else next.add(match.id);
            void change({ fixedMatchIds: [...next] });
          }}>{fixed.has(match.id) ? 'Quitar aceptación' : 'Aceptar turno'}</button>}
          <button type="button" disabled={persisting || !available || busy || dateSaving || fixed.has(match.id)}
            onClick={() => setEditing(match.id)}>{current ? 'Ajustar turno' : 'Asignar turno'}</button>
        </div>}
        {editing === match.id && <TurnDialog match={match} current={current} from={[plan.from, match.officialDates?.from ?? '', today].sort().at(-1)!} to={match.officialDates?.to ?? plan.to}
          courts={courtOptions} dateIssue={day => roundDateIssue(match, day, matches, plan.assignments)}
          load={async (date, signal) => (await checkDay(match, date, signal)).choices}
          close={() => setEditing(null)} apply={async next => {
            if (savingPlan.current || !available || busy || fixed.has(match.id) || match.score) return 'No se puede modificar este partido.';
            const { free, fresh, choices } = await checkDay(match, next.date);
            setOccupied(fresh);
            setAvailable([...available.filter(t => t.date !== next.date), ...free]);
            if (!choices.some(t => t.time === next.time && t.court === next.court))
              return 'El turno ya no está disponible. Elige otro.';
            const assignments = { ...plan.assignments, [match.id]: next };
            const fixedMatchIds = [...fixed, match.id];
            if (await change({ assignments, fixedMatchIds })) setEditing(null);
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

