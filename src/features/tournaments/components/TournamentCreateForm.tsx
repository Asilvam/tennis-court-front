import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck } from '@fortawesome/free-solid-svg-icons';
import PickerField from './PickerField';
import type { Draft } from '../types';
import { fixture, formatDisplayName, initialTeams, initialPairs, initialPlayers, tournamentDefaults, type Format, type TeamFormat } from '../domain/tournamentDraw';
import { validateQualifiers, maxDirect, finalPreview } from '../domain/roundRobin';

export default function TournamentCreateForm({ onCreate, onCancel, action }: { onCreate: (draft: Draft) => void; onCancel: () => void; action: (run: () => void) => void }) {
  const [title, setTitle] = useState('');
  const [format, setFormat] = useState(tournamentDefaults.format);
  const [size, setSize] = useState(tournamentDefaults.size);
  const [teamSize, setTeamSize] = useState('');
  const [groups, setGroups] = useState(tournamentDefaults.groups);
  const [qualifiers, setQualifiers] = useState<number>();
  const [mode, setMode] = useState<'individual' | 'doubles' | 'teams'>('individual');
  const [teamFormat, setTeamFormat] = useState<TeamFormat>({ rosterSize: 4, singles: 2, doubles: 1 });
  const teams = mode === 'teams';
  return <form className="ctq-tournaments-create" onSubmit={event => {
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
        onCreate({ id: crypto.randomUUID(), title: formatDisplayName(title), format, groups: format === 'rr' ? groups : 1,
          qualifiers: format === 'rr' ? qualifiers : 0,
          bestNext: format === 'rr',
          slots: entrants, drawn: false, changes: [],
          pairNamesInitialized: mode === 'doubles' || undefined,
          teamFormat: teams ? teamFormat : undefined, teamSeedsInitialized: teams || undefined, doubles: mode === 'doubles' || undefined });
      });
    }}>
      <h2>Nuevo campeonato</h2>
      <div className="ctq-tournaments-fields">
        <label>Campeonato<input required value={title} onBlur={() => setTitle(formatDisplayName(title))} onChange={event => setTitle(event.target.value)} /></label>
        <PickerField label="Modalidad" value={mode}
          options={[{ value: 'individual', label: 'Individual' }, { value: 'doubles', label: 'Dobles' }, { value: 'teams', label: 'Por equipos' }]}
          onChange={value => { setMode(value as typeof mode); setQualifiers(undefined); }} />
        <PickerField label="Formato" value={format} onChange={value => { setFormat(value as Format); setQualifiers(undefined); }}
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
        <button type="button" onClick={onCancel}>Cancelar</button>
        <button className="ap-primary" type="submit"><FontAwesomeIcon icon={faCheck} /> Crear campeonato e inscribir</button>
      </div>
    </form>;
}
