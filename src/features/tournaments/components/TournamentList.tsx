import type { TournamentStatus } from '../domain/tournamentStatus';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFolderOpen, faPlus } from '@fortawesome/free-solid-svg-icons';
import type { Draft } from '../types';
import type { championshipFinish } from '../domain/roundRobin';

type CatalogRow = { item: Draft; finish: ReturnType<typeof championshipFinish>; status: TournamentStatus };

export default function TournamentList({ catalog, finishedTab, setFinishedTab, onNew, onOpen }: { catalog: CatalogRow[]; finishedTab: boolean; setFinishedTab: (value: boolean) => void; onNew: () => void; onOpen: (item: Draft) => void }) {
  const finishedCount = catalog.filter(row => row.finish).length;
  const visible = catalog.filter(row => Boolean(row.finish) === finishedTab);
  return <section aria-label="Listado de campeonatos">
      <div className="ctq-tournaments-bar">
        <div className="ap-tabs" role="group" aria-label="Estado de campeonatos">
          <button type="button" aria-pressed={!finishedTab} onClick={() => setFinishedTab(false)}>Vigentes ({catalog.length - finishedCount})</button>
          <button type="button" aria-pressed={finishedTab} onClick={() => setFinishedTab(true)}>Finalizados ({finishedCount})</button>
        </div>
        <button type="button" className="ap-primary" onClick={onNew}><FontAwesomeIcon icon={faPlus} /> Nuevo campeonato</button>
      </div>
      {!visible.length && <p>No hay campeonatos {finishedTab ? 'finalizados' : 'vigentes'}.</p>}
      <ol className="ctq-tournaments-matches">{visible.map(({item, finish, status}) => <li key={item.id ?? 'local'}>
        <div className="ctq-tournaments-bar">
          <div className="ctq-tournaments-summary"><strong>{item.title}</strong>
            <p>{item.teamFormat ? 'Por equipos' : item.doubles ? 'Dobles' : 'Singles'}{item.category ? ` · Categoría ${item.category}` : ''} · {item.format === 'rr' ? 'RR' : 'Eliminación simple'}
              <span className="ctq-tournaments-status">{status}</span></p>
            {finish?.map(row => <p key={row.group}>{finish.length > 1 && 'Grupo ' + row.group + ' · '}Campeón: {row.champion} · Subcampeón: {row.runnerUp}{row.score && ' · Final: ' + row.score}</p>)}
          </div>
          <button type="button" className="ap-icon" title="Abrir campeonato" aria-label={`Abrir ${item.title}`} onClick={() => onOpen(item)}><FontAwesomeIcon icon={faFolderOpen} /></button>
        </div>
      </li>)}</ol>
    </section>;
}
