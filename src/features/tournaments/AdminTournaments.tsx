import TournamentSportRoster from './components/TournamentSportRoster';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPen, faTrash, faChartPie, faCalendarDays, faTrophy, faGear, faClipboardList, faCreditCard, faUsers, faDiagramProject } from '@fortawesome/free-solid-svg-icons';
import TournamentPosterEditor from './components/TournamentPosterEditor';
import { uploadTournamentPoster } from './services/tournamentApi';
import EnrollmentPaymentDialog from './components/EnrollmentPaymentDialog';
import AdminEnrollmentDialog, { registrationAvailable } from './components/AdminEnrollmentDialog';
import { DateTime } from 'luxon';
import { participantLabel } from './domain/participantLabel';
import { protectedParticipants, validateResultTarget } from './domain/championshipAdministration';
import { drawChampionship, hasFreePasses, validateDrawRequest } from './domain/championshipDraw';
import { adminPaymentStatus } from './domain/adminPaymentStatus';
import { registrationDateLabel } from './domain/registrationDates';
import { configurationErrors } from './domain/tournamentValidation';
import { tournamentStatus } from './domain/tournamentStatus';
import TournamentNameDialog from './components/TournamentNameDialog';
import TournamentDetailHeader from './components/TournamentDetailHeader';
import TournamentReplacementDialog, { type Replacement } from './components/TournamentReplacementDialog';
import TournamentList from './components/TournamentList';
import { positionsFromRoster } from './domain/sportConfiguration';
import FinalizedRoster from './components/FinalizedRoster';
import TournamentParticipants from './components/TournamentParticipants';
import TournamentCreateForm from './components/TournamentCreateForm';
import ResultDialog from './components/ResultDialog';
import { useEffect, useRef, useState } from 'react';
import { loadClubRanking, findClubRanking, type ClubRanking, cancelAdminEnrollment, publishTournament, updateTournament, createTournament, deleteTournament, validateTournamentDeletion, listTournaments, renameTournament, updateTournamentDates, closeRegistration, finalizeParticipants, listAdminEnrollments, type AdminEnrollment } from './services/tournamentApi';
import TournamentLoadingModal from './components/TournamentLoadingModal';
import { loadSportState, saveSportState, sportData } from './services/sportStateApi';
import Swal from 'sweetalert2';
import { championshipList, matchRoundLabel, resolveMatches } from './domain/tournamentDraw';
import type { Player } from './domain/tournamentDraw';
import { scheduleMatches } from './domain/tournamentSchedule';
import MastersSchedule from './components/MastersSchedule';
import type { Draft } from './types';
import { restorePrograms } from './services/programmingStorage';
import { loadProgrammingCatalog, saveProgrammingCatalog, type ProgrammingCatalog } from './services/programmingApi';
import { hasProgrammingChanges, synchronizeProgrammingDates, turnsForDraw, type Programming } from './domain/mastersSchedule';
import { useUnsavedEditorChanges } from '../../hooks/useUnsavedCategoryChanges';
import { confirmDiscardCategoryChanges } from '../../utils/categoryConfirmation';
import { type TieDecision, championshipFinish, championshipMatches } from './domain/roundRobin';
import TournamentFixture from './components/TournamentFixture';
import '../../styles/AdminMembershipPayments.css';
import '../../styles/Modal.css';
import './styles/AdminTournaments.css';

const displayDate = (value?: string) => {
  const date = DateTime.fromISO(value?.slice(0, 10) ?? '', { zone: 'America/Santiago', locale: 'es-CL' });
  return date.isValid ? date.toFormat('dd-MM-yyyy') : 'Sin definir';
};
const blank = (): Player => ({ name: '', category: '' });

