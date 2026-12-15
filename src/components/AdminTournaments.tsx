import { formatDisplayName } from '../utils/tournamentDraw';
import { useEffect, useId, useRef, useState } from 'react';
import Select from 'react-select';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faCheck, faFolderOpen, faListOl, faPen, faPlus, faShuffle, faTrash, faUserPen, faXmark } from '@fortawesome/free-solid-svg-icons';
import Swal from 'sweetalert2';
import type { SelectOption } from './AdaptiveSelect';
import { customStyles } from '../utils/customStyles';
import { assignSeed, availableSeeds, championshipList, draw, drawDoubles, drawSingles, entriesInRegistrationOrder, fixture, initialPairs, initialPlayers, initialTeams, matchRoundLabel, renamePlayer, replacePlayer, resolveMatches, saveMatchResult, seedLegacyTeams, seriesGames, seriesResult, tournamentCategories, tournamentDefaults, validateTeams } from '../utils/tournamentDraw';
import type { Format, Player, Replacement, Results, TeamFormat, TeamGame } from '../utils/tournamentDraw';
import { scheduleMatches } from '../utils/tournamentSchedule';
import MastersSchedule from './MastersSchedule';
import { restoreDoublesNames } from '../utils/tournamentDraw';
import { deleteDrawSchedule } from '../utils/programmingStorage';
import TournamentNameDialog from './TournamentNameDialog';
import { invalidateTies, type TieDecision, championshipFinish, championshipMatches, finalPreview, finalsStarted, maxDirect, validateQualifiers } from '../utils/roundRobin';
import { blankScore, evaluateScore, needsTie, partialScore } from '../utils/tennisScore';
import type { ScoreSheet } from '../utils/tennisScore';
import TournamentFixture from './TournamentFixture';
import '../styles/AdminMembershipPayments.css';
import '../styles/Modal.css';
import '../styles/AdminTournaments.css';

type Change = { slot: number; outgoing: string; incoming: string; kind: Replacement; reason: string };
type Draft = {
  id?: string;
  title: string; format: Format; groups: number;
  qualifiers?: number;
  bestNext?: boolean;
  tieOrder?: number[];
  decisions?: TieDecision[];
  slots: Player[]; drawn: boolean; changes: Change[];
  results?: Results;
  teamFormat?: TeamFormat;
  doubles?: boolean;
  pairNamesInitialized?: boolean;
  teamSeedsInitialized?: boolean;
  category?: string;
  series?: Record<number, TeamGame[]>;
  suspended?: Record<string, ScoreSheet>;
};
const storageKey = 'ctq-championship-draft-v1';
const archiveKey = 'ctq-championship-list-v1';
const blank = (): Player => ({ name: '', category: '' });
const categories = tournamentCategories.map(value => ({ value, label: value }));

function PickerField({ label, options, value, defaultValue = '', onChange, name, hideLabel = false }: {
  label: string; options: SelectOption[]; value?: string; defaultValue?: string;
  onChange?: (value: string) => void; name?: string; hideLabel?: boolean;
}) {
  const id = useId();
  const [selection, setSelection] = useState(defaultValue);
  const selected = value ?? selection;
  return <div className="ctq-tournaments-picker">
    {!hideLabel && <label htmlFor={id}>{label}</label>}
    <Select<SelectOption, false> inputId={id} instanceId={id} aria-label={hideLabel ? label : undefined} options={options}
      value={options.find(option => option.value === selected) ?? (selected ? { value: selected, label: selected } : null)}
      onChange={option => { if (option) { setSelection(option.value); onChange?.(option.value); } }}
      placeholder="Seleccionar" noOptionsMessage={() => 'Sin opciones'} classNamePrefix="react-select"
      menuPortalTarget={document.body} menuPosition="fixed" menuPlacement="auto" maxMenuHeight={240} styles={customStyles} />
    {name && <input type="hidden" name={name} value={selected} />}
  </div>;
}

