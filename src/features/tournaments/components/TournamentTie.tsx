import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faListOl, faShuffle } from '@fortawesome/free-solid-svg-icons';
import { decideTie, type Tie, type TieDecision } from '../domain/roundRobin';
import type { Player } from '../domain/tournamentDraw';

type Props = {
  tie: Tie; slots: Player[]; team: boolean; doubles: boolean; groups: number;
  save: (decision: TieDecision) => void; close: () => void;
};

export default function TournamentTie({ tie, slots, team, doubles, groups, save, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [method, setMethod] = useState<TieDecision['method']>('manual');
  const [order, setOrder] = useState<number[]>([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const manual = method === 'manual';
  const name = tie.group === null ? 'Entre grupos' : 'Grupo ' + (tie.group+1);
  const range = tie.start + 'º a ' + (tie.start+tie.rows.length-1) + 'º';
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog className="ctq-name-dialog ctq-result ctq-tie" ref={dialog} onCancel={close} aria-label="Resolver desempate">
    <header><span className="score-heading-icon"><FontAwesomeIcon icon={faListOl}/></span><h3>Resolver desempate</h3></header>
    <form onSubmit={event => {
      event.preventDefault();
      try { save(decideTie(tie,method,order,reason)); }
      catch (err) { setError((err as Error).message); }
    }}>
      <strong>{name} · {range}</strong>
      {tie.places > 0 && <p>{tie.places === 1 ? '1 cupo en disputa' : tie.places + ' cupos en disputa'}</p>}
      <div className="score-options">
        <button type="button" aria-pressed={manual} onClick={() => { setMethod('manual'); setError(''); }}>Manual</button>
        <button type="button" aria-pressed={!manual} onClick={() => { setMethod('random'); setError(''); }}><FontAwesomeIcon icon={faShuffle}/> Sorteo automático</button>
      </div>
      <div className="score-scroll" tabIndex={0} role="region" aria-label="Comparación de participantes empatados"><table><thead><tr>
        <th>{team ? 'Equipo' : doubles ? 'Pareja' : 'Jugador'}</th><th>PG</th>
        <th>{team ? 'Dif. partidos' : 'Dif. sets'}</th>{!team && <th>Dif. juegos</th>}
      </tr></thead><tbody>{tie.rows.map(row => <tr key={row.slot}>
        <th scope="row">{slots[row.slot].name}{tie.group === null && <small>Grupo {Math.floor(row.slot*groups/slots.length)+1}</small>}</th>
        <td>{row.won}</td><td>{row.sets-row.lostSets}</td>{!team && <td>{row.games-row.lostGames}</td>}
      </tr>)}</tbody></table></div>
      {manual ? <>
        <p>Selecciona los participantes en el orden de clasificación. Puedes volver a pulsar para quitar una selección.</p>
        <div className="tie-order">{tie.rows.map(({slot}) => {
          const index = order.indexOf(slot);
          return <button type="button" key={slot} aria-pressed={index >= 0}
            onClick={() => setOrder(index < 0 ? [...order,slot] : order.filter(n => n !== slot))}>
            <b>{index < 0 ? '—' : (tie.start + index) + 'º'}</b>{slots[slot].name}
          </button>;
        })}</div>
        <label>Motivo<input required maxLength={250} placeholder="Ej. sorteo presencial" value={reason} onChange={e => setReason(e.target.value)}/></label>
      </> : <p>Se sorteará el orden únicamente entre los {tie.rows.length} empatados.</p>}
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" onClick={close}>Cancelar</button>
        <button className="ap-primary" disabled={manual && (!reason.trim() || order.length !== tie.rows.length)}>
          {manual ? 'Guardar orden' : 'Sortear'}
        </button>
      </footer>
    </form>
  </dialog>;
}
