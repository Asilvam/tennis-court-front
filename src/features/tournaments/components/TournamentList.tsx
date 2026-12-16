import { useState } from 'react';
import type { TournamentStatus } from '../domain/tournamentStatus';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronRight, faPlus } from '@fortawesome/free-solid-svg-icons';
import type { Draft } from '../types';
import type { championshipFinish } from '../domain/roundRobin';

type CatalogRow = { item: Draft; finish: ReturnType<typeof championshipFinish>; status: TournamentStatus };

export default function TournamentList({ catalog, finishedTab, setFinishedTab, onNew, onOpen }: { catalog: CatalogRow[]; finishedTab: boolean; setFinishedTab: (value: boolean) => void; onNew: () => void; onOpen: (item: Draft) => void }) {
  const [search, setSearch] = useState('');
  const query = search.trim().toLocaleLowerCase('es');
  const finishedCount = catalog.filter(row => row.finish).length;
  const visible = catalog.filter(row => Boolean(row.finish) === finishedTab && [row.item.title, row.item.category, row.status].some(value => value?.toLocaleLowerCase('es').includes(query)));
  return <section className="ctq-catalog" aria-label="Listado de campeonatos">
      <div className="ctq-tournaments-bar">
        <div className="ap-tabs" role="group" aria-label="Estado de campeonatos">
          <button type="button" aria-pressed={!finishedTab} onClick={() => setFinishedTab(false)}>Vigentes ({catalog.length - finishedCount})</button>
          <button type="button" aria-pressed={finishedTab} onClick={() => setFinishedTab(true)}>Finalizados ({finishedCount})</button>
        </div>
        <button type="button" className="ap-primary" onClick={onNew}><FontAwesomeIcon icon={faPlus} /> Nuevo campeonato</button>
      </div>
      <label className="ctq-catalog-search">Buscar campeonato
        <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nombre, categoría o estado" />
      </label>
      <p role="status" className="ctq-catalog-count">{visible.length} {visible.length === 1 ? 'campeonato' : 'campeonatos'}</p>
      {!visible.length && <p>{query ? 'No hay coincidencias con la búsqueda.' : `No hay campeonatos ${finishedTab ? 'finalizados' : 'vigentes'}.`}</p>}
      <ol className="ctq-tournaments-matches">{visible.map(({item, finish, status}) => <li key={item.id ?? 'local'}>
        <div className="ctq-tournaments-bar">
          <div className="ctq-tournaments-summary"><strong>{item.title}</strong>
            <p>{item.modality === 'TEAMS' || item.teamFormat ? 'Por equipos' : item.modality === 'DOUBLES' || item.doubles ? 'Dobles' : 'Singles'}{item.category ? ` · Categoría ${item.category}` : ''} · {item.format === 'rr' ? 'Todos contra todos' : 'Eliminación simple'}
              </p><p className="ctq-catalog-meta">{item.visibility === 'PUBLIC' ? 'Abierto al público' : item.visibility === 'MEMBERS' ? 'Exclusivo para socios' : 'Tipo sin definir'} <span className="ctq-tournaments-status">{status}</span></p>
            {finish?.map(row => <p key={row.group}>{finish.length > 1 && 'Grupo ' + row.group + ' · '}Campeón: {row.champion} · Subcampeón: {row.runnerUp}{row.score && ' · Final: ' + row.score}</p>)}
          </div>
          <button type="button" className="ctq-catalog-open" title="Abrir campeonato" aria-label={`Abrir ${item.title}`} onClick={() => onOpen(item)}>Abrir <FontAwesomeIcon icon={faChevronRight} /></button>
        </div>
      </li>)}</ol>
    </section>;
}