export default function AdminTournaments() {
  const creatingRef = useRef(false);
  const [editingConfig, setEditingConfig] = useState(false);
  const [configChanged, setConfigChanged] = useState(false);
  const [configVersion, setConfigVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  const savingRef = useRef(false);
  const unavailable = useRef(new Set<string>());
  const catalogAvailable = useRef(false);
  const [saving, setSaving] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('Guardando campeonato…');
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [programming, setProgramming] = useState<ProgrammingCatalog | null>(null);
  const [programRetry, retryProgramming] = useState(0);
  const [programError, setProgramError] = useState('');
  const [programLoading, setProgramLoading] = useState(true);
  const [ignoreLegacy, setIgnoreLegacy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setProgramLoading(true); setProgramError('');
    void loadProgrammingCatalog(controller.signal).then(remote => {
      if (!controller.signal.aborted) setProgramming(remote);
    }).catch(() => {
      if (!controller.signal.aborted) { setProgramming(null); setProgramError('No se pudo consultar la programación de MongoDB.'); }
    }).finally(() => { if (!controller.signal.aborted) setProgramLoading(false); });
    return () => controller.abort();
  }, [programRetry]);
  const [registrationSummary, setRegistrationSummary] = useState<{ id: string; confirmed: number; pending: number; waiting: number; available: number } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [participantEdit, setParticipantEdit] = useState<Draft | null>(null);
  const [participantSaving, setParticipantSaving] = useState(false);
  const pending = participantEdit !== null;
  useEffect(() => {
    if (!pending && !configChanged) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending, configChanged]);
  const [draws, setDraws] = useState<Draft[]>([]);
  const [showSchedule, setShowSchedule] = useState(false);
  const [origin, setOrigin] = useState<string>();
  const [screen, setScreen] = useState<'list' | 'new' | 'detail'>('list');
  const [view, setView] = useState<'summary' | 'config' | 'registration' | 'payments' | 'players' | 'matches'>('summary');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [enrollmentRows, setEnrollmentRows] = useState<{ id: string; rows: AdminEnrollment[] } | null>(null);
  const [enrollmentError, setEnrollmentError] = useState(false);
  const [enrollmentLoading, setEnrollmentLoading] = useState(false);
  const [showEnrollment, setShowEnrollment] = useState(false);
  const [paymentEdit, setPaymentEdit] = useState<AdminEnrollment | null>(null);
  const [enrollmentRefresh, setEnrollmentRefresh] = useState(0);
  const enrollmentId = screen === 'detail' && draft?.published ? draft.id : undefined;
  const [clubRanking, setClubRanking] = useState<ClubRanking | null>(null);
  const [rankingFailed, setRankingFailed] = useState(false);
  useEffect(() => {
    setClubRanking(null); setRankingFailed(false);
    if (!enrollmentId) return;
    const controller = new AbortController();
    void loadClubRanking(controller.signal).then(value => { if (!controller.signal.aborted) setClubRanking(value); }).catch(() => { if (!controller.signal.aborted) setRankingFailed(true); });
    return () => controller.abort();
  }, [enrollmentId, enrollmentRefresh]);
  const enrollmentCapacity = draft?.capacity ?? 0;
  const enrollmentClosed = draft?.registrationClosedAt;
  const enrollmentFinalized = draft?.participantsFinalizedAt;
  useEffect(() => {
    setRegistrationSummary(null);
    setEnrollmentRows(null);
    setEnrollmentError(false);
    setEnrollmentLoading(false);
    if (!enrollmentId) return;
    const controller = new AbortController();
    setEnrollmentLoading(true);
    void listAdminEnrollments(enrollmentId, controller.signal).then(rows => {
      if (controller.signal.aborted) return;
      const active = rows.filter(row => row.status === 'ACTIVE');
      const confirmed = active.filter(row => row.payment.status === 'CONFIRMED').length;
      setEnrollmentRows({ id: enrollmentId, rows });
      setRegistrationSummary({ id: enrollmentId, confirmed, pending: active.length - confirmed,
        waiting: rows.filter(row => row.status === 'WAITLISTED').length,
        available: Math.max(0, enrollmentCapacity - active.length) });
    }).catch(() => { if (!controller.signal.aborted) setEnrollmentError(true); })
      .finally(() => { if (!controller.signal.aborted) setEnrollmentLoading(false); });
    return () => controller.abort();
  }, [enrollmentId, enrollmentCapacity, enrollmentClosed, enrollmentFinalized, enrollmentRefresh, view]);
  const [renameTitle, setRenameTitle] = useState(false);
  const [replacement, setReplacement] = useState<Replacement | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void listTournaments(controller.signal).then(remote => {
      if (controller.signal.aborted) return;
      catalogAvailable.current = true;
      setDraws(remote);
      setScreen(remote.length ? 'list' : 'new');
    }).catch(() => {
      if (!controller.signal.aborted) void Swal.fire({ icon: 'warning', title: 'Campeonatos', text: 'No se pudo consultar el servidor. Vuelve a ingresar al módulo.' });
    }).finally(() => { if (!controller.signal.aborted) setLoadingCatalog(false); });
    return () => controller.abort();
  }, []);
  const resetForm = (open: boolean) => {
    setReplacement(null); setView('summary'); setScreen(open ? 'new' : 'list');
  };
  const save = (next: Draft | null) => {
    setDraft(next);
  };
  const keep = (current: Draft) => {
    setDraws(previous => [...previous.filter(item => item.id !== current.id), current]);
  };
  const action = (run: () => void) => {
    try { run(); }
    catch (cause) {
      void Swal.fire({ icon: 'error', title: 'Campeonatos', text: cause instanceof Error ? cause.message : 'No se pudo guardar el borrador.', confirmButtonText: 'Aceptar' });
    }
  };
  const createChampionship = async (next: Draft) => {
    if (creatingRef.current) return;
    if (!catalogAvailable.current) { void Swal.fire({ icon: 'warning', title: 'Servidor no disponible', text: 'Vuelve a ingresar al módulo antes de crear un campeonato.' }); return; }
    creatingRef.current = true;
    setLoadingMessage(editingConfig ? 'Guardando configuración…' : 'Creando campeonato…');
    setCreating(true);
    try {
      const created = await (editingConfig ? updateTournament(next) : createTournament(next));
      setEditingConfig(false);
      keep(created);
      save(created);
      setView('summary'); setScreen('detail');
    } catch (cause) {
      catalogAvailable.current = false;
      setCreating(false);
      await Swal.fire({ icon: 'warning', title: 'Creación no confirmada', text: (cause instanceof Error ? cause.message + ' ' : '') + 'Vuelve a ingresar al módulo para consultar el servidor antes de intentar crear nuevamente.' });
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };
  const slotName = (index: number) => participantLabel(draft, index);
  const matches = draft?.slots.length ? championshipMatches(draft) : [];
  const results = draft?.results ?? {};
  const resolved = draft ? resolveMatches(matches, draft.slots, results) : [];
  const played = draft?.slots.length ? protectedParticipants(draft) : new Set<number | null | undefined>();
  const [editor, edit] = useState<{ item: Draft; id: number; game: number } | null>(null);
  const championships = championshipList(draws, draft);
  const [finishedTab, setFinishedTab] = useState(false);
  const catalog = championships.map(item => ({ item, finish: championshipFinish(item) }));
  const finished = draft && championshipFinish(draft);
  const scheduleDraws = catalog.filter(({item}) => item.drawn).map(({item,finish}) => ({
    id: item.id ?? 'local', label: item.title, matches: scheduleMatches(item), finished: !!finish, startsAt: item.startsAt, endsAt: item.endsAt,
    activityRecorded: [item.results, item.series, item.suspended, item.decisions].some(value => !!value && Object.keys(value).length > 0),
  }));
  const [localPlans, setLocalPlans] = useState<Programming[] | null>(null);
  const serverPlans = (programming?.plans ?? []).map(plan => synchronizeProgrammingDates(plan,scheduleDraws));
  const plans = localPlans ?? serverPlans;
  const dirty = hasProgrammingChanges(localPlans, serverPlans);
  useUnsavedEditorChanges(dirty, showSchedule && saving, 'programming');
  const legacyPlans = programming?.revision === 0 && !loadingCatalog ? restorePrograms(scheduleDraws).plans : [];
  const persistPrograms = async (next: Programming[]) => {
    if (!programming || programLoading || savingRef.current)
      throw Error('La programación no está disponible para guardar.');
    savingRef.current = true;
    setSaving(true); setLoadingMessage('Guardando programación…');
    try {
      const saved = await saveProgrammingCatalog(programming.revision,next);
      setProgramming(saved);
      setLocalPlans(null);
      return saved.plans;
    } finally {
      savingRef.current = false; setSaving(false);
    }
  };
  const statusCatalog = catalog.map(row => ({ ...row, status: tournamentStatus(row.item, plans) }));
  const persistChampionship = async (next: Draft, participants = false, message = 'Guardando campeonato…') => {
    if (savingRef.current || creatingRef.current) return;
    const apply = (value: Draft) => {
      keep(value);
      if (draft?.id === value.id) save(value);
    };
    if (!next.id || !/^[a-f0-9]{24}$/i.test(next.id) || !catalogAvailable.current || unavailable.current.has(next.id) || next.sportRevision === undefined) {
      void Swal.fire({ icon: 'warning', title: 'Estado deportivo pendiente', text: 'Debes recuperar el estado del servidor antes de modificar este campeonato.' });
      return;
    }
    savingRef.current = true;
    setLoadingMessage(participants ? 'Guardando participantes…' : message);
    if (participants) setParticipantSaving(true); else setSaving(true);
    await saveSportState(next.id, next.sportRevision, next).then(state => {
      if (!state.data || state.revision !== next.sportRevision! + 1) throw Error('Guardado no confirmado.');
      apply({ ...next, ...state.data, sportRevision: state.revision });
      if (next.drawn && state.data.drawn) setView('matches');
      if (participants) setParticipantEdit(null);
    }).catch(async () => {
      try {
        const state = await loadSportState(next.id!);
        if (!state.data) throw new Error('Estado deportivo no disponible.');
        const confirmed = { ...next, ...Object.fromEntries(Object.keys(sportData(next)).map(key => [key, undefined])), ...state.data, sportRevision: state.revision } as Draft;
        apply(confirmed);
        if (confirmed.drawn) setView('matches');
        if (participants) setParticipantEdit(null);
        setSaving(false); setParticipantSaving(false);
        await Swal.fire({ icon: 'warning', title: 'Estado actualizado desde el servidor', text: 'No se confirmó el guardado solicitado. Se recuperó la versión vigente de MongoDB. Revisa los cambios antes de volver a editar.' });
      } catch {
        unavailable.current.add(next.id!);
        setSaving(false); setParticipantSaving(false);
        await Swal.fire({ icon: 'error', title: 'No se pudo recuperar el estado', text: 'Se conserva temporalmente la última versión consultada. Vuelve a ingresar al módulo para consultar el servidor antes de editar.' });
      }
    }).finally(() => { savingRef.current = false; setSaving(false); setParticipantSaving(false); });
  };
  const recordDecision = (item: Draft, decision: TieDecision) => {
    const next = { ...item, decisions:[...(item.decisions ?? []),decision] };
    persistChampionship(next);
  };
  const openResult = async (item: Draft, id: number, game: number) => {
    try { validateResultTarget(item, id, game); } catch (error) { action(() => { throw error; }); return; }
    const drawId = item.id ?? 'local';
    if (programming && !turnsForDraw(plans,drawId)[`${drawId}:${id}:${game}`]) {
      const { isConfirmed } = await Swal.fire({
        icon: 'warning', title: 'Partido sin turno',
        text: 'No se asignaron lugar ni cancha para este partido.', confirmButtonText: 'Aceptar',
      });
      if (!isConfirmed) return;
    }
    edit({ item, id, game });
  };
  const publicationErrors = draft ? configurationErrors(draft, true) : [];
  const publishCurrent = async () => {
        if (!draft?.id || savingRef.current) return;
        const errors = configurationErrors(draft, true);
        if (errors.length) { void Swal.fire({ icon: 'warning', title: 'Revisa la configuración', text: errors.join(' ') }); return; }
        if (!catalogAvailable.current || unavailable.current.has(draft.id) || draft.published) return;
        const confirmation = await Swal.fire({ icon: 'question', title: '¿Publicar campeonato?', text: 'El campeonato será visible en el catálogo. Las inscripciones estarán disponibles dentro del período configurado.', showCancelButton: true, confirmButtonText: 'Publicar', cancelButtonText: 'Cancelar' });
        if (!confirmation.isConfirmed || savingRef.current) return;
        savingRef.current = true; setLoadingMessage('Publicando campeonato…'); setSaving(true);
        try { const next = await publishTournament(draft); keep(next); save(next); }
        catch { setSaving(false); void Swal.fire({ icon: 'warning', title: 'Publicación no confirmada', text: 'Vuelve a ingresar al módulo para consultar el estado.' }); }
        finally { savingRef.current = false; setSaving(false); }
      };
  const processing = loadingCatalog || saving || creating || participantSaving;
  const detailVisible = !showSchedule && screen === 'detail' && !!draft;
  const navBlocked = processing || pending || editingConfig;
  const visibleEnrollments = enrollmentRows?.id === draft?.id ? (enrollmentRows?.rows ?? []).filter(row =>
    view !== 'payments' || (paymentFilter === 'all' || adminPaymentStatus(row.payment) === paymentFilter)) : [];
  const openChampionship = (item: Draft) => action(() => {
    save(item); setReplacement(null); setView('summary'); setPaymentFilter('all'); setScreen('detail');
  });
  return <main className="admin-membership-payments ctq-tournaments" aria-busy={processing}>
    <TournamentLoadingModal message={processing ? loadingCatalog ? 'Cargando campeonatos…' : loadingMessage : null} />
    <aside className="ctq-workspace-sidebar" aria-label="Navegación de campeonatos">
      <div className="ctq-workspace-brand"><span aria-hidden="true">CTQ</span><div><strong>Campeonatos</strong><small>Gestión deportiva</small></div></div>
          <div className="ctq-workspace-nav" role="group" aria-label="Administración de campeonatos">
      <button type="button" disabled={saving || creating || pending || participantSaving || editingConfig} aria-pressed={!showSchedule && screen !== 'detail'} onClick={async () => {
        if (dirty && !await confirmDiscardCategoryChanges('leave','programming')) return;
        setLocalPlans(null);
        setShowSchedule(false);
        setEditingConfig(false);
        setReplacement(null);
        setScreen(championships.length ? 'list' : 'new');
      }}><FontAwesomeIcon icon={faTrophy} /> Campeonatos</button>
      <button type="button" disabled={navBlocked} aria-pressed={showSchedule} onClick={() => { if (!showSchedule) { setOrigin(undefined); setShowSchedule(true); } }}><FontAwesomeIcon icon={faCalendarDays} /> Programación</button>
    </div>
      {detailVisible && draft && <>
        <label className="ctq-workspace-selector">Campeonato seleccionado
          <select value={draft.id ?? 'local'} disabled={navBlocked} onChange={event => {
            const item = championships.find(row => (row.id ?? 'local') === event.target.value);
            if (item) openChampionship(item);
          }}>{championships.map(item => <option key={item.id ?? 'local'} value={item.id ?? 'local'}>{item.title}</option>)}</select>
        </label>
      <div className="ctq-workspace-nav" role="group" aria-label="Vistas del campeonato">
        <button type="button" disabled={navBlocked} aria-pressed={view === 'summary'} onClick={() => setView('summary')}><FontAwesomeIcon icon={faChartPie} /> Resumen</button>
        <button type="button" disabled={navBlocked} aria-pressed={view === 'config'} onClick={() => { setView('config'); setEditingConfig(!draft.published && !draft.drawn && !draft.participantsFinalizedAt && !draft.registrationClosedAt && catalogAvailable.current && !!draft.id && !unavailable.current.has(draft.id)); }}><FontAwesomeIcon icon={faGear} /> Configuración</button>
        <button type="button" disabled={navBlocked || !!draft.drawn} aria-pressed={view === 'registration'} onClick={() => setView('registration')}><FontAwesomeIcon icon={faClipboardList} /> Inscripciones</button>
        <button type="button" disabled={navBlocked || !draft.published} aria-pressed={view === 'payments'} onClick={() => { setPaymentFilter('all'); setView('payments'); }}><FontAwesomeIcon icon={faCreditCard} /> Pagos</button>
        <button type="button" disabled={processing || editingConfig} aria-pressed={view === 'players'} onClick={() => setView('players')}><FontAwesomeIcon icon={faUsers} />{draft.modality === 'TEAMS' || draft.teamFormat ? 'Equipos' : draft.modality === 'DOUBLES' || draft.doubles ? 'Parejas' : 'Jugadores'}</button>
        <button type="button" disabled={navBlocked || !draft.slots.length} aria-pressed={view === 'matches'} onClick={() => setView('matches')}><FontAwesomeIcon icon={faDiagramProject} />{draft.drawn ? 'Cuadro y resultados' : draft.teamFormat ? 'Series' : 'Partidos'}</button>
      </div>
      </>}
    </aside>
    <div className={'ctq-workspace-content' + (!showSchedule && (screen === 'list' || screen === 'detail' && ['summary','registration','payments'].includes(view)) ? ' ctq-workspace-light' : '')}>
      <header className="ctq-workspace-heading"><div><p>Administración deportiva</p><h1>{showSchedule ? 'Programación' : screen === 'new' ? 'Nuevo campeonato' : 'Campeonatos CTQ'}</h1></div></header>
    {!showSchedule && !programming && !programLoading && <div role="status" className="ctq-tournaments-bar">
      <span>{programError} Los estados y los turnos de los campeonatos podrían estar incompletos.</span>
      <button type="button" disabled={saving} onClick={() => { setOrigin(undefined); retryProgramming(n=>n+1); }}>Recargar programación</button>
    </div>}
    {editor && <ResultDialog {...editor} turn={turnsForDraw(plans,editor.item.id ?? 'local')[`${editor.item.id ?? 'local'}:${editor.id}:${editor.game}`]} close={() => edit(null)} commit={next => {
      persistChampionship(next, false, 'Guardando resultado…');
      edit(null);
    }} />}
    {!loadingCatalog && (showSchedule ? <>
      {programLoading ? <p role="status">Consultando programación…</p> : !programming ? <div role="alert">
        <p>{programError}</p><button type="button" onClick={() => { setOrigin(undefined); retryProgramming(n => n+1); }}>Recargar programación</button>
      </div> : <>
      {legacyPlans.length > 0 && !ignoreLegacy ? <div className="ctq-tournaments-bar">
        <p>Hay {legacyPlans.length} programaciones guardadas en este navegador. El servidor todavía no tiene programación.</p>
        <button type="button" disabled={saving} onClick={async () => {
          const result = await Swal.fire({icon:'question',title:'¿Guardar la programación local?',text:'Se guardarán los borradores en el servidor. La copia del navegador se conserva; no se crearán reservas reales.',
            showCancelButton:true,confirmButtonText:'Guardar borrador',cancelButtonText:'Cancelar'});
          if (!result.isConfirmed) return;
          try { await persistPrograms(legacyPlans); retryProgramming(n=>n+1); }
          catch (error) { action(() => { throw error; }); }
        }}>Importar borradores locales</button>
        <button type="button" disabled={saving} onClick={() => setIgnoreLegacy(true)}>Continuar sin importar</button>
      </div> : <MastersSchedule key={origin ?? 'catalog'} plans={plans} dirty={dirty} onEdit={setLocalPlans} onSavePlans={persistPrograms} onReload={() => { setOrigin(undefined); retryProgramming(n=>n+1); }} origin={origin} onResult={match => {
      const item = championships.find(d => (d.id ?? 'local') === match.jornada?.draw);
      if (item && match.matchId) void openResult(item, match.matchId, match.gameIndex ?? 0);
    }} renderFixture={(id, plan) => {
      const item = championships.find(draw => draw.drawn && (draw.id ?? 'local') === id);
      return item && <TournamentFixture key={id} onDecision={decision => recordDecision(item,decision)} onResult={(id, game) => void openResult(item, id, game)} {...item} drawId={id} assignments={plan.assignments} />;
    }} draws={scheduleDraws} onChangeDates={async (id, startsAt, endsAt) => {
      const item = championships.find(row => row.id === id);
      if (!item?.id || savingRef.current || !catalogAvailable.current || unavailable.current.has(id))
        throw Error('No se puede editar este campeonato en este momento.');
      savingRef.current = true;
      setLoadingMessage('Guardando fechas oficiales…'); setSaving(true);
      try {
        const dates = await updateTournamentDates(id, { startsAt, endsAt,
          expectedStart: item.startsAt?.slice(0, 10) ?? '', expectedEnd: item.endsAt?.slice(0, 10) ?? '' });
        setDraws(previous => previous.map(row => row.id === id ? { ...row, ...dates } : row));
        setDraft(previous => previous?.id === id ? { ...previous, ...dates } : previous);
        return dates;
      } finally { savingRef.current = false; setSaving(false); }
    }} />}</>}
    </> : <>
    {screen === 'list' ? <TournamentList catalog={statusCatalog} finishedTab={finishedTab} setFinishedTab={setFinishedTab} onNew={() => resetForm(true)} onOpen={openChampionship} /> : screen === 'new' ? <TournamentCreateForm creating={creating} onCreate={next => { void createChampionship(next); }} onCancel={() => resetForm(false)} action={action} /> : draft && <>
      <TournamentDetailHeader deleteBlocked={draft.published && (enrollmentLoading || enrollmentError || !enrollmentRows || enrollmentRows.id !== draft.id || enrollmentRows.rows.some(row => row.status === 'ACTIVE' || row.status === 'WAITLISTED'))} draft={draft} matchCount={matches.length} status={tournamentStatus(draft, plans)} finished={!!finished} replacing={!!replacement} blocked={editingConfig || pending || participantSaving || !catalogAvailable.current || !draft.id || unavailable.current.has(draft.id)} onBack={async () => { if (pending || savingRef.current || creatingRef.current) return; if (configChanged) { const result = await Swal.fire({ icon: 'warning', title: '¿Descartar cambios?', text: 'Los cambios sin guardar se perderán.', showCancelButton: true, confirmButtonText: 'Descartar cambios', cancelButtonText: 'Continuar editando', focusCancel: true }); if (!result.isConfirmed) return; } setEditingConfig(false); setReplacement(null); setFinishedTab(!!finished); setScreen('list'); }} onRename={() => { if (!pending && !savingRef.current && catalogAvailable.current && draft.id && !unavailable.current.has(draft.id)) setRenameTitle(true); }} onSchedule={() => { if (pending || savingRef.current) return; setOrigin(draft.id ?? 'local'); setShowSchedule(true); }} onDelete={async () => {
          if (pending || savingRef.current || creatingRef.current) return;
          if (!draft.id || !catalogAvailable.current || unavailable.current.has(draft.id)) {
            void Swal.fire({ icon: 'warning', title: 'Servidor no disponible', text: 'Recarga el módulo antes de eliminar.' }); return;
          }
          const { isConfirmed } = await Swal.fire({ icon: 'warning', title: `¿Eliminar ${draft.title}?`, text: 'La eliminación es definitiva e incluye las inscripciones canceladas sin historial financiero.', showCancelButton: true, confirmButtonText: 'Eliminar campeonato', cancelButtonText: 'Cancelar', focusCancel: true });
          if (!isConfirmed || savingRef.current || creatingRef.current) return;
          savingRef.current = true; setLoadingMessage('Eliminando campeonato…'); setSaving(true);
          try {
            await validateTournamentDeletion(draft.id!);
            await deleteTournament(draft.id!);
            const next = draws.filter(item => (item.id ?? 'local') !== (draft.id ?? 'local'));
            setDraws(next);
            save(null); resetForm(!next.length);
          } catch (cause) {
            setSaving(false);
            action(() => { throw cause; });
          } finally { savingRef.current = false; setSaving(false); }
        }} onDraw={async () => {
          if (pending || savingRef.current) return;
          try { validateDrawRequest(draft); } catch (error) { action(() => { throw error; }); return; }
          if (hasFreePasses(draft)) {
            const { isConfirmed } = await Swal.fire({ icon: 'question', title: '¿Sortear con BYE?', text: 'Las posiciones vacías se asignarán como BYE.', showCancelButton: true, confirmButtonText: 'Sortear cuadro', cancelButtonText: 'Cancelar' });
            if (!isConfirmed) return;
          }
          action(() => { void persistChampionship(drawChampionship(draft), false, 'Generando cuadro…'); });
        }} />
      {view === 'summary' && <section className="ctq-create-section" aria-label="Resumen del campeonato">
        <h3>Resumen administrativo</h3>
        <dl className="ctq-detail-metrics">
          <div><dt>Capacidad máxima</dt><dd>{draft.capacity ?? '—'}</dd></div>
          <div><dt>Confirmados</dt><dd>{registrationSummary?.id === draft.id ? registrationSummary?.confirmed : '—'}</dd></div>
          <div><dt>Pagos pendientes</dt><dd>{registrationSummary?.id === draft.id ? registrationSummary?.pending : '—'}</dd></div>
          <div><dt>Lista de espera</dt><dd>{registrationSummary?.id === draft.id ? registrationSummary?.waiting : '—'}</dd></div>
        </dl>
        <section className="ctq-detail-info" aria-label="Información del campeonato">
          <h4>Información del campeonato</h4>
          <dl>
            <div><dt>Campeonato</dt><dd>{displayDate(draft.startsAt)} — {displayDate(draft.endsAt)}</dd></div>
            <div><dt>Inscripciones</dt><dd>{registrationDateLabel(draft.registration?.opensAt)} — {registrationDateLabel(draft.registration?.closesAt)}</dd></div>
            <div><dt>Valor por socio</dt><dd>{draft.registration ? new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(draft.registration.memberFee) : 'Sin definir'}</dd></div>
            {draft.visibility === 'PUBLIC' && <div><dt>Valor por externo</dt><dd>{draft.registration ? new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(draft.registration.externalFee) : 'Sin definir'}</dd></div>}
            <div><dt>Medios de pago</dt><dd>{draft.registration?.paymentMethods.map(method => method === 'MERCADO_PAGO' ? 'Mercado Pago' : 'Transferencia bancaria').join(' · ') || 'Sin medios configurados'}</dd></div>
          </dl>
        </section>
        {draft.id && <TournamentPosterEditor key={draft.id} id={draft.id} published={!!draft.published} hasPoster={!!(draft.hasPoster || draft.posterPublicId)} disabled={processing || pending || !catalogAvailable.current || unavailable.current.has(draft.id)} upload={async file=>{
          if(savingRef.current || !draft.id) throw Error('Hay otra operación en curso.');
          savingRef.current=true;setSaving(true);setLoadingMessage('Guardando afiche…');
          try{await uploadTournamentPoster(draft.id,file);const next={...draft,hasPoster:true};keep(next);save(next);}
          finally{savingRef.current=false;setSaving(false);}
        }}/>}
        <div className="ctq-detail-next">
          <div><p>{finished ? 'Campeonato finalizado.' : draft.drawn ? 'Consulta el cuadro y la programación.' : draft.participantsFinalizedAt ? 'Nómina definitiva disponible.' : draft.registrationClosedAt ? 'Resuelve los pagos pendientes antes de finalizar la nómina.' : draft.published ? 'Administra las inscripciones del campeonato.' : publicationErrors.length ? 'Completa la configuración antes de publicar el campeonato.' : 'Configuración completa. Listo para publicar.'}</p>
          {!draft.published && publicationErrors.length > 0 && <ul>{publicationErrors.map(error => <li key={error}>{error}</li>)}</ul>}</div>
          <button type="button" className="ap-primary" disabled={processing || pending || !catalogAvailable.current || !draft.id || unavailable.current.has(draft.id)} onClick={() => {
            if (finished || draft.drawn && tournamentStatus(draft, plans) !== 'Sorteado') setView('matches');
            else if (draft.drawn) { setOrigin(draft.id); setShowSchedule(true); }
            else if (draft.participantsFinalizedAt) setView('players');
            else if (draft.published) setView('registration');
            else if (!publicationErrors.length) void publishCurrent();
            else { setView('config'); setEditingConfig(true); }
          }}>{finished ? 'Consultar resultados' : draft.drawn ? tournamentStatus(draft, plans) === 'Sorteado' ? 'Programar partidos' : 'Consultar cuadro' : draft.participantsFinalizedAt ? 'Configurar cuadro' : draft.registrationClosedAt ? 'Administrar nómina' : draft.published ? 'Administrar inscripciones' : publicationErrors.length ? 'Completar configuración' : 'Publicar campeonato'}</button>
        </div>
      </section>}
      {view === 'config' && !editingConfig && <section className="ctq-create-section" aria-label="Configuración">
        <h3>Configuración del campeonato</h3>
        <dl className="ctq-detail-metrics">
          <div><dt>Inicio</dt><dd>{displayDate(draft.startsAt)}</dd></div>
          <div><dt>Término</dt><dd>{displayDate(draft.endsAt)}</dd></div>
          <div><dt>Valor socio</dt><dd>{draft.registration?.memberFee ?? '—'}</dd></div>
          {draft.visibility === 'PUBLIC' && <div><dt>Valor externo</dt><dd>{draft.registration?.externalFee ?? '—'}</dd></div>}
        </dl>
        {!draft.published && !draft.drawn && !draft.participantsFinalizedAt && <button type="button" className="ap-primary" disabled={pending || saving || !catalogAvailable.current || !draft.id || unavailable.current.has(draft.id)} onClick={() => setEditingConfig(true)}>Editar configuración</button>}
      </section>}
      {view === 'registration' && !draft.published && <section className="ctq-create-section"><h3>Inscripciones</h3><p>Configura las fechas, valores y medios de pago antes de publicar el campeonato.</p></section>}
      {view === 'registration' && !draft.published && !editingConfig && <button type="button" className="ap-primary" disabled={saving || pending || publicationErrors.length > 0 || !catalogAvailable.current} onClick={() => void publishCurrent()}>Publicar campeonato</button>}
      {view === 'config' && editingConfig && <TournamentCreateForm key={`${draft.id}:${configVersion}`} initial={draft} onChanges={setConfigChanged} onCreate={next => void createChampionship(next)} onCancel={() => { setConfigVersion(v => v + 1); setEditingConfig(false); setView('summary'); }} action={action} creating={creating} />}
      {((view === 'registration' && !draft.drawn) || view === 'payments') && draft.published && <section className="ctq-create-section ctq-enrollment-section" aria-label={view === 'payments' ? 'Pagos' : 'Inscripciones'}>
        <h3>{view === 'payments' ? 'Pagos del campeonato' : 'Inscripciones'}</h3>
        <p>Período: {registrationDateLabel(draft.registration?.opensAt)} — {registrationDateLabel(draft.registration?.closesAt)}</p>
        {draft.registrationClosedAt && <p>{draft.participantsFinalizedAt ? 'Nómina definitiva cerrada.' : 'Inscripciones cerradas. Continúa la resolución de pagos y lista de espera.'}</p>}
        {registrationSummary && registrationSummary.id === draft.id && <dl className="ctq-detail-metrics" aria-live="polite"><div><dt>Cupos disponibles</dt><dd>{registrationSummary.available}</dd></div><div><dt>Confirmados</dt><dd>{registrationSummary.confirmed}</dd></div><div><dt>Pagos pendientes</dt><dd>{registrationSummary.pending}</dd></div><div><dt>Lista de espera</dt><dd>{registrationSummary.waiting}</dd></div></dl>}
        <div className="ctq-enrollment-toolbar">
          <h4>{view === 'payments' ? 'Movimientos de inscripción' : 'Listado de inscritos'}</h4>
          {view === 'payments' ? <label className="ctq-payment-filter">Estado <select value={paymentFilter} onChange={e => setPaymentFilter(e.target.value)}><option value="all">Todos</option><option value="PENDING">Pendientes</option><option value="CONFIRMED">Pagados</option><option value="REVIEW_REQUIRED">En revisión</option><option value="REVERSED">Revertidos</option></select></label> : <button className="ap-primary" type="button" disabled={!registrationAvailable(draft) || enrollmentLoading || enrollmentError || enrollmentRows?.id !== draft.id || saving} onClick={() => setShowEnrollment(true)}>Inscribir {draft.teamFormat ? "equipo" : draft.doubles ? "pareja" : "jugador"}</button>}

        </div>
        {enrollmentLoading && <p role="status">Consultando inscripciones…</p>}
        {enrollmentError && <p role="alert">No se pudieron consultar las inscripciones. <button type="button" onClick={() => setEnrollmentRefresh(value => value + 1)}>Reintentar</button></p>}
        {enrollmentRows?.id === draft.id && (visibleEnrollments.length === 0 ? <p className="ctq-enrollment-empty" role="status">{view === 'payments' ? 'No hay pagos para este filtro.' : 'Todavía no hay inscritos.'}</p> :
          <div style={{ overflowX: 'auto' }}><table className="ap-table ctq-enrollment-table"><thead><tr><th>Participantes</th><th>Pago</th><th>Medio de pago</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
            {visibleEnrollments.map(row => <tr key={row._id}><td><div className="ctq-enrollment-person"><span className="ctq-enrollment-avatar" aria-hidden="true">{(row.teamName || row.participants[0]?.name || '?').trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase()}</span><div>{row.teamName ? row.teamName + ' · ' : ''}{row.participants.map(player => player.name).join(', ')}<small>{row.participants.map((player, index) => { const rank = findClubRanking(clubRanking, player); return <span key={index} style={{ display: 'block' }}>{row.participants.length > 1 ? player.name + ' · ' : ''}{player.category ? 'Categoría ' + player.category : 'Sin categoría'}{rank ? ' · Ranking #' + rank.rank : clubRanking ? ' · Sin ranking CTQ' : rankingFailed ? ' · Ranking no disponible' : ''}</span>; })}</small></div></div></td>
              <td><span className={'ctq-enrollment-payment ctq-payment-' + adminPaymentStatus(row.payment).toLowerCase()}>{({ PENDING: 'Pendiente', CONFIRMED: 'Pagado', REVIEW_REQUIRED: 'En revisión', REVERSED: 'Revertido' } as Record<string, string>)[adminPaymentStatus(row.payment)] ?? row.payment.status}</span>{row.payment.method === 'BANK_TRANSFER' && row.payment.bankReference && row.payment.status === 'PENDING' && <small>Transferencia informada</small>}<small className="ctq-enrollment-price">{new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(row.payment.amount)}</small></td>
              <td>{row.payment.method === 'BANK_TRANSFER' ? 'Transferencia' : row.payment.method === 'MERCADO_PAGO' ? 'Mercado Pago' : '—'}</td>
              <td>{{ ACTIVE: 'Activa', WAITLISTED: 'Lista de espera', CANCELLED: 'Cancelada', EXPIRED: 'Expirada' }[row.status]}</td><td><div className="ctq-enrollment-actions"><button className="ctq-enrollment-edit" aria-label="Gestionar pago" title="Gestionar pago" type="button" disabled={enrollmentLoading || saving || !!draft.participantsFinalizedAt || row.status !== 'ACTIVE' || row.payment.amount <= 0 || !['PENDING','CONFIRMED'].includes(row.payment.status)} onClick={() => setPaymentEdit(row)}><FontAwesomeIcon icon={faPen} /></button>{view === 'registration' && <button className="ctq-enrollment-edit ctq-enrollment-cancel" type="button" title="Cancelar inscripción" aria-label={'Cancelar inscripción de ' + row.participants.map(p => p.name).join(', ')} disabled={draft.drawn || enrollmentLoading || saving || pending || !['ACTIVE','WAITLISTED'].includes(row.status)} onClick={async () => {
                if (!draft.id || draft.drawn || savingRef.current || !['ACTIVE','WAITLISTED'].includes(row.status)) return;
                const answer = await Swal.fire({ icon: 'warning', title: '¿Cancelar inscripción?', text: 'Se liberará el cupo si corresponde. No se realizará una devolución automática.' + (draft.participantsFinalizedAt ? ' La nómina definitiva se reabrirá.' : ''), showCancelButton: true, confirmButtonText: 'Cancelar inscripción', cancelButtonText: 'Volver', focusCancel: true });
                if (!answer.isConfirmed || savingRef.current) return;
                savingRef.current = true; setSaving(true); setLoadingMessage('Cancelando inscripción…');
                try {
                  const result = await cancelAdminEnrollment(draft.id, row._id);
                  if (result.reopened || draft.participantsFinalizedAt) {
                    const state = await loadSportState(draft.id);
                    if (!state.data) throw Error('No se pudo recuperar la nómina.');
                    const next = { ...draft, ...state.data, participantsFinalizedAt: undefined, sportRevision: state.revision };
                    keep(next); save(next);
                  }
                } catch (cause) {
                  setSaving(false);
                  unavailable.current.add(draft.id);
                  await Swal.fire({ icon: 'warning', title: 'Revisa la cancelación', text: (cause instanceof Error ? cause.message : 'No se confirmó la operación.') + ' Vuelve a ingresar al módulo para recuperar el estado vigente.' });
                } finally { savingRef.current = false; setSaving(false); setEnrollmentRefresh(value => value + 1); }
              }}><FontAwesomeIcon icon={faTrash} /></button>}</div></td></tr>)}
          </tbody></table></div>)}
        {paymentEdit && draft.id && <EnrollmentPaymentDialog key={paymentEdit._id} tournamentId={draft.id} row={paymentEdit} close={() => setPaymentEdit(null)} saved={() => { setPaymentEdit(null); setEnrollmentRefresh(value => value + 1); }} />}
        {showEnrollment && enrollmentRows && enrollmentRows.id === draft.id && <AdminEnrollmentDialog draft={draft} rows={enrollmentRows.rows} close={() => setShowEnrollment(false)} saved={() => { setShowEnrollment(false); setEnrollmentRefresh(value => value + 1); }} />}
        {view === 'registration' && !draft.participantsFinalizedAt && <button className="ctq-enrollment-close" type="button" disabled={enrollmentLoading || enrollmentError || pending || participantSaving || !draft.id || unavailable.current.has(draft.id)} onClick={async () => {
          if (!draft.id || savingRef.current || !catalogAvailable.current) return;
          savingRef.current = true;
          try {
            if (!draft.registrationClosedAt) {
              const answer = await Swal.fire({ icon: 'warning', title: '¿Cerrar inscripciones?', text: 'No se admitirán nuevas inscripciones. Los pagos pendientes y las promociones de lista de espera continúan.', showCancelButton: true, confirmButtonText: 'Cerrar inscripciones', cancelButtonText: 'Cancelar', focusCancel: true });
              if (!answer.isConfirmed) return;
            }
            setLoadingMessage(draft.registrationClosedAt ? 'Consultando inscripciones…' : 'Cerrando inscripciones…'); setSaving(true);
            const summary = await closeRegistration(draft.id);
            const next = { ...draft, registrationClosedAt: summary.closedAt, registration: draft.registration ? { ...draft.registration, enabled: false } : undefined };
            keep(next); save(next);
            setRegistrationSummary({ id: draft.id, ...summary });
          } catch {
            unavailable.current.add(draft.id);
            setSaving(false);
            await Swal.fire({ icon: 'warning', title: 'Cierre no confirmado', text: 'Vuelve a ingresar al módulo para recuperar el estado del servidor antes de reintentar.' });
          } finally { savingRef.current = false; setSaving(false); }
        }}>{draft.registrationClosedAt ? 'Consultar resumen actualizado' : 'Cerrar inscripciones'}</button>}
        {view === 'registration' && draft.registrationClosedAt && !draft.participantsFinalizedAt && <button type="button" className="ap-primary" disabled={pending || participantSaving || !draft.id || unavailable.current.has(draft.id) || !registrationSummary || registrationSummary.id !== draft.id || registrationSummary.pending > 0 || registrationSummary.confirmed < 2 || (registrationSummary.available > 0 && registrationSummary.waiting > 0)} onClick={async () => {
          if (!draft.id || savingRef.current || !catalogAvailable.current) return;
          savingRef.current = true;
          try {
            const answer = await Swal.fire({ icon: 'warning', title: '¿Cerrar nómina definitiva?', text: 'Se congelarán las inscripciones confirmadas y se detendrán las promociones de lista de espera.', showCancelButton: true, confirmButtonText: 'Cerrar nómina', cancelButtonText: 'Cancelar', focusCancel: true });
            if (!answer.isConfirmed) return;
            setLoadingMessage('Guardando nómina definitiva…'); setSaving(true);
            const result = await finalizeParticipants(draft.id);
            const next = { ...draft, participantsFinalizedAt: result.finalizedAt };
            keep(next); save(next); setRegistrationSummary(null);
          } catch {
            setRegistrationSummary(null);
            setSaving(false);
            await Swal.fire({ icon: 'warning', title: 'Cierre definitivo no confirmado', text: 'Consulta el resumen actualizado. El servidor puede haber rechazado el cierre por cambios en las inscripciones.' });
          } finally { savingRef.current = false; setSaving(false); }
        }}>Cerrar nómina definitiva</button>}
      </section>}


        {view === 'players' && !draft.slots.length && draft.participantsFinalizedAt && draft.id && <FinalizedRoster ranking={clubRanking} rankingFailed={rankingFailed} enrollments={enrollmentRows?.id === draft.id ? enrollmentRows?.rows ?? [] : []} key={draft.id} id={draft.id} modality={draft.modality} format={draft.format} onSave={(rows, groups, qualifiers, bestNext) => action(() => {
          const modality = draft.modality ?? (draft.teamFormat ? 'TEAMS' : draft.doubles ? 'DOUBLES' : 'SINGLES');
          if (modality === 'TEAMS' && !draft.teamFormat) throw Error('Falta recuperar la configuración de series del equipo.');
          const config = positionsFromRoster(rows, modality, draft.category ?? '', draft.format, groups, qualifiers, bestNext, draft.teamFormat?.rosterSize);
          void persistChampionship({ ...draft, groups: config.groups, qualifiers: config.qualifiers, bestNext: config.bestNext, slots: config.slots, doubles: modality === 'DOUBLES', pairNamesInitialized: modality === 'DOUBLES', teamSeedsInitialized: modality === 'TEAMS' });
        })} />}
        {view === 'players' && draft.published && !draft.drawn && !draft.slots.length && !draft.participantsFinalizedAt && <TournamentSportRoster rows={enrollmentRows?.id === draft.id ? enrollmentRows?.rows ?? [] : []} capacity={draft.capacity ?? 0} ranking={clubRanking} rankingFailed={rankingFailed} loading={enrollmentLoading} failed={enrollmentError} finalized={!!draft.participantsFinalizedAt} />}
        {view === 'players' && !!draft.slots.length && <><div className="ctq-participant-save" aria-live="polite">{pending ? <><span>{participantSaving ? 'Guardando participantes…' : 'Cambios sin guardar. Guarda o descarta antes de salir o sortear.'}</span><button type="button" disabled={participantSaving} onClick={() => setParticipantEdit(null)}>Descartar cambios</button><button type="button" className="ap-primary" disabled={participantSaving} onClick={() => { if (participantEdit) void persistChampionship(participantEdit, true); }}>Guardar participantes</button></> : <span>Participantes guardados</span>}</div><fieldset className="ctq-participant-edit" disabled={participantSaving}><TournamentParticipants ranking={clubRanking} enrollments={enrollmentRows?.id === draft.id ? enrollmentRows?.rows ?? [] : []} draft={participantEdit ?? draft} save={next => { if (!savingRef.current) setParticipantEdit(next); }} action={action} played={played} replacing={!!replacement} onRename={(index, player) => { setReplacement({ mode: 'rename', index, player, reason: '' }); }} onReplace={index => { setReplacement({ mode: 'alternate', index, player: blank(), reason: '' }); }} /></fieldset></>}
        {view === 'matches' && draft.drawn && <TournamentFixture {...draft} drawId={draft.id ?? 'local'} assignments={turnsForDraw(plans,draft.id ?? 'local')}
          onDecision={decision => recordDecision(draft,decision)}
          onResult={(id, game) => void openResult(draft, id, game)} />}
        {view === 'matches' && !draft.drawn && <section aria-label="Partidos">
          <ol className="ctq-tournaments-matches">{resolved.map(match => <li key={match.id}>
            <small>{match.group !== undefined ? `Grupo ${match.group + 1} · ` : ''}{matchRoundLabel(draft.format, draft.slots.length, match.round)} · {draft.teamFormat ? 'Serie' : 'Partido'} {match.id}</small>
            <div>{match.slots ? match.slots.map(slotName).join(' vs. ') : match.participants.map((slot, i) =>
              typeof slot === 'number' ? slotName(slot) : slot === null ? 'BYE' : `Ganador P${match.winners![i]}`).join(' vs. ')}</div>
            {results[match.id] && <strong>{slotName(results[match.id].winner)} · {results[match.id].score}</strong>}
          </li>)}</ol>
        </section>}
      {renameTitle && <TournamentNameDialog title="Editar nombre del campeonato" initial={draft.title} preserveCase maxLength={160} close={() => setRenameTitle(false)} save={async title => {
        if (!draft.id || savingRef.current || pending) throw Error('No se puede editar en este momento.');
        savingRef.current = true;
        try {
          const confirmed = await renameTournament(draft.id, title);
          const next = { ...draft, title: confirmed };
          keep(next); save(next); setRenameTitle(false);
        } finally { savingRef.current = false; }
      }} />}
      {replacement && <TournamentReplacementDialog draft={draft} initial={replacement} played={played} save={persistChampionship} close={() => setReplacement(null)} />}
      {view === 'players' && !!draft.changes.length && <section><h3>Reemplazos</h3><ul>{draft.changes.map((change, i) => <li key={i}>
        Cupo {change.slot} · {change.outgoing} → {change.incoming} ({change.kind}) · {change.reason}
      </li>)}</ul></section>}
    </>}
    </>)}
    </div>
  </main>;
}

