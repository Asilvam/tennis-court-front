import type { ScoringConfig } from '../domain/tennisScore';
import { useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck } from '@fortawesome/free-solid-svg-icons';
import Swal from 'sweetalert2';
import PickerField from './PickerField';
import ScheduleDate from './ScheduleDate';
import TournamentRegistrationFields from './TournamentRegistrationFields';
import TeamCompositionFields from './TeamCompositionFields';
import { configurationErrors } from '../domain/tournamentValidation';
import type { Draft, RegistrationConfig, TeamComposition } from '../types';
import { formatDisplayName, tournamentCategories, tournamentDefaults, type Format, type TeamFormat } from '../domain/tournamentDraw';

export default function TournamentCreateForm({ initial, onCreate, onCancel, action, onChanges, creating = false }: { initial?: Draft; onChanges?: (changed: boolean) => void; creating?: boolean; onCreate: (draft: Draft) => void; onCancel: () => void; action: (run: () => void) => void }) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [format, setFormat] = useState(initial?.format ?? tournamentDefaults.format);
  const [size, setSize] = useState(initial?.capacity ?? tournamentDefaults.size);
  const [mode, setMode] = useState<'individual' | 'doubles' | 'teams'>(initial?.modality === 'TEAMS' ? 'teams' : initial?.modality === 'DOUBLES' ? 'doubles' : 'individual');
  const [teamFormat, setTeamFormat] = useState<TeamFormat>(initial?.teamFormat ?? { rosterSize: 4, singles: 2, doubles: 1 });
  const [scoring, setScoring] = useState<ScoringConfig>(initial?.scoring ?? { gamesPerSet: 6, bestOf: 3, tieBreakPoints: 7, decidingSet: 'FULL_SET', noAd: false });
  const [category, setCategory] = useState(initial?.category ?? '');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'MEMBERS'>(initial?.visibility ?? 'MEMBERS');
  const [registration, setRegistration] = useState<RegistrationConfig>(initial?.registration ? { ...initial.registration, opensAt: initial.registration.opensAt?.slice(0,10), closesAt: initial.registration.closesAt?.slice(0,10) } : { enabled: false, allowExternal: false, memberFee: 0, externalFee: 0, paymentMethods: [] });
  const [startsAt, setStartsAt] = useState(initial?.startsAt?.slice(0,10) ?? '');
  const [endsAt, setEndsAt] = useState(initial?.endsAt?.slice(0,10) ?? '');
  const [composition, setComposition] = useState<TeamComposition>(initial?.teamComposition ?? { mode: 'MIXED', allowedCategories: [] });
  const teams = mode === 'teams';
  const next: Draft = { ...initial, title: formatDisplayName(title), format, capacity: size, groups: 1, qualifiers: 0, bestNext: false,
    slots: [], drawn: false, changes: [], scoring, category, visibility, registration: { ...registration, allowExternal: visibility === 'PUBLIC', externalFee: visibility === 'PUBLIC' ? registration.externalFee : 0, paymentMethods: registration.enabled && (registration.memberFee > 0 || visibility === 'PUBLIC' && registration.externalFee > 0) ? registration.paymentMethods : [] }, startsAt: startsAt || undefined, endsAt: endsAt || undefined,
    teamComposition: teams ? composition : undefined, teamFormat: teams ? teamFormat : undefined, doubles: mode === 'doubles' || undefined, modality: teams ? 'TEAMS' : mode === 'doubles' ? 'DOUBLES' : 'SINGLES' };
  const signature = JSON.stringify(next, (_key, value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
  const [original] = useState(signature);
  const hasChanges = !!initial && signature !== original;
  const errors = configurationErrors(next);
  useEffect(() => { onChanges?.(hasChanges); return () => onChanges?.(false); }, [hasChanges, onChanges]);
  const cancel = async () => {
    if (hasChanges) {
      const result = await Swal.fire({ icon: 'warning', title: '¿Descartar cambios?', text: 'Los cambios sin guardar se perderán.', showCancelButton: true, confirmButtonText: 'Descartar cambios', cancelButtonText: 'Continuar editando', focusCancel: true });
      if (!result.isConfirmed) return;
    }
    onCancel();
  };
  return <form className="ctq-tournaments-create" onSubmit={event => {
      event.preventDefault();
      if (creating || (initial && !hasChanges)) return;
      action(() => {
        if (errors.length) throw Error(errors.join(' '));
        onCreate(next);
      });
    }}>
      <h2>{initial ? 'Configuración del campeonato' : 'Nuevo campeonato'}</h2>
      <p className="ctq-create-intro">Configura las características y reglas de la competición.</p>
      <section className="ctq-create-section" aria-labelledby="ctq-general-heading">
      <h3 id="ctq-general-heading">Información general</h3>
      <div className="ctq-tournaments-fields">
        <label className="ctq-create-name">Nombre del campeonato<input required value={title} onBlur={() => setTitle(formatDisplayName(title))} onChange={event => setTitle(event.target.value)} /></label>
        <PickerField label="Categoría" value={category} options={tournamentCategories.map(value => ({ value, label: value }))} onChange={setCategory} />
        <PickerField label="Tipo de campeonato" value={visibility} options={[{ value: 'MEMBERS', label: 'Exclusivo para socios' }, { value: 'PUBLIC', label: 'Abierto al público' }]} onChange={value => { setVisibility(value as typeof visibility); setRegistration(current => ({ ...current, allowExternal: value === 'PUBLIC', externalFee: value === 'MEMBERS' ? 0 : current.externalFee })); }} />
        <PickerField label="Modalidad" value={mode}
          options={[{ value: 'individual', label: 'Individual' }, { value: 'doubles', label: 'Dobles' }, { value: 'teams', label: 'Por equipos' }]}
          onChange={value => { setMode(value as typeof mode); }} />
        <PickerField label="Formato" value={format} onChange={value => { setFormat(value as Format); }}
          options={[{ value: 'rr', label: 'Todos contra todos (RR)' }, { value: 'elimination', label: 'Eliminación simple' }]} />
        <label>{teams ? 'Máximo de equipos' : mode === 'doubles' ? 'Máximo de parejas' : 'Máximo de inscritos'}<input type="number" min="2" max="64" required value={size} onChange={event => setSize(Number(event.target.value))} /></label>
      </div>
      <p>El cuadro, los grupos y los clasificados se definirán después del cierre de inscripciones.</p>
      {teams && <div className="ctq-tournaments-fields ctq-tournaments-team-settings">
        <label>Jugadores por equipo<input type="number" min="2" max="8" required value={teamFormat.rosterSize}
          onChange={event => setTeamFormat({ ...teamFormat, rosterSize: Number(event.target.value) })} /></label>
        <label>Singles por serie<input type="number" min="0" max="9" required value={teamFormat.singles}
          onChange={event => setTeamFormat({ ...teamFormat, singles: Number(event.target.value) })} /></label>
        <label>Dobles por serie<input type="number" min="0" max="9" required value={teamFormat.doubles}
          onChange={event => setTeamFormat({ ...teamFormat, doubles: Number(event.target.value) })} /></label>
      </div>}
      {teams && <TeamCompositionFields value={composition} onChange={setComposition} rosterSize={teamFormat.rosterSize} />}
      </section>
      <section className="ctq-create-section" aria-labelledby="ctq-score-heading">
      <h3 id="ctq-score-heading">Reglas de puntuación</h3>
      <div className="ctq-tournaments-fields">
        <PickerField label="Juegos por set" value={String(scoring.gamesPerSet)}
          options={[4, 6, 9].map(value => ({ value: String(value), label: String(value) }))}
          onChange={value => setScoring(current => ({ ...current, gamesPerSet: Number(value) as ScoringConfig['gamesPerSet'], tieBreakPoints: Number(value) === 9 ? 10 : current.tieBreakPoints }))} />
        <PickerField label="Formato del partido" value={String(scoring.bestOf)}
          options={[1, 3, 5].map(value => ({ value: String(value), label: 'Mejor de ' + value }))}
          onChange={value => setScoring(current => ({ ...current, bestOf: Number(value) as ScoringConfig['bestOf'], decidingSet: Number(value) === 1 ? 'FULL_SET' : current.decidingSet }))} />
        <PickerField label={`Desempate en ${scoring.gamesPerSet === 6 ? 6 : scoring.gamesPerSet - 1}-${scoring.gamesPerSet === 6 ? 6 : scoring.gamesPerSet - 1}`} value={String(scoring.tieBreakPoints)}
          options={[7, 10].map(value => ({ value: String(value), label: value === 10 ? 'Super tie-break a 10' : 'Tie-break a 7' }))}
          onChange={value => setScoring(current => ({ ...current, tieBreakPoints: Number(value) as ScoringConfig['tieBreakPoints'] }))} />
        {scoring.bestOf > 1 && <PickerField label="Set decisivo" value={scoring.decidingSet}
          options={[{ value: 'FULL_SET', label: 'Set completo' }, { value: 'SUPER_TIEBREAK', label: 'Super tie-break a 10' }]}
          onChange={value => setScoring(current => ({ ...current, decidingSet: value as ScoringConfig['decidingSet'] }))} />}
        <PickerField label="Punto de oro" value={String(scoring.noAd)}
          options={[{ value: 'false', label: 'No' }, { value: 'true', label: 'Sí' }]}
          onChange={value => setScoring(current => ({ ...current, noAd: value === 'true' }))} />
      </div>
      </section>
      <section className="ctq-create-section" aria-labelledby="ctq-dates-heading">
      <h3 id="ctq-dates-heading">Fechas del campeonato</h3>
      <div className="ctq-tournaments-fields">
        <ScheduleDate label="Inicio" value={startsAt} configuration onSelect={setStartsAt} />
        <ScheduleDate label="Término" value={endsAt} min={startsAt || undefined} configuration onSelect={setEndsAt} />
      </div>
      </section>
      <TournamentRegistrationFields value={registration} onChange={setRegistration} publicTournament={visibility === 'PUBLIC'} />
      <div className="ctq-tournaments-actions">
        <button type="button" disabled={creating} onClick={() => void cancel()}>{initial ? hasChanges ? 'Descartar cambios' : 'Volver' : 'Cancelar'}</button>
        <button className="ap-primary" type="submit" disabled={creating || (!!initial && (!hasChanges || errors.length > 0))} aria-busy={creating}><FontAwesomeIcon icon={faCheck} /> {creating ? (initial ? "Guardando configuración..." : "Creando campeonato...") : initial ? "Guardar configuración" : "Crear campeonato"}</button>
      </div>
    </form>;
}
