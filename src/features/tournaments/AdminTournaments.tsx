import TournamentReplacementDialog, { type Replacement } from './components/TournamentReplacementDialog';
import TournamentList from './components/TournamentList';
import TournamentParticipants from './components/TournamentParticipants';
import TournamentCreateForm from './components/TournamentCreateForm';
import PickerField from './components/PickerField';
import ResultDialog from './components/ResultDialog';
import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faPen, faShuffle, faTrash } from '@fortawesome/free-solid-svg-icons';
import Swal from 'sweetalert2';
import { championshipList, draw, drawDoubles, drawSingles, matchRoundLabel, resolveMatches, tournamentCategories, validateTeams } from './domain/tournamentDraw';
import type { Player } from './domain/tournamentDraw';
import { scheduleMatches } from './domain/tournamentSchedule';
import MastersSchedule from './components/MastersSchedule';
import type { Draft } from './types';
import { restore, storedDraws, saveDraft, saveDraws } from './services/storage';
import { deleteDrawSchedule, savedTurns } from './services/programmingStorage';
import TournamentNameDialog from './components/TournamentNameDialog';
import { type TieDecision, championshipFinish, championshipMatches } from './domain/roundRobin';
import TournamentFixture from './components/TournamentFixture';
import '../../styles/AdminMembershipPayments.css';
import '../../styles/Modal.css';
import './styles/AdminTournaments.css';

const blank = (): Player => ({ name: '', category: '' });
const categories = tournamentCategories.map(value => ({ value, label: value }));