function restore(): Draft | null {
  try {
    const value = localStorage.getItem(storageKey);
    const draft: Draft | null = value ? JSON.parse(value) : null;
    if (draft?.teamFormat && !draft.drawn && !draft.teamSeedsInitialized) {
      return { ...draft, slots: seedLegacyTeams(draft.slots), teamSeedsInitialized: true };
    }
    return draft && restoreDoublesNames(draft);
  } catch { return null; }
}

function storedDraws(): Draft[] {
  try { return (JSON.parse(localStorage.getItem(archiveKey) ?? '[]') as Draft[]).map(restoreDoublesNames); }
  catch { return []; }
}


export default function AdminTournaments() {
  const [draft, setDraft] = useState(restore);
  const [draws, setDraws] = useState(storedDraws);
  const [showSchedule, setShowSchedule] = useState(false);
  const [origin, setOrigin] = useState<string>();
  const [title, setTitle] = useState('');
  const [format, setFormat] = useState(tournamentDefaults.format);
  const [size, setSize] = useState(tournamentDefaults.size);
  const [teamSize, setTeamSize] = useState('');
  const [screen, setScreen] = useState<'list' | 'new' | 'detail'>(() => restore() || storedDraws().length ? 'list' : 'new');
  const [groups, setGroups] = useState(tournamentDefaults.groups);
  const [qualifiers, setQualifiers] = useState<number>();
  const [mode, setMode] = useState<'individual' | 'doubles' | 'teams'>('individual');
  const teams = mode === 'teams';
  const [teamFormat, setTeamFormat] = useState<TeamFormat>({ rosterSize: 4, singles: 2, doubles: 1 });
  const [view, setView] = useState<'players' | 'matches'>('players');
  const [replacement, setReplacement] = useState<{ mode: 'rename' | 'alternate'; index: number; player: Player; reason: string } | null>(null);
  const [replacementError, setReplacementError] = useState('');
  const [renameTitle, setRenameTitle] = useState(false);
  const replacementDialog = useRef<HTMLDialogElement>(null);
  const replacementName = useRef<HTMLInputElement>(null);
  const isReplacing = replacement !== null;
  const isRenaming = replacement?.mode === 'rename';
  useEffect(() => {
    const dialog = replacementDialog.current;
    if (isReplacing && dialog && !dialog.open) {
      dialog.showModal();
      if (isRenaming) replacementName.current?.select();
    }
  }, [isReplacing, isRenaming]);
  const resetForm = (open: boolean) => {
    setQualifiers(undefined);
    setTitle(''); setFormat(tournamentDefaults.format); setSize(tournamentDefaults.size); setTeamSize(''); setGroups(tournamentDefaults.groups); setMode('individual');
    setTeamFormat({ rosterSize: 4, singles: 2, doubles: 1 });
    setReplacement(null); setView('players'); setScreen(open ? 'new' : 'list');
  };
  const save = (next: Draft | null) => {
    if (next) localStorage.setItem(storageKey, JSON.stringify(next));
    else localStorage.removeItem(storageKey);
    setDraft(next);
  };
  const keep = (current: Draft) => {
    const next = [...draws.filter(item => (item.id ?? 'local') !== (current.id ?? 'local')), current];
    localStorage.setItem(archiveKey, JSON.stringify(next));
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
  const update = (index: number, patch: Partial<Player>) => {
    if (draft) action(() => {
      const slots = patch.name !== undefined && !patch.name.trim() ? assignSeed(draft.slots, index) : draft.slots;
      save({ ...draft, slots: slots.map((p, i) => i === index ? { ...p, ...patch } : p) });
    });
  };
  const seedPicker = (index: number, hideLabel = false) => {
    if (!draft) return null;
    const player = draft.slots[index];
    const updateSeed = (seed?: number) => action(() => save({ ...draft, slots: assignSeed(draft.slots, index, seed) }));
    return <div className="ctq-tournaments-seed">
      <PickerField label={hideLabel ? `Cabeza de serie, cupo ${index + 1}` : 'Cabeza de serie'}
        hideLabel={hideLabel} value={String(player.seed ?? 'none')}
        options={[{ value: 'none', label: '—' }, ...availableSeeds(draft.slots, index).map(seed => ({ value: String(seed), label: String(seed) }))]}
        onChange={value => updateSeed(value === 'none' ? undefined : Number(value))} />
      {player.seed !== undefined && <button type="button" className="ctq-tournaments-seed-clear"
        title="Quitar cabeza de serie" aria-label={`Quitar cabeza de serie del cupo ${index + 1}`} onClick={() => updateSeed()}>
        <FontAwesomeIcon icon={faXmark} />
      </button>}
    </div>;
  };
  const matches = draft ? championshipMatches(draft) : [];
  const results = draft?.results ?? {};
  const resolved = draft ? resolveMatches(matches, draft.slots, results) : [];
  const entries = draft ? entriesInRegistrationOrder(draft.slots) : [];
  const played = new Set(resolved.filter(match => results[match.id] || Object.keys(draft?.suspended ?? {}).some(k => k.startsWith(match.id + ':'))).flatMap(match => match.participants));
  const [editor, edit] = useState<{ item: Draft; id: number; game: number } | null>(null);
  const championships = championshipList(draws, draft);
  const [finishedTab, setFinishedTab] = useState(false);
  const catalog = championships.map(item => ({ item, finish: championshipFinish(item) }));
  const finishedCount = catalog.filter(row => row.finish).length;
  const visible = catalog.filter(row => Boolean(row.finish) === finishedTab);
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
    {screen === 'list' ? <section aria-label="Listado de campeonatos">
      <div className="ctq-tournaments-bar">
        <div className="ap-tabs" role="group" aria-label="Estado de campeonatos">
          <button type="button" aria-pressed={!finishedTab} onClick={() => setFinishedTab(false)}>Vigentes ({catalog.length - finishedCount})</button>
          <button type="button" aria-pressed={finishedTab} onClick={() => setFinishedTab(true)}>Finalizados ({finishedCount})</button>
        </div>
        <button type="button" className="ap-primary" onClick={() => resetForm(true)}><FontAwesomeIcon icon={faPlus} /> Nuevo campeonato</button>
      </div>
      {!visible.length && <p>No hay campeonatos {finishedTab ? 'finalizados' : 'vigentes'}.</p>}
      <ol className="ctq-tournaments-matches">{visible.map(({item, finish}) => <li key={item.id ?? 'local'}>
        <div className="ctq-tournaments-bar">
          <div className="ctq-tournaments-summary"><strong>{item.title}</strong>
            <p>{item.teamFormat ? 'Por equipos' : item.doubles ? 'Dobles' : 'Singles'}{item.category ? ` · Categoría ${item.category}` : ''} · {item.format === 'rr' ? 'RR' : 'Eliminación simple'}
              <span className="ctq-tournaments-status">{finish ? 'Finalizado' : item.drawn ? 'Sorteado' : 'Borrador'}</span></p>
            {finish?.map(row => <p key={row.group}>{finish.length > 1 && 'Grupo ' + row.group + ' · '}Campeón: {row.champion} · Subcampeón: {row.runnerUp}{row.score && ' · Final: ' + row.score}</p>)}
          </div>
          <button type="button" className="ap-icon" title="Abrir campeonato" aria-label={`Abrir ${item.title}`} onClick={() => action(() => {
            if (draft && (draft.id ?? 'local') !== (item.id ?? 'local')) keep(draft);
            save(item); setReplacement(null); setView(item.drawn ? 'matches' : 'players'); setScreen('detail');
          })}><FontAwesomeIcon icon={faFolderOpen} /></button>
        </div>
      </li>)}</ol>
    </section> : screen === 'new' ? <form className="ctq-tournaments-create" onSubmit={event => {
      event.preventDefault();
      action(() => {
        const slots = teams ? Number(teamSize) : size;
        fixture(format, slots, groups);
        if (format === 'rr') {
          if (qualifiers === undefined) throw Error('Elige cuántos clasifican por grupo o selecciona «Sin fase final».');
          validateQualifiers(slots, groups, qualifiers);
        }
        if (!title.trim()) throw Error('Ingresa un nombre para el campeonato.');
        const entrants = teams ? initialTeams(slots, teamFormat) : mode === 'doubles' ? initialPairs(slots) : initialPlayers(slots);
        if (draft) keep(draft);
        save({ id: crypto.randomUUID(), title: formatDisplayName(title), format, groups: format === 'rr' ? groups : 1,
          qualifiers: format === 'rr' ? qualifiers : 0,
          bestNext: format === 'rr',
          slots: entrants, drawn: false, changes: [],
          pairNamesInitialized: mode === 'doubles' || undefined,
          teamFormat: teams ? teamFormat : undefined, teamSeedsInitialized: teams || undefined, doubles: mode === 'doubles' || undefined });
        setScreen('detail');
      });
    }}>
      <h2>Nuevo campeonato</h2>
      <div className="ctq-tournaments-fields">
        <label>Campeonato<input required value={title} onBlur={() => setTitle(formatDisplayName(title))} onChange={event => setTitle(event.target.value)} /></label>
        <PickerField label="Modalidad" value={mode}
          options={[{ value: 'individual', label: 'Individual' }, { value: 'doubles', label: 'Dobles' }, { value: 'teams', label: 'Por equipos' }]}
          onChange={value => { setMode(value as typeof mode); setQualifiers(undefined); }} />
        <PickerField label="Formato" value={format} onChange={value => setFormat(value as Format)}
          options={[{ value: 'rr', label: 'Todos contra todos (RR)' }, { value: 'elimination', label: 'Eliminación simple' }]} />
        <label>{teams ? 'Cantidad de equipos' : mode === 'doubles' ? 'Cantidad de parejas' : 'Cupos'}<input type="number" min="2" max="64" required value={teams ? teamSize : size}
          onChange={event => {
            if (teams) setTeamSize(event.target.value);
            else setSize(Number(event.target.value));
            setQualifiers(undefined);
          }} /></label>
        {format === 'rr' && <label>Grupos<input type="number" min="1" max="32" required value={groups} onChange={event => { setGroups(Number(event.target.value)); setQualifiers(undefined); }} /></label>}
        {format === 'rr' && <PickerField label="Clasificados por grupo" value={qualifiers === undefined ? '' : String(qualifiers)}
          onChange={value => setQualifiers(Number(value))}
          options={[{ value: '0', label: 'Sin fase final' }, ...Array.from({ length: maxDirect(teams ? Number(teamSize) : size, groups) },
            (_,i) => ({ value: String(i+1), label: String(i+1) })).filter(o => Number(o.value)*groups >= 2)]} />}
      </div>
      {format === 'rr' && qualifiers !== undefined && <p role="status">{finalPreview(groups, qualifiers, true)}</p>}
      {teams && <div className="ctq-tournaments-fields ctq-tournaments-team-settings">
        <label>Jugadores por equipo<input type="number" min="2" max="16" required value={teamFormat.rosterSize}
          onChange={event => setTeamFormat({ ...teamFormat, rosterSize: Number(event.target.value) })} /></label>
        <label>Singles por serie<input type="number" min="0" max="9" required value={teamFormat.singles}
          onChange={event => setTeamFormat({ ...teamFormat, singles: Number(event.target.value) })} /></label>
        <label>Dobles por serie<input type="number" min="0" max="9" required value={teamFormat.doubles}
          onChange={event => setTeamFormat({ ...teamFormat, doubles: Number(event.target.value) })} /></label>
      </div>}
      <div className="ctq-tournaments-actions">
        <button type="button" onClick={() => resetForm(false)}>Cancelar</button>
        <button className="ap-primary" type="submit"><FontAwesomeIcon icon={faCheck} /> Generar cuadro vacío</button>
      </div>
    </form> : draft && <>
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
            localStorage.setItem(archiveKey, JSON.stringify(next)); setDraws(next);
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
        {view === 'players' && draft.teamFormat && <section aria-label="Equipos">
          {entries.map(({ player: team, index }) => <details className="ctq-tournaments-team" key={index}>
            <summary>{slotName(index)} <small>{team.roster?.filter(member => member.name.trim() && member.category.trim()).length ?? 0}/{draft.teamFormat!.rosterSize}{team.seed ? ` · Cabeza de serie ${team.seed}` : ''}</small></summary>
            {!draft.drawn && <div className="ctq-tournaments-fields ctq-tournaments-team-settings">
              <label>Equipo<input value={team.name} onBlur={event => update(index, { name: formatDisplayName(event.target.value) })} onChange={event => update(index, { name: event.target.value })} /></label>
              {seedPicker(index)}
            </div>}
            {team.roster?.map((member, memberIndex) => <div className="ctq-tournaments-fields ctq-tournaments-team-settings" key={memberIndex}>
              <label>Jugador {memberIndex + 1}<input readOnly={draft.drawn} value={member.name} onBlur={event => update(index, {
                roster: team.roster!.map((person, i) => i === memberIndex ? { ...person, name: formatDisplayName(event.target.value) } : person),
              })} onChange={event => update(index, {
                roster: team.roster!.map((person, i) => i === memberIndex ? { ...person, name: event.target.value } : person),
              })} /></label>
              {draft.drawn ? <label>Categoría<input readOnly value={member.category} /></label>
                : <PickerField label="Categoría" options={categories} value={member.category} onChange={category => update(index, {
                  roster: team.roster!.map((person, i) => i === memberIndex ? { ...person, category } : person),
                })} />}
            </div>)}
          </details>)}
        </section>}
        {view === 'players' && draft.doubles && <section aria-label="Parejas">
          <div className="ctq-tournaments-player ctq-tournaments-columns ctq-pair-row" aria-hidden="true">
            <span>N.º</span><div className="ctq-pair-names"><span>Jugador 1</span><span>Jugador 2</span></div><span>Cabeza de serie</span>
          </div>
          {entries.map(({ player: pair, index }, row) => <div className="ctq-tournaments-player ctq-pair-row" key={index}>
            <span>{row + 1}</span>
            <div className="ctq-pair-names">
              {pair.roster?.map((player, i) => {
                const setName = (name: string) => update(index, {
                  roster: pair.roster!.map((member, j) => i === j ? { ...member, name } : member),
                });
                return draft.drawn ? <strong key={i}>{player.name}</strong> :
                  <input key={i} aria-label={`Jugador ${i + 1}, pareja ${row + 1}`}
                    placeholder="Nombre" value={player.name}
                    onFocus={event => event.currentTarget.select()}
                    onBlur={event => setName(formatDisplayName(event.target.value))}
                    onChange={event => setName(event.target.value)} />;
              })}
            </div>
            {draft.drawn ? <span>{pair.seed ?? '—'}</span> : seedPicker(index, true)}
          </div>)}
        </section>}
        {view === 'players' && !draft.teamFormat && !draft.doubles && <section aria-label="Jugadores">
          <div className={`ctq-tournaments-player ctq-tournaments-columns ${draft.drawn ? 'is-drawn' : ''}`} aria-hidden="true">
            <span>N.º</span><span>Jugador</span>{!draft.drawn && <span>Cabeza de serie</span>}
          </div>
          {entries.map(({ player, index }, row) => <div key={index} className={`ctq-tournaments-player ${draft.drawn ? 'is-drawn' : ''}`}>
            <span>{row + 1}</span>
            {draft.drawn ? <div><strong>{slotName(index)}</strong>{player.seed && <><br /><small>Cabeza de serie {player.seed}</small></>}</div> : <>
              <input aria-label={`Nombre, cupo ${index + 1}`} placeholder="Nombre" value={player.name} onBlur={event => update(index, { name: formatDisplayName(event.target.value) })} onChange={event => update(index, { name: event.target.value })} />
              {seedPicker(index, true)}
            </>}
            {draft.drawn && player.name && <div className="ctq-tournaments-player-actions">
              <button type="button" className="ap-icon" title="Editar nombre" aria-label={`Editar nombre de ${player.name}`} disabled={!!replacement}
                onClick={() => { setReplacementError(''); setReplacement({ mode: 'rename', index, player, reason: '' }); }}>
                <FontAwesomeIcon icon={faPen} />
              </button>
              <button type="button" className="ap-icon" title={played.has(index) ? 'El jugador ya disputó un partido' : 'Reemplazar jugador'} aria-label={`Reemplazar a ${player.name}`} disabled={!!replacement || played.has(index)}
                onClick={() => { setReplacementError(''); setReplacement({ mode: 'alternate', index, player: blank(), reason: '' }); }}>
                <FontAwesomeIcon icon={faUserPen} />
              </button>
            </div>}
          </div>)}
        </section>}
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
      {replacement?.mode === 'rename' && <TournamentNameDialog title="Editar nombre del jugador" initial={draft.slots[replacement.index].name}
        close={() => setReplacement(null)} save={name => {
          save({ ...draft, slots: renamePlayer(draft.slots, replacement.index, name) }); setReplacement(null);
        }} />}
      {replacement && !isRenaming && <dialog ref={replacementDialog} className="modal-container ctq-tournaments-replacement" aria-labelledby="ctq-replacement-title"
        onClose={() => setReplacement(null)}>
      <form onSubmit={event => {
        event.preventDefault();
        try {
          const { index, player, reason } = replacement;
          const kind = 'Alterno';
          if (!reason.trim()) throw Error('Indica el motivo del reemplazo.');
          const slots = replacePlayer(draft.slots, index, { ...player, name: formatDisplayName(player.name), category: draft.category ?? draft.slots[index].category }, kind, false, played.has(index));
          save({ ...draft, slots, changes: [...draft.changes, { slot: index + 1, kind, outgoing: draft.slots[index].name, incoming: slots[index].name, reason: reason.trim() }] });
          replacementDialog.current?.close();
        } catch (error) {
          setReplacementError(error instanceof Error ? error.message : 'No se pudo guardar el reemplazo.');
        }
      }}>
        <header className="modal-header-modern">
          <div className="header-title"><FontAwesomeIcon icon={faUserPen} />
            <h3 id="ctq-replacement-title">Reemplazar a {draft.slots[replacement.index].name}</h3>
          </div>
          <button type="button" className="close-button" aria-label="Cerrar" onClick={() => replacementDialog.current?.close()}><FontAwesomeIcon icon={faXmark} /></button>
        </header>
        <div className="modal-body-modern ctq-tournaments-fields">
          <label>Nombre<input ref={replacementName} autoFocus required value={replacement.player.name} onChange={event => setReplacement({ ...replacement, player: { ...replacement.player, name: event.target.value } })} /></label>
          {replacement.mode === 'alternate' && <label>Motivo<input required value={replacement.reason} onChange={event => setReplacement({ ...replacement, reason: event.target.value })} /></label>}
          {replacementError && <p role="alert">{replacementError}</p>}
        </div>
        <div className="modal-footer-modern">
          <button type="button" onClick={() => replacementDialog.current?.close()}>Cancelar</button>
          <button type="submit" className="ap-primary"><FontAwesomeIcon icon={faCheck} /> Confirmar reemplazo</button>
        </div>
      </form></dialog>}
      {!!draft.changes.length && <section><h3>Reemplazos</h3><ul>{draft.changes.map((change, i) => <li key={i}>
        Cupo {change.slot} · {change.outgoing} → {change.incoming} ({change.kind}) · {change.reason}
      </li>)}</ul></section>}
    </>}
    </>}
  </main>;
}

