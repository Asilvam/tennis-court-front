import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faPen, faShuffle, faTrash } from '@fortawesome/free-solid-svg-icons';
import type { Draft } from '../types';

export default function TournamentDetailHeader({ draft, matchCount, finished, replacing, onBack, onRename, onDelete, onSchedule, onDraw }: { draft: Draft; matchCount: number; finished: boolean; replacing: boolean; onBack: () => void; onRename: () => void; onDelete: () => void; onSchedule: () => void; onDraw: () => void }) {
  return <div className="ctq-tournaments-bar ctq-detail-bar">
        <button type="button" className="ap-icon" title="Volver al listado" aria-label="Volver al listado" onClick={onBack}>
          <FontAwesomeIcon icon={faArrowLeft} />
        </button>
        <div className="ctq-tournaments-summary"><div className="ctq-detail-title"><h2>{draft.title}</h2><button type="button" aria-label="Editar nombre del campeonato" title="Editar nombre" onClick={onRename}><FontAwesomeIcon icon={faPen} /></button></div><p>{draft.format === 'rr' ? 'Todos contra todos' : 'Eliminación simple'} · {matchCount} {draft.teamFormat ? 'series' : 'partidos'}{draft.category ? ` · Categoría ${draft.category}` : ''} <span className="ctq-tournaments-status">{finished ? 'Finalizado' : draft.drawn ? 'Sorteado' : 'Borrador'}</span></p></div>
        <button type="button" onClick={onDelete}><FontAwesomeIcon icon={faTrash} /> Eliminar</button>
        {draft.drawn && !finished && <button type="button" className="ap-primary" onClick={onSchedule}>Programar campeonato</button>}
        {!draft.drawn && <button className="ap-primary" disabled={replacing} type="button" onClick={onDraw}><FontAwesomeIcon icon={faShuffle} /> Sortear cuadro</button>}
      </div>;
}
