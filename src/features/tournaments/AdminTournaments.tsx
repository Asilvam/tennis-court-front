import { participantLabel } from './domain/participantLabel';
import { protectedParticipants, validateResultTarget } from './domain/championshipAdministration';
import { drawChampionship, hasFreePasses, validateDrawRequest } from './domain/championshipDraw';
import { tournamentStatus } from './domain/tournamentStatus';
import TournamentDetailHeader from './components/TournamentDetailHeader';
import TournamentReplacementDialog, { type Replacement } from './components/TournamentReplacementDialog';
import TournamentList from './components/TournamentList';
import TournamentParticipants from './components/TournamentParticipants';
import TournamentCreateForm from './components/TournamentCreateForm';
import PickerField from './components/PickerField';
import ResultDialog from './components/ResultDialog';
import { useEffect, useRef, useState } from 'react';
import { createTournament, deleteTournament, listTournaments } from './services/tournamentApi';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { loadSportState, saveSportState } from './services/sportStateApi';
import Swal from 'sweetalert2';
import { championshipList, matchRoundLabel, resolveMatches, tournamentCategories } from './domain/tournamentDraw';
import type { Player } from './domain/tournamentDraw';
import { scheduleMatches } from './domain/tournamentSchedule';
import MastersSchedule from './components/MastersSchedule';
import type { Draft } from './types';
import { restore, storedDraws, saveDraft, saveDraws } from './services/storage';
import { deleteDrawSchedule, savedTurns, restorePrograms } from './services/programmingStorage';
import TournamentNameDialog from './components/TournamentNameDialog';
import { type TieDecision, championshipFinish, championshipMatches } from './domain/roundRobin';
import TournamentFixture from './components/TournamentFixture';
import '../../styles/AdminMembershipPayments.css';
import '../../styles/Modal.css';
import './styles/AdminTournaments.css';

const blank = (): Player => ({ name: '', category: '' });
const categories = tournamentCategories.map(value => ({ value, label: value }));

