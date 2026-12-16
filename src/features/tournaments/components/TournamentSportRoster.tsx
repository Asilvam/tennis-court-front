import type { Draft } from '../types';
import { findClubRanking, type AdminEnrollment, type ClubRanking } from '../services/tournamentApi';

export default function TournamentSportRoster({ rows, capacity, ranking, rankingFailed, loading, failed, finalized, format }: { rows: AdminEnrollment[]; capacity: number; ranking: ClubRanking | null; rankingFailed: boolean; loading: boolean; failed: boolean; finalized: boolean; format?: Draft['format'] }) {
  const active = rows.filter(row => row.status === 'ACTIVE');
  const confirmed = active.filter(row => row.payment.status === 'CONFIRMED');
  const players = confirmed.flatMap(row => row.participants.map((player, index) => ({ player, key: row._id + ':' + index, team: row.teamName, rank: findClubRanking(ranking, player) }))).sort((a,b) => (a.player.category ?? '').localeCompare(b.player.category ?? '', 'es', { numeric: true }) || (a.rank?.rank ?? Infinity) - (b.rank?.rank ?? Infinity) || a.player.name.localeCompare(b.player.name, 'es'));
  return <section className="ctq-create-section" aria-label="Nómina deportiva">
    <h3>{finalized ? 'Nómina definitiva' : 'Nómina de jugadores'}</h3>
    {loading ? <p role="status">Cargando jugadores…</p> : failed ? <p role="alert">No se pudo consultar la nómina.</p> : <>
      <div className="ctq-participant-summary"><dl><div><dt>Inscripciones confirmadas</dt><dd>{confirmed.length}</dd></div>{finalized ? format === 'elimination' && <><div><dt>Posiciones del cuadro</dt><dd>{2 ** Math.ceil(Math.log2(Math.max(2, confirmed.length)))}</dd></div><div><dt>BYE</dt><dd>{2 ** Math.ceil(Math.log2(Math.max(2, confirmed.length))) - confirmed.length}</dd></div></> : <><div><dt>Por confirmar</dt><dd>{active.length - confirmed.length}</dd></div><div><dt>Cupos disponibles</dt><dd>{Math.max(0, capacity - active.length)}</dd></div></>}</dl></div>
      {rankingFailed && <p role="status">Ranking no disponible.</p>}
      {players.length ? <div style={{ overflowX: 'auto' }}><table className="ap-table"><thead><tr><th>Jugador</th><th>Categoría</th><th>Ranking</th><th>Puntos</th></tr></thead><tbody>{players.map(({ player, key, team, rank }) => <tr key={key}><td><div className="ctq-enrollment-person"><span className="ctq-enrollment-avatar" aria-hidden="true">{player.name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase()}</span><div>{player.name}{team && <small style={{display:'block'}}>{team}</small>}</div></div></td><td>{player.category ?? '—'}</td><td>{rank ? '#' + rank.rank : ranking ? 'Sin ranking CTQ' : '—'}</td><td>{rank?.puntos.toLocaleString('es-CL') ?? '—'}</td></tr>)}</tbody></table></div> : <p>No hay jugadores confirmados.</p>}
      {!finalized && <p>La configuración de cabezas de serie estará disponible al cerrar la nómina definitiva.</p>}
    </>}
  </section>;
}