export default function AdminTournaments() {
  const [draft, setDraft] = useState(restore);
  const [draws, setDraws] = useState(storedDraws);
  const [showSchedule, setShowSchedule] = useState(false);
  const [origin, setOrigin] = useState<string>();
  const [screen, setScreen] = useState<'list' | 'new' | 'detail'>(() => restore() || storedDraws().length ? 'list' : 'new');
  const [view, setView] = useState<'players' | 'matches'>('players');
  const [replacement, setReplacement] = useState<Replacement | null>(null);
  const [renameTitle, setRenameTitle] = useState(false);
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
  const slotName = (index: number) => {
    if (!draft) return '';
    if (draft.doubles && !draft.drawn) {
      const names = draft.slots[index].roster?.map(player => player.name.trim()).filter(Boolean);
      if (names?.length) return names.join(' / ');
    }
    if (draft.slots[index].name.trim()) return draft.slots[index].name;
    if (draft.drawn) return 'Pase libre';
    if (draft.format === 'elimination') return `Cupo ${index + 1}`;
    const perGroup = draft.slots.length / draft.groups;
    return `Grupo ${Math.floor(index / perGroup) + 1} · Cupo ${index % perGroup + 1}`;
  };
  const matches = draft ? championshipMatches(draft) : [];
  const results = draft?.results ?? {};
  const resolved = draft ? resolveMatches(matches, draft.slots, results) : [];
  const played = new Set(resolved.filter(match => results[match.id] || Object.keys(draft?.suspended ?? {}).some(k => k.startsWith(match.id + ':'))).flatMap(match => match.participants));
  const [editor, edit] = useState<{ item: Draft; id: number; game: number } | null>(null);
  const championships = championshipList(draws, draft);
  const [finishedTab, setFinishedTab] = useState(false);
  const catalog = championships.map(item => ({ item, finish: championshipFinish(item) }));
  const finished = draft && championshipFinish(draft);
  const scheduleDraws = catalog.filter(({item}) => item.drawn).map(({item,finish}) => ({
    id: item.id ?? 'local', label: item.title, matches: scheduleMatches(item), finished: !!finish,
  }));
  const recordDecision = (item: Draft, decision: TieDecision) => {
    const next = { ...item, decisions:[...(item.decisions ?? []),decision] };
    if (draft && draft.id === item.id) save(next);
    else keep(next);
  };
  const openResult = async (item: Draft, id: number, game: number) => {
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
  return <main className="admin-membership-payments ctq-tournaments">
    <header className="ap-header"><h1>Campeonatos CTQ</h1></header>
    <div className="ap-tabs ctq-tournaments-tabs" role="group" aria-label="Administración de campeonatos">
      <button type="button" aria-pressed={!showSchedule} onClick={() => {
        setShowSchedule(false);
        setScreen(championships.length ? 'list' : 'new');
      }}>Campeonatos</button>
      <button type="button" aria-pressed={showSchedule} onClick={() => { setOrigin(undefined); setShowSchedule(true); }}>Programación</button>
    </div>
    {editor && <ResultDialog {...editor} close={() => edit(null)} commit={next => {
      if (draft && draft.id === next.id) save(next); else keep(next);
      edit(null);
    }} />}
    {showSchedule ? <MastersSchedule origin={origin} onResult={match => {
      const item = championships.find(d => (d.id ?? 'local') === match.jornada?.draw);
      if (item && match.matchId) void openResult(item, match.matchId, match.gameIndex ?? 0);
    }} renderFixture={(id, plan) => {
      const item = championships.find(draw => draw.drawn && (draw.id ?? 'local') === id);
      return item && <TournamentFixture key={id} onDecision={decision => recordDecision(item,decision)} onResult={(id, game) => void openResult(item, id, game)} {...item} drawId={id} assignments={plan.assignments} />;
    }} draws={scheduleDraws} /> : <>
    {screen === 'list' ? <TournamentList catalog={catalog} finishedTab={finishedTab} setFinishedTab={setFinishedTab} onNew={() => resetForm(true)} onOpen={item => action(() => {
      if (draft && (draft.id ?? 'local') !== (item.id ?? 'local')) keep(draft);
      save(item); setReplacement(null); setView(item.drawn ? 'matches' : 'players'); setScreen('detail');
    })} /> : screen === 'new' ? <TournamentCreateForm onCreate={next => { if (draft) keep(draft); save(next); setScreen('detail'); }} onCancel={() => resetForm(false)} action={action} /> : draft && <>
      <div className="ctq-tournaments-bar ctq-detail-bar">
        <button type="button" className="ap-icon" title="Volver al listado" aria-label="Volver al listado" onClick={() => { setReplacement(null); setFinishedTab(!!finished); setScreen('list'); }}>
          <FontAwesomeIcon icon={faArrowLeft} />
        </button>
        <div className="ctq-tournaments-summary"><div className="ctq-detail-title"><h2>{draft.title}</h2><button type="button" aria-label="Editar nombre del campeonato" title="Editar nombre" onClick={() => setRenameTitle(true)}><FontAwesomeIcon icon={faPen} /></button></div><p>{draft.format === 'rr' ? 'Todos contra todos' : 'Eliminación simple'} · {matches.length} {draft.teamFormat ? 'series' : 'partidos'}{draft.category ? ` · Categoría ${draft.category}` : ''} <span className="ctq-tournaments-status">{finished ? 'Finalizado' : draft.drawn ? 'Sorteado' : 'Borrador'}</span></p></div>
        <button type="button" onClick={async () => {
          const { isConfirmed } = await Swal.fire({ icon: 'warning', title: `¿Eliminar ${draft.title}?`, text: 'Se eliminarán sus inscritos, cuadro, resultados y programación. Si comparte programación, se conservarán los partidos y turnos de los demás campeonatos.', showCancelButton: true, confirmButtonText: 'Eliminar campeonato', cancelButtonText: 'Cancelar', focusCancel: true });
          if (isConfirmed) action(() => {
            const next = draws.filter(item => (item.id ?? 'local') !== (draft.id ?? 'local'));
            deleteDrawSchedule(scheduleDraws, draft.id ?? 'local');
            saveDraws(next); setDraws(next);
            save(null); resetForm(!next.length);
          });
        }}><FontAwesomeIcon icon={faTrash} /> Eliminar</button>
        {draft.drawn && !finished && <button type="button" className="ap-primary" onClick={() => {
          setOrigin(draft.id ?? 'local'); setShowSchedule(true);
        }}>Programar campeonato</button>}
        {!draft.drawn && <button className="ap-primary" disabled={!!replacement} type="button" onClick={async () => {
          if (draft.format === 'elimination' && draft.slots.some(p => !p.name.trim())) {
            const { isConfirmed } = await Swal.fire({ icon: 'question', title: '¿Sortear con pases libres?', text: 'Los cupos vacíos se convertirán en pases libres.', showCancelButton: true, confirmButtonText: 'Sortear cuadro', cancelButtonText: 'Cancelar' });
            if (!isConfirmed) return;
          }
          action(() => {
            if (draft.teamFormat) validateTeams(draft.slots, draft.teamFormat);
            const registered = draft.slots.map((player, registrationOrder) => ({ ...player, registrationOrder }));
            const slots = draft.teamFormat ? draw(draft.format, registered, draft.groups)
              : draft.doubles ? drawDoubles(draft.format, registered, draft.groups, draft.category ?? '')
                : drawSingles(draft.format, registered, draft.groups, draft.category ?? '');
            save({ ...draft, slots, drawn: true }); setView('matches');
          });
        }}><FontAwesomeIcon icon={faShuffle} /> Sortear cuadro</button>}
      </div>
      {!draft.teamFormat && !draft.drawn && <div className="ctq-tournaments-singles-category">
        <PickerField label="Categoría del cuadro" options={categories} value={draft.category ?? ''}
          onChange={category => action(() => save({ ...draft, category }))} />
      </div>}
      <div className="ap-tabs ctq-tournaments-tabs" role="group" aria-label="Vistas del campeonato">
        <button type="button" aria-pressed={view === 'players'} onClick={() => setView('players')}>{draft.teamFormat ? 'Equipos' : draft.doubles ? 'Parejas' : 'Jugadores'}</button>
        <button type="button" aria-pressed={view === 'matches'} onClick={() => setView('matches')}>{draft.drawn ? 'Cuadro' : draft.teamFormat ? 'Series' : 'Partidos'}</button>
      </div>
        {view === 'players' && <TournamentParticipants draft={draft} save={save} action={action} played={played} replacing={!!replacement} onRename={(index, player) => { setReplacement({ mode: 'rename', index, player, reason: '' }); }} onReplace={index => { setReplacement({ mode: 'alternate', index, player: blank(), reason: '' }); }} />}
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
      {replacement && <TournamentReplacementDialog draft={draft} initial={replacement} played={played} save={save} close={() => setReplacement(null)} />}
      {!!draft.changes.length && <section><h3>Reemplazos</h3><ul>{draft.changes.map((change, i) => <li key={i}>
        Cupo {change.slot} · {change.outgoing} → {change.incoming} ({change.kind}) · {change.reason}
      </li>)}</ul></section>}
    </>}
    </>}
  </main>;
}

