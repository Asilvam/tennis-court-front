import { useState } from 'react';
import { findClubRanking, type ClubRanking, type AdminEnrollment } from '../services/tournamentApi';
import { participantLabel } from '../domain/participantLabel';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPen, faUserPen, faXmark } from '@fortawesome/free-solid-svg-icons';
import PickerField from './PickerField';
import { assignSeed, availableSeeds, entriesInRegistrationOrder, formatDisplayName, tournamentCategories, type Player } from '../domain/tournamentDraw';
import type { Draft } from '../types';

const categories = tournamentCategories.map(value => ({ value, label: value }));

export default function TournamentParticipants({ ranking, enrollments, draft, save, action, played, replacing, onRename, onReplace }: { ranking: ClubRanking | null; enrollments: AdminEnrollment[]; draft: Draft; save: (next: Draft) => void; action: (run: () => void) => void; played: Set<number | null | undefined>; replacing: boolean; onRename: (index: number, player: Player) => void; onReplace: (index: number) => void }) {
  const locked = Boolean(draft.participantsFinalizedAt);
  const [seedCount, setSeedCount] = useState(2);
  const rankFor = (player: Player) => {
    const entry = enrollments.find(row => row._id === player.enrollmentId);
    return entry?.participants.length === 1 && entry.participants[0].name.trim().toLowerCase() === player.name.trim().toLowerCase() ? findClubRanking(ranking, entry.participants[0]) : undefined;
  };
  const ranked = draft.slots.flatMap((player, index) => {
    const rank = rankFor(player);
    return player.name.trim() && rank ? [{ index, rank: rank.rank }] : [];
  }).sort((a,b) => a.rank - b.rank);
  const canSuggest = locked && !draft.drawn && !draft.teamFormat && !draft.doubles && ranked.length > 0;
  const count = Math.min(seedCount, ranked.length);
  const entries = entriesInRegistrationOrder(draft.slots).filter(({ player }) => !locked || Boolean(player.name.trim()));
  const unified = locked && !draft.teamFormat && !draft.doubles;
  const sortedEntries = [...entries].sort((a,b) => (rankFor(a.player)?.rank ?? Infinity) - (rankFor(b.player)?.rank ?? Infinity) || a.player.name.localeCompare(b.player.name, 'es'));
  const complete = (player: Player) => draft.teamFormat
    ? Boolean(player.name.trim()) && player.roster?.length === draft.teamFormat.rosterSize && player.roster.every(member => member.name.trim() && member.category.trim())
    : draft.doubles
      ? player.roster?.length === 2 && player.roster.every(member => member.name.trim())
      : Boolean(player.name.trim());
  const completed = draft.slots.filter(complete).length;
  const total = draft.slots.length;
  const unit = draft.teamFormat ? 'equipos' : draft.doubles ? 'parejas' : 'jugadores';
  const slotName = (index: number) => participantLabel(draft, index);
  const update = (index: number, patch: Partial<Player>) => {
    if (locked) return;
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
      {!unified && player.seed !== undefined && <button type="button" className="ctq-tournaments-seed-clear"
        title="Quitar cabeza de serie" aria-label={`Quitar cabeza de serie del cupo ${index + 1}`} onClick={() => updateSeed()}>
        <FontAwesomeIcon icon={faXmark} />
      </button>}
    </div>;
  };
  return <div className="ctq-participants">
        <section className="ctq-participant-summary" aria-label="Resumen de participantes">
          <h3>{unified ? 'Nómina definitiva' : `Participantes · ${unit}`}</h3>
          <dl>{unified ? <><div><dt>Inscripciones confirmadas</dt><dd>{completed}</dd></div><div><dt>Posiciones del cuadro</dt><dd>{total}</dd></div></> : <><div><dt>{locked ? 'Posiciones del cuadro' : 'Cupos totales'}</dt><dd>{total}</dd></div><div><dt>{locked ? 'Inscritos confirmados' : 'Completados'}</dt><dd>{completed}</dd></div></>}<div><dt>{locked ? 'BYE' : 'Por completar'}</dt><dd>{total - completed}</dd></div></dl>
          {!unified && <><progress aria-label={locked ? 'Posiciones ocupadas por inscritos' : 'Cupos con datos completos'} max={Math.max(total, 1)} value={completed} />
          <p role="status">{locked ? `${completed} inscripciones confirmadas · ${total - completed} BYE` : `${completed} de ${total} cupos con datos completos. No equivale a una inscripción confirmada.`}</p></>}
        </section>
        {draft.teamFormat && <section aria-label="Equipos">
          {entries.map(({ player: team, index }) => <details className="ctq-tournaments-team" key={index}>
            <summary>{slotName(index)} <span className="ctq-participant-state">{complete(team) ? 'Completo' : 'Por completar'}</span> <small>{team.roster?.filter(member => member.name.trim() && member.category.trim()).length ?? 0}/{draft.teamFormat!.rosterSize}{team.seed ? ` · Cabeza de serie ${team.seed}` : ''}</small></summary>
            {!draft.drawn && <div className="ctq-tournaments-fields ctq-tournaments-team-settings">
              <label>Equipo<input readOnly={locked} value={team.name} onBlur={event => update(index, { name: formatDisplayName(event.target.value) })} onChange={event => update(index, { name: event.target.value })} /></label>
              {seedPicker(index)}
            </div>}
            {team.roster?.map((member, memberIndex) => <div className="ctq-tournaments-fields ctq-tournaments-team-settings" key={memberIndex}>
              <label>Jugador {memberIndex + 1}<input readOnly={draft.drawn || locked} value={member.name} onBlur={event => !draft.drawn && update(index, {
                roster: team.roster!.map((person, i) => i === memberIndex ? { ...person, name: formatDisplayName(event.target.value) } : person),
              })} onChange={event => update(index, {
                roster: team.roster!.map((person, i) => i === memberIndex ? { ...person, name: event.target.value } : person),
              })} /></label>
              {draft.drawn || locked ? <label>Categoría<input readOnly value={member.category} /></label>
                : <PickerField label="Categoría" options={categories} value={member.category} onChange={category => update(index, {
                  roster: team.roster!.map((person, i) => i === memberIndex ? { ...person, category } : person),
                })} />}
            </div>)}
          </details>)}
        </section>}
        {draft.doubles && <section aria-label="Parejas">
          <div className="ctq-tournaments-player ctq-tournaments-columns ctq-pair-row" aria-hidden="true">
            <span>N.º</span><div className="ctq-pair-names"><span>Jugador 1</span><span>Jugador 2</span></div><span>Cabeza de serie</span>
          </div>
          {entries.map(({ player: pair, index }, row) => <div className="ctq-tournaments-player ctq-pair-row" key={index}>
            <span>{row + 1}</span>
            <div className="ctq-pair-names">
              <small className="ctq-pair-state">{complete(pair) ? 'Pareja completa' : 'Pareja incompleta'}</small>
              {pair.roster?.map((player, i) => {
                const setName = (name: string) => update(index, {
                  roster: pair.roster!.map((member, j) => i === j ? { ...member, name } : member),
                });
                return draft.drawn || locked ? <strong key={i}>{player.name}</strong> :
                  <input key={i} aria-label={`Jugador ${i + 1}, pareja ${row + 1}`}
                    placeholder="Cupo disponible" value={player.name}
                    onFocus={event => event.currentTarget.select()}
                    onBlur={event => setName(formatDisplayName(event.target.value))}
                    onChange={event => setName(event.target.value)} />;
              })}
            </div>
            {draft.drawn ? <span>{pair.seed ?? '—'}</span> : seedPicker(index, true)}
          </div>)}
        </section>}
        {canSuggest && <section className="ctq-create-section" aria-label="Sugerencia de cabezas de serie">
          <h3>Cabezas de serie según ranking CTQ</h3>
          <div className="ctq-seed-toolbar"><div><PickerField label="Cantidad de cabezas de serie" value={String(count)} options={Array.from({length: ranked.length}, (_, i) => ({ value: String(i+1), label: String(i+1) }))} onChange={value => setSeedCount(Number(value))} /></div>
          <button type="button" onClick={() => action(() => {
            const seeds = new Map(ranked.slice(0, count).map((row, index) => [row.index, index + 1]));
            save({ ...draft, slots: draft.slots.map((player, index) => ({ ...player, seed: seeds.get(index) })) });
          })}>Sugerir según ranking</button></div>
          <p>La sugerencia reemplaza la siembra actual. Puedes modificarla y guardar los participantes antes del sorteo.</p>
        </section>}
        {unified && <section aria-label="Jugadores" className="ctq-sport-roster-table">
          <table className="ap-table"><thead><tr><th>Jugador</th><th>Categoría</th><th>Ranking</th><th>Puntos</th><th className="ctq-roster-seed-column">Cabeza de serie</th>{draft.drawn && <><th>Posición</th><th>Acciones</th></>}</tr></thead>
          <tbody>{sortedEntries.map(({ player, index }) => {
            const rank = rankFor(player);
            return <tr key={index}><td><div className="ctq-enrollment-person"><span className="ctq-enrollment-avatar" aria-hidden="true">{player.name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase()}</span><span>{player.name}</span></div></td>
              <td>{player.category || draft.category || '—'}</td><td>{rank ? '#' + rank.rank : ranking ? 'Sin ranking CTQ' : '—'}</td><td>{rank?.puntos.toLocaleString('es-CL') ?? '—'}</td>
              <td className="ctq-roster-seed-column">{draft.drawn ? player.seed ?? '—' : seedPicker(index, true)}</td>
              {draft.drawn && <><td>{index + 1}</td><td><div className="ctq-tournaments-player-actions"><button type="button" className="ap-icon" aria-label={'Editar nombre de ' + player.name} disabled={replacing || played.has(index)} onClick={() => onRename(index, player)}><FontAwesomeIcon icon={faPen} /></button><button type="button" className="ap-icon" aria-label={'Reemplazar a ' + player.name} disabled={replacing || played.has(index)} onClick={() => onReplace(index)}><FontAwesomeIcon icon={faUserPen} /></button></div></td></>}
            </tr>;
          })}</tbody></table>
        </section>}
        {!unified && !draft.teamFormat && !draft.doubles && <section aria-label="Jugadores">
          <div className={`ctq-tournaments-player ctq-tournaments-columns ${draft.drawn ? 'is-drawn' : ''}`} aria-hidden="true">
            <span>N.º</span><span>Jugador</span>{!draft.drawn && <span>Cabeza de serie</span>}
          </div>
          {entries.map(({ player, index }, row) => <div key={index} className={`ctq-tournaments-player ${draft.drawn ? 'is-drawn' : ''}`}>
            <span>{row + 1}</span>
            {draft.drawn ? <div><strong>{slotName(index)}</strong>{player.seed && <><br /><small>Cabeza de serie {player.seed}</small></>}</div> : <>
              <div><input readOnly={locked} aria-label={`Nombre, cupo ${index + 1}`} placeholder="Nombre" value={player.name} onBlur={event => update(index, { name: formatDisplayName(event.target.value) })} onChange={event => update(index, { name: event.target.value })} />{locked && <small>{rankFor(player) ? 'Ranking #' + rankFor(player)!.rank + ' · ' + rankFor(player)!.puntos.toLocaleString('es-CL') + ' puntos' : ranking ? 'Sin ranking CTQ' : 'Ranking no disponible'}</small>}</div>
              {seedPicker(index, true)}
            </>}
            {draft.drawn && player.name && <div className="ctq-tournaments-player-actions">
              <button type="button" className="ap-icon" title="Editar nombre" aria-label={`Editar nombre de ${player.name}`} disabled={replacing || played.has(index)}
                onClick={() => onRename(index, player)}>
                <FontAwesomeIcon icon={faPen} />
              </button>
              <button type="button" className="ap-icon" title={played.has(index) ? 'El jugador ya disputó un partido' : 'Reemplazar jugador'} aria-label={`Reemplazar a ${player.name}`} disabled={replacing || played.has(index)}
                onClick={() => onReplace(index)}>
                <FontAwesomeIcon icon={faUserPen} />
              </button>
            </div>}
          </div>)}
        </section>}
  </div>;
}
