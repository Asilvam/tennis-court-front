import type { TournamentStatus } from '../domain/tournamentStatus';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faEllipsisH, faPen, faShuffle, faTrash } from '@fortawesome/free-solid-svg-icons';
import type { Draft } from '../types';

export default function TournamentDetailHeader({ draft, matchCount, status, finished, replacing, blocked, onBack, onRename, onDelete, onSchedule, onDraw }: { draft: Draft; matchCount: number; status: TournamentStatus; finished: boolean; replacing: boolean; blocked: boolean; onBack: () => void; onRename: () => void; onDelete: () => void; onSchedule: () => void; onDraw: () => void }) {
  return <header className="ctq-detail-bar ctq-detail-layout">
        <button type="button" className="ctq-detail-back" title="Volver al listado" aria-label="Volver al listado" disabled={blocked} onClick={onBack}>
          <FontAwesomeIcon icon={faArrowLeft} /> Campeonatos
        </button>
        <div className="ctq-tournaments-summary"><div className="ctq-detail-title"><h2>{draft.title}</h2><span className="ctq-tournaments-status">{status}</span>{draft.published && <button type="button" aria-label="Editar nombre del campeonato" title="Editar nombre" disabled={blocked || replacing} onClick={onRename}><FontAwesomeIcon icon={faPen} /></button>}</div><p>{draft.modality === 'TEAMS' || draft.teamFormat ? 'Por equipos' : draft.modality === 'DOUBLES' || draft.doubles ? 'Dobles' : 'Singles'} · {draft.visibility === 'PUBLIC' ? 'Abierto al público' : draft.visibility === 'MEMBERS' ? 'Exclusivo para socios' : 'Tipo sin definir'}</p><p>{draft.format === 'rr' ? 'Todos contra todos' : 'Eliminación simple'}{draft.drawn ? ` · ${matchCount} ${draft.teamFormat ? 'series' : 'partidos'}` : ''}{draft.category ? ` · Categoría ${draft.category}` : ''}</p></div>
        <div className="ctq-detail-actions">
        {draft.drawn && !finished && <button type="button" className="ap-primary" disabled={blocked || replacing} onClick={onSchedule}>{status === 'Programado' || status === 'En curso' ? 'Administrar programación' : 'Programar campeonato'}</button>}
        {!draft.drawn && !!draft.participantsFinalizedAt && !!draft.slots.length && <button className="ap-primary" disabled={blocked || replacing} type="button" onClick={onDraw}><FontAwesomeIcon icon={faShuffle} /> Sortear cuadro</button>}
        {!draft.published && !draft.drawn && !draft.registrationClosedAt && !draft.participantsFinalizedAt && <details className="ctq-detail-menu"><summary aria-label="Más acciones" title="Más acciones"><FontAwesomeIcon icon={faEllipsisH} /></summary><button type="button" className="ctq-detail-delete" disabled={blocked || replacing} onClick={onDelete}><FontAwesomeIcon icon={faTrash} /> Eliminar borrador</button></details>}
        </div>
      </header>;
}