export default function AdminTournaments() {
  const creatingRef = useRef(false);
  const [creating, setCreating] = useState(false);
  const savingRef = useRef(false);
  const unavailable = useRef(new Set<string>());
  const catalogAvailable = useRef(false);
  const [saving, setSaving] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [draft, setDraft] = useState(restore);
  const [draws, setDraws] = useState(storedDraws);
  const [showSchedule, setShowSchedule] = useState(false);
  const [origin, setOrigin] = useState<string>();
  const [screen, setScreen] = useState<'list' | 'new' | 'detail'>(() => restore() || storedDraws().length ? 'list' : 'new');
  const [view, setView] = useState<'players' | 'matches'>('players');
  const [replacement, setReplacement] = useState<Replacement | null>(null);
  const [renameTitle, setRenameTitle] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void listTournaments(controller.signal).then(remote => {
      if (controller.signal.aborted) return;
      catalogAvailable.current = true;
      const ids = new Set(remote.map(item => item.id));
      const current = restore();
      const local = [...storedDraws(), ...(current ? [current] : [])];
      const merged = [...new Map(local.filter(item => !ids.has(item.id)).map(item => [item.id ?? 'local', item])).values(), ...remote];
      saveDraws(merged); setDraws(merged);
      const active = current && remote.find(item => item.id === current.id);
      if (active) { saveDraft(active); setDraft(active); }
      setScreen(merged.length ? 'list' : 'new');
    }).catch(() => {
      if (!controller.signal.aborted) void Swal.fire({ icon: 'warning', title: 'Campeonatos', text: 'No se pudo consultar el servidor. Se conservan los borradores locales.' });
    }).finally(() => { if (!controller.signal.aborted) setLoadingCatalog(false); });
    return () => controller.abort();
  }, []);
  const resetForm = (open: boolean) => {
    setReplacement(null); setView('players'); setScreen(open ? 'new' : 'list');
  };
  const save = (next: Draft | null) => {
    saveDraft(next);
    setDraft(next);
  };
  const keep = (current: Draft) => {
    const next = [...draws.filter(item => (item.id ?? 'local') !== (current.id ?? 'local')), current];
    saveDraws(next);
    setDraws(next);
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
    setCreating(true);
    try {
      const created = await createTournament(next);
      if (draft) keep(draft);
      save(created);
      try {
        const state = await saveSportState(created.id!, 0, created);
        save({ ...created, sportRevision: state.revision });
      } catch {
        try {
          const state = await loadSportState(created.id!);
          if (state.data) save({ ...created, ...state.data, sportRevision: state.revision });
          else throw new Error('Inicialización pendiente');
        } catch {
          unavailable.current.add(created.id!);
          void Swal.fire({ icon: 'warning', title: 'Campeonato creado', text: 'La configuración se guardó en el servidor, pero no se pudo confirmar el estado deportivo inicial. El borrador local se conserva.', confirmButtonText: 'Aceptar' });
        }
      }
      setView('players'); setScreen('detail');
    } catch (cause) {
      action(() => { throw cause; });
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };
  const slotName = (index: number) => participantLabel(draft, index);
  const matches = draft ? championshipMatches(draft) : [];
  const results = draft?.results ?? {};
  const resolved = draft ? resolveMatches(matches, draft.slots, results) : [];
  const played = draft ? protectedParticipants(draft) : new Set<number | null | undefined>();
  const [editor, edit] = useState<{ item: Draft; id: number; game: number } | null>(null);
  const championships = championshipList(draws, draft);
  const [finishedTab, setFinishedTab] = useState(false);
  const catalog = championships.map(item => ({ item, finish: championshipFinish(item) }));
  const finished = draft && championshipFinish(draft);
  const scheduleDraws = catalog.filter(({item}) => item.drawn).map(({item,finish}) => ({
    id: item.id ?? 'local', label: item.title, matches: scheduleMatches(item), finished: !!finish,
  }));
  const plans = restorePrograms(scheduleDraws).plans;
  const statusCatalog = catalog.map(row => ({ ...row, status: tournamentStatus(row.item, plans) }));
  const persistChampionship = (next: Draft) => {
    if (savingRef.current || creatingRef.current) return;
    const apply = (value: Draft) => {
      if (draft && (draft.id ?? 'local') === (value.id ?? 'local')) save(value);
      else keep(value);
    };
    if (!next.id || !/^[a-f0-9]{24}$/i.test(next.id)) { apply(next); return; }
    if (!catalogAvailable.current || unavailable.current.has(next.id) || next.sportRevision === undefined) {
      void Swal.fire({ icon: 'warning', title: 'Estado deportivo pendiente', text: 'Debes recuperar el estado del servidor antes de modificar este campeonato.' });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    void saveSportState(next.id, next.sportRevision, next).then(state => {
      apply({ ...next, sportRevision: state.revision });
    }).catch(async () => {
      try {
        const state = await loadSportState(next.id!);
        if (!state.data) throw new Error('Estado deportivo no disponible.');
        const confirmed = { ...next, ...state.data, sportRevision: state.revision };
        apply(confirmed);
        await Swal.fire({ icon: 'warning', title: 'Estado actualizado desde el servidor', text: 'No se confirmó el guardado solicitado. Se recuperó la versión vigente de MongoDB. Revisa los cambios antes de volver a editar.' });
      } catch {
        unavailable.current.add(next.id!);
        await Swal.fire({ icon: 'error', title: 'No se pudo recuperar el estado', text: 'Se conserva la última versión local. Vuelve a ingresar al módulo para consultar el servidor antes de editar.' });
      }
    }).finally(() => { savingRef.current = false; setSaving(false); });
  };
  const recordDecision = (item: Draft, decision: TieDecision) => {
    const next = { ...item, decisions:[...(item.decisions ?? []),decision] };
    persistChampionship(next);
  };
  const openResult = async (item: Draft, id: number, game: number) => {
    try { validateResultTarget(item, id, game); } catch (error) { action(() => { throw error; }); return; }
    const drawId = item.id ?? 'local';
    if (!savedTurns(drawId)[`${drawId}:${id}:${game}`]) {
      const { isConfirmed } = await Swal.fire({
        icon: 'warning', title: 'Partido sin turno',
        text: 'No se asignaron lugar ni cancha para este partido.', confirmButtonText: 'Aceptar',
      });
      if (!isConfirmed) return;
    }
    edit({ item, id, game });
  };
  if (loadingCatalog) return <main className="admin-membership-payments ctq-tournaments" aria-busy="true"><LoadingSpinner label="Cargando campeonatos" /></main>;
  if (saving) return <main className="admin-membership-payments ctq-tournaments" aria-busy="true"><LoadingSpinner label="Guardando campeonato" /></main>;
  return <main className="admin-membership-payments ctq-tournaments">
    <header className="ap-header"><h1>Campeonatos CTQ</h1></header>
    <div className="ap-tabs ctq-tournaments-tabs" role="group" aria-label="Administración de campeonatos">
      <button type="button" disabled={creating} aria-pressed={!showSchedule} onClick={() => {
        setShowSchedule(false);
        setReplacement(null); setRenameTitle(false);
        setScreen(championships.length ? 'list' : 'new');
      }}>Campeonatos</button>
      <button type="button" disabled={creating} aria-pressed={showSchedule} onClick={() => { setOrigin(undefined); setShowSchedule(true); }}>Programación</button>
    </div>
    {editor && <ResultDialog {...editor} close={() => edit(null)} commit={next => {
      persistChampionship(next);
      edit(null);
    }} />}
    {showSchedule ? <MastersSchedule key={origin ?? 'catalog'} origin={origin} onResult={match => {
      const item = championships.find(d => (d.id ?? 'local') === match.jornada?.draw);
      if (item && match.matchId) void openResult(item, match.matchId, match.gameIndex ?? 0);
    }} renderFixture={(id, plan) => {
      const item = championships.find(draw => draw.drawn && (draw.id ?? 'local') === id);
      return item && <TournamentFixture key={id} onDecision={decision => recordDecision(item,decision)} onResult={(id, game) => void openResult(item, id, game)} {...item} drawId={id} assignments={plan.assignments} />;
    }} draws={scheduleDraws} /> : <>
    {screen === 'list' ? <TournamentList catalog={statusCatalog} finishedTab={finishedTab} setFinishedTab={setFinishedTab} onNew={() => resetForm(true)} onOpen={item => action(() => {
      if (draft && (draft.id ?? 'local') !== (item.id ?? 'local')) keep(draft);
      save(item); setReplacement(null); setView(item.drawn ? 'matches' : 'players'); setScreen('detail');
    })} /> : screen === 'new' ? <TournamentCreateForm creating={creating} onCreate={next => { void createChampionship(next); }} onCancel={() => resetForm(false)} action={action} /> : draft && <>
      <TournamentDetailHeader draft={draft} matchCount={matches.length} status={tournamentStatus(draft, plans)} finished={!!finished} replacing={!!replacement} onBack={() => { setReplacement(null); setFinishedTab(!!finished); setScreen('list'); }} onRename={() => { if (draft.id && /^[a-f0-9]{24}$/i.test(draft.id)) { void Swal.fire({ icon: 'info', title: 'Edición pendiente', text: 'La edición de configuración del servidor todavía no está habilitada.' }); return; } setRenameTitle(true); }} onSchedule={() => { setOrigin(draft.id ?? 'local'); setShowSchedule(true); }} onDelete={async () => {
          if (savingRef.current || creatingRef.current) return;
          const remote = !!draft.id && /^[a-f0-9]{24}$/i.test(draft.id);
          if (remote && (!catalogAvailable.current || unavailable.current.has(draft.id!))) {
            void Swal.fire({ icon: 'warning', title: 'Servidor no disponible', text: 'Recarga el módulo antes de eliminar.' }); return;
          }
          const { isConfirmed } = await Swal.fire({ icon: 'warning', title: `¿Eliminar ${draft.title}?`, text: remote ? 'Solo se pueden eliminar borradores sin actividad registrada.' : 'Se eliminará el borrador local y su programación.', showCancelButton: true, confirmButtonText: 'Eliminar campeonato', cancelButtonText: 'Cancelar', focusCancel: true });
          if (!isConfirmed || savingRef.current || creatingRef.current) return;
          savingRef.current = true; setSaving(true);
          try {
            if (remote) await deleteTournament(draft.id!);
            const next = draws.filter(item => (item.id ?? 'local') !== (draft.id ?? 'local'));
            deleteDrawSchedule(scheduleDraws, draft.id ?? 'local');
            saveDraws(next); setDraws(next);
            save(null); resetForm(!next.length);
          } catch (cause) {
            action(() => { throw cause; });
          } finally { savingRef.current = false; setSaving(false); }
        }} onDraw={async () => {
          try { validateDrawRequest(draft); } catch (error) { action(() => { throw error; }); return; }
          if (hasFreePasses(draft)) {
            const { isConfirmed } = await Swal.fire({ icon: 'question', title: '¿Sortear con pases libres?', text: 'Los cupos vacíos se convertirán en pases libres.', showCancelButton: true, confirmButtonText: 'Sortear cuadro', cancelButtonText: 'Cancelar' });
            if (!isConfirmed) return;
          }
          action(() => { persistChampionship(drawChampionship(draft)); setView('matches'); });
        }} />
      {!draft.teamFormat && !draft.drawn && !(draft.id && /^[a-f0-9]{24}$/i.test(draft.id)) && <div className="ctq-tournaments-singles-category">
        <PickerField label="Categoría del cuadro" options={categories} value={draft.category ?? ''}
          onChange={category => action(() => save({ ...draft, category }))} />
      </div>}
      <div className="ap-tabs ctq-tournaments-tabs" role="group" aria-label="Vistas del campeonato">
        <button type="button" aria-pressed={view === 'players'} onClick={() => setView('players')}>{draft.teamFormat ? 'Equipos' : draft.doubles ? 'Parejas' : 'Jugadores'}</button>
        <button type="button" aria-pressed={view === 'matches'} onClick={() => setView('matches')}>{draft.drawn ? 'Cuadro' : draft.teamFormat ? 'Series' : 'Partidos'}</button>
      </div>
        {view === 'players' && <TournamentParticipants draft={draft} save={persistChampionship} action={action} played={played} replacing={!!replacement} onRename={(index, player) => { setReplacement({ mode: 'rename', index, player, reason: '' }); }} onReplace={index => { setReplacement({ mode: 'alternate', index, player: blank(), reason: '' }); }} />}
        {view === 'matches' && draft.drawn && <TournamentFixture {...draft} drawId={draft.id ?? 'local'} assignments={savedTurns(draft.id ?? 'local')}
          onDecision={decision => recordDecision(draft,decision)}
          onResult={(id, game) => void openResult(draft, id, game)} />}
        {view === 'matches' && !draft.drawn && <section aria-label="Partidos">
          <ol className="ctq-tournaments-matches">{resolved.map(match => <li key={match.id}>
            <small>{match.group !== undefined ? `Grupo ${match.group + 1} · ` : ''}{matchRoundLabel(draft.format, draft.slots.length, match.round)} · {draft.teamFormat ? 'Serie' : 'Partido'} {match.id}</small>
            <div>{match.slots ? match.slots.map(slotName).join(' vs. ') : match.participants.map((slot, i) =>
              typeof slot === 'number' ? slotName(slot) : slot === null ? 'Pase libre' : `Ganador P${match.winners![i]}`).join(' vs. ')}</div>
            {results[match.id] && <strong>{slotName(results[match.id].winner)} · {results[match.id].score}</strong>}
          </li>)}</ol>
        </section>}
      {renameTitle && <TournamentNameDialog title="Editar nombre del campeonato" initial={draft.title} close={() => setRenameTitle(false)}
        save={title => { save({ ...draft, title }); setRenameTitle(false); }} />}
      {replacement && <TournamentReplacementDialog draft={draft} initial={replacement} played={played} save={persistChampionship} close={() => setReplacement(null)} />}
      {!!draft.changes.length && <section><h3>Reemplazos</h3><ul>{draft.changes.map((change, i) => <li key={i}>
        Cupo {change.slot} · {change.outgoing} → {change.incoming} ({change.kind}) · {change.reason}
      </li>)}</ul></section>}
    </>}
    </>}
  </main>;
}