function savedTurns(id: string) {
  try {
    const { plans } = JSON.parse(localStorage.getItem('ctq-programming-v1') ?? '{}');
    return plans?.find((plan: { drawIds: string[] }) => plan.drawIds.includes(id))?.assignments ?? {};
  } catch { return {}; }
}

function ResultDialog({ item: draft, id, game: gameIndex, close, commit }: {
  item: Draft; id: number; game: number; close: () => void; commit: (next: Draft) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const [error, setError] = useState('');
  const matches = championshipMatches(draft);
  const results = draft.results ?? {};
  const match = resolveMatches(matches, draft.slots, results).find(m => m.id === id)!;
  const existing = draft.teamFormat ? draft.series?.[id]?.[gameIndex] : results[id];
  const key = id + ':' + gameIndex;
  const [sheet, setSheet] = useState<ScoreSheet>(() => existing?.sheet ?? draft.suspended?.[key] ?? blankScore());
  const suspended = { ...draft.suspended };
  delete suspended[key];
  const drawId = draft.id ?? 'local';
  const turn = savedTurns(drawId)[`${drawId}:${id}:${gameIndex}`];
  const { result: outcome, deciding, error: issue } = evaluateScore(sheet);
  const names = match.participants.map(slot => draft.slots[slot!].name);
  const update = (patch: Partial<ScoreSheet>) => { setError(''); setSheet({ ...sheet, ...patch }); };
  const columns = [0,1,...(deciding ? [2] : [])].flatMap(i => {
    const superTie = i === 2 && sheet.superTie;
    return [{ i, tie: false, label: superTie ? 'Super TB' : 'Set ' + (i+1) },
      ...(!superTie && needsTie(sheet.sets[i]) ? [{ i, tie: true, label: 'TB ' + (i+1) }] : [])];
  });
  return <dialog ref={ref} className="ctq-name-dialog ctq-result" aria-label="Resultado" onCancel={close}>
    <header><span className="score-heading-icon"><FontAwesomeIcon icon={existing ? faPen : faListOl}/></span><h3>{existing ? 'Editar resultado' : 'Ingresar resultado'}</h3></header>
    <form onSubmit={event => {
      event.preventDefault();
      if (!outcome) return;
      const { side, score } = outcome;
      try {
        if (match.group !== undefined && finalsStarted(draft))
          throw Error('La fase final ya comenzó. No se pueden modificar resultados de grupo.');
        if (results[id] && match.participants[side] !== results[id].winner && !draft.teamFormat &&
          matches.some(m => m.winners?.includes(id) && Object.keys(suspended).some(k => k.startsWith(m.id + ':'))))
          throw Error('La ronda siguiente ya tiene un partido suspendido.');
        if (!draft.teamFormat) {
          commit({ ...draft, ...invalidateTies(draft,match.group), suspended, results: saveMatchResult(matches, draft.slots, results, id, { winner: match.participants[side]!, score, sheet }) });
          return;
        }
      const games = [...(draft.series?.[match.id] ?? [])];
      games[gameIndex] = outcome;
      const result = seriesResult(draft.teamFormat!, games, match.participants as [number, number]);
      const nextResults = result ? saveMatchResult(matches, draft.slots, results, match.id, result) : results;
      const series = { ...draft.series, [match.id]: games };
      if (result && results[match.id] && result.winner !== results[match.id].winner) {
        const before = resolveMatches(matches, draft.slots, results);
        const after = resolveMatches(matches, draft.slots, nextResults);
        if (after.some((next, i) => next.participants.join(':') !== before[i].participants.join(':') &&
          (draft.series?.[next.id]?.some(Boolean) || Object.keys(suspended).some(k => k.startsWith(next.id + ':')))))
          throw Error('No puedes cambiar el ganador: ya hay partidos registrados en una serie posterior.');
      }

        commit({ ...draft, ...invalidateTies(draft,match.group), suspended, results: nextResults, series });
      } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); }
    }}>
      <strong>{draft.title} · {draft.teamFormat ? 'Serie' : 'Partido'} {id} {draft.teamFormat && seriesGames(draft.teamFormat)[gameIndex]}</strong>
      {existing && !existing.sheet && <p>Marcador anterior: {existing.score}</p>}
      {turn && <p>Turno en borrador · {turn.date.split('-').reverse().join('/')} · {turn.time.split('-')[0]} · {turn.court}</p>}
      <div className="score-options">{(['normal','ret','wo'] as const).map((ending,i) =>
        <button type="button" key={ending} aria-pressed={sheet.ending === ending} onClick={() => update({ ending, loser: '' })}>
          {['Partido completo','Retiro','W.O.'][i]}</button>)}</div>
      {sheet.ending !== 'wo' && <>
        {deciding && <div className="score-options">{[false,true].map(superTie =>
          <button type="button" key={String(superTie)} aria-pressed={sheet.superTie === superTie} onClick={() => {
            if (superTie === sheet.superTie) return;
            update({ superTie, sets: [sheet.sets[0],sheet.sets[1],['','']], breaks: [sheet.breaks[0],sheet.breaks[1],['','']] });
          }}>{superTie ? 'Super tie-break' : 'Tercer set'}</button>)}</div>}
        <div className="score-scroll"><table><thead><tr><th>{draft.teamFormat ? 'Equipos' : draft.doubles ? 'Parejas' : 'Jugadores'}</th>{columns.map(c => <th key={c.label}>{c.label}</th>)}</tr></thead>
          <tbody>{names.map((name, side) => <tr key={side}><th scope="row">{name}</th>
            {columns.map(({i,tie,label}) => <td key={label}><input aria-label={name + ' · ' + label} inputMode="numeric" placeholder="–" maxLength={3}
              value={(tie ? sheet.breaks : sheet.sets)[i][side]} onChange={event => {
                const value = event.target.value;
                if (!/^\d*$/.test(value)) return;
                const next = structuredClone(sheet);
                (tie ? next.breaks : next.sets)[i][side] = value;
                if (!tie && !needsTie(next.sets[i])) next.breaks[i] = ['',''];
                if (i < 2 && !evaluateScore(next).deciding) {
                  next.sets[2] = ['','']; next.breaks[2] = ['','']; next.superTie = false;
                }
                update(next);
              }}/></td>)}</tr>)}</tbody></table></div>
      </>}
      {sheet.ending !== 'normal' && <><p>{sheet.ending === 'wo' ? '¿Quién no se presentó?' : '¿Quién se retiró?'}</p>
        <div className="score-options">{names.map((name,i) => <button type="button" key={i}
          aria-pressed={sheet.loser === String(i)} onClick={() => update({ loser: i ? '1' : '0' })}>{name}</button>)}</div></>}
      <p role="status">{outcome ? 'Ganador: ' + names[outcome.side] + ' · ' + outcome.score : issue}</p>
      {error && <p role="alert">{error}</p>}
      {!existing && !(match.group !== undefined && finalsStarted(draft)) && sheet.ending === 'normal' && !outcome && <button type="button" disabled={!partialScore(sheet)}
        onClick={() => commit({ ...draft, suspended: { ...suspended, [key]: sheet } })}>Suspender y guardar parcial</button>}
      <footer><button type="button" onClick={close}>Cancelar</button><button disabled={!outcome} className="ap-primary">Guardar resultado</button></footer>
    </form>
  </dialog>;
}
