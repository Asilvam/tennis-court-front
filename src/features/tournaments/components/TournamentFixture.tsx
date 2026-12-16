import { useState } from 'react';
import TournamentTie from './TournamentTie';
import type { Tie, TieDecision } from '../domain/roundRobin';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPen, faTrophy } from '@fortawesome/free-solid-svg-icons';
import { resolveMatches, seriesGames } from '../domain/tournamentDraw';
import { bestNextPlaces, championshipFinish, finalPreview, provisionalFinal, standings, championshipMatches } from '../domain/roundRobin';
import type { Format, Player, Results, TeamFormat } from '../domain/tournamentDraw';
import type { Assignments } from '../domain/mastersSchedule';
import '../styles/TournamentFixture.css';

import { partialScore, type ScoreSheet, type ScoringConfig } from '../domain/tennisScore';
export default function TournamentFixture(props: {
  qualifiers?: number; doubles?: boolean; tieOrder?: number[]; finalOnly?: boolean;
  bestNext?: boolean;
  decisions?: TieDecision[];
  onDecision?: (decision: TieDecision) => void;
  suspended?: Record<string, ScoreSheet>;
  scoring?: ScoringConfig;
  title: string; drawId: string; slots: Player[]; format: Format; groups: number; results?: Results; teamFormat?: TeamFormat; assignments: Assignments; onResult?: (id: number, game: number) => void; series?: Record<number, import('../domain/tournamentDraw').TeamGame[]>;
}) {
  const { title, drawId, slots, format, results = {}, teamFormat, assignments, onResult, series, suspended, qualifiers = 0 } = props;
  const tree = format === 'elimination' || props.finalOnly;
  const data = props;
  const finish = !props.finalOnly && championshipFinish(data);
  const tables = tree ? [] : standings(data);
  const bonus = tree ? null : bestNextPlaces(data,tables);
  const [activeTie, setActiveTie] = useState<Tie | null>(null);
  const resolve = (tie: Tie) => props.onDecision && <button type="button" key={tie.rows[0].slot}
    onClick={() => setActiveTie(tie)}>Resolver desempate · {tie.start}º a {tie.start+tie.rows.length-1}º</button>;
  const actual = championshipMatches(data);
  const preview = props.finalOnly && !actual.some(m => m.group === undefined) ? provisionalFinal(data) : null;
  const all = resolveMatches(preview?.matches ?? actual, slots, preview ? {} : results);
  const matches = all.filter(m => tree ? m.group === undefined : m.group !== undefined);
  const rounds = [...new Set(matches.map(m => m.round))];
  const final = matches[matches.length - 1];
  const games = teamFormat ? seriesGames(teamFormat) : [''];
  return <section className="ctq-fixture" aria-label={`Fixture de ${title}`}>
    {finish && finish.map(row => <div key={row.group} className="ctq-podium">
      {finish.length > 1 && <strong>Grupo {row.group}</strong>}
      <div><small>Campeón</small><strong><FontAwesomeIcon icon={faTrophy}/> {row.champion}</strong></div>
      <div><small>Subcampeón</small><strong>{row.runnerUp}</strong></div>
      {row.score && <div><small>Marcador de la final</small><strong>{row.score}</strong></div>}
    </div>)}
    <h3>{props.finalOnly ? 'Fase final' : (tree ? 'Cuadro · ' : 'Fixture · ') + title}</h3>
    {!tree && <>
      <p>{qualifiers ? 'Clasificados por grupo: ' + qualifiers : 'Sin fase final'}</p>
      {qualifiers > 0 && props.bestNext && <p>{finalPreview(props.groups,qualifiers,true)}</p>}
      {activeTie && props.onDecision && <TournamentTie tie={activeTie} slots={slots} team={!!teamFormat}
        doubles={!!props.doubles} groups={props.groups} close={() => setActiveTie(null)} save={decision => {
          props.onDecision!(decision);
          setActiveTie(null);
        }} />}
      {bonus?.tie && <><p role="status">Desempate pendiente entre grupos por la clasificación.</p>{resolve(bonus.tie)}</>}
      {!!props.decisions?.length && <details className="rr-rules">
        <summary>Desempates resueltos ({props.decisions.length})</summary>
        {props.decisions.map((d,i) => <p key={i}>
          <strong>{d.group === null ? 'Entre grupos' : 'Grupo ' + (d.group+1)}</strong> · {d.method === 'manual' ? 'Manual: ' + d.reason : 'Sorteo automático'}
          <br/>{d.order.map(slot => slots[slot].name).join(' → ')}
        </p>)}
      </details>}
      {tables.map(table => <section key={table.group} className="rr-table">
        <h4>Grupo {table.group+1} · {table.tied ? 'Desempate pendiente' : table.complete ? 'Finalizado' : 'En curso'}</h4>
        <div className="ctq-fixture-scroll" tabIndex={0} role="region" aria-label={`Posiciones del grupo ${table.group + 1}`}><table><thead><tr>
          <th scope="col">Pos.</th><th>{teamFormat ? 'Equipo' : props.doubles ? 'Pareja' : 'Jugador'}</th><th title="Partidos jugados">PJ</th><th title="Partidos ganados">PG</th><th title="Partidos perdidos">PP</th>
          <th>{teamFormat ? 'Partidos' : 'Sets'}</th>{!teamFormat && <th>Juegos</th>}
        </tr></thead><tbody>{table.rows.map((row,i) => <tr key={row.slot}>
          <td>{i+1}</td><th scope="row">{slots[row.slot].name}
            {bonus?.slots.includes(row.slot) && <span className="ctq-tournaments-status">Clasificado · Mejor {i+1}.º</span>}
            {table.complete && !table.tied && i < (qualifiers || 1) && <span className="ctq-tournaments-status">
              {qualifiers ? 'Clasificado' : props.groups === 1 ? 'Campeón' : 'Ganador del grupo'}</span>}
          </th><td>{row.played}</td><td>{row.won}</td><td>{row.played-row.won}</td>
          <td>{row.sets}–{row.lostSets}</td>{!teamFormat && <td>{row.games}–{row.lostGames}</td>}
        </tr>)}</tbody></table></div>
        {table.ties.map(resolve)}
        <details className="rr-rules" open={table.tied}>
          <summary>Criterios de desempate</summary>
          <p>A igual número de victorias:</p>
          <ul>
            <li>Si empatan dos, queda primero quien ganó el duelo directo.</li>
            <li>Si empatan tres o más, se compara {teamFormat
              ? 'la diferencia de partidos ganados y perdidos.'
              : 'la diferencia de sets ganados y perdidos y luego la de juegos.'}</li>
            <li>Si solo quedan dos empatados, vuelve a decidir el duelo directo.</li>
            <li>Si persiste el empate, se resuelve por sorteo automático o por decisión manual con motivo.</li>
            {props.bestNext && qualifiers > 0 && <li>Entre grupos se comparan victorias, {teamFormat ? 'diferencia de partidos' : 'diferencia de sets y diferencia de juegos'}. Si persiste el empate, se aplica la misma resolución.</li>}
          </ul>
        </details>
      </section>)}
      {qualifiers > 0 && <TournamentFixture {...props} finalOnly />}
      <h3>Partidos de grupo</h3>
    </>}
    {!tree && <p className="fixture-legend">PJ: jugados · PG: ganados · PP: perdidos</p>}{tree && <p className="fixture-legend">{slots.filter(slot => slot.name.trim()).length} {teamFormat ? "equipos" : props.doubles ? "parejas" : "jugadores"} · {matches.length} {teamFormat ? "series" : "partidos"}{!preview && slots.some(slot => slot.seed) && " · [n] Cabeza de serie"}</p>}
    {preview && <p>Cruces provisionales hasta completar los grupos y resolver los desempates.</p>}
    <div className="ctq-fixture-scroll" tabIndex={0} aria-label="Cuadro de partidos">
      <div className={'ctq-fixture-columns' + (tree ? ' is-tree' : '') + (tree && !teamFormat ? ' is-compact-tree' : '')}>
        {rounds.map(round => {
          const rows = matches.filter(m => m.round === round);
          const heading = tree ? ({ 1: 'Final', 2: 'Semifinales', 4: 'Cuartos de final', 8: 'Octavos de final' }[rows.length] ?? `Ronda ${round}`) : `Ronda ${round}`;
          const playing = new Set(rows.flatMap(m => m.participants));
          return <div className="ctq-fixture-column" key={round}><h4>{heading}</h4>
            {!tree && slots.map((slot,i) => !playing.has(i) && <small key={i}>Descansa: {slot.name}</small>)}
            <div className="ctq-fixture-slots">{rows.map(m => <div className="ctq-fixture-cell" key={m.id}>
              <div className="ctq-fixture-match"><small>{m.group !== undefined && `Grupo ${m.group + 1} · `}{teamFormat ? 'Serie' : 'Partido'} {m.id}</small>
                {m.participants.map((slot, i) => <div key={i} className={'fixture-player' + (typeof slot === 'number' && slot === m.winner ? ' won' : '')}>
                  <span className="fixture-player-name">{slot === null ? 'BYE' : slot === undefined ? `Ganador P${m.winners?.[i]}` : preview ? preview.names[slot] : slots[slot].name}</span>{tree && !preview && typeof slot === 'number' && slots[slot].seed && <span className="fixture-seed" title={`Cabeza de serie ${slots[slot].seed}`}>[{slots[slot].seed}]</span>}
                </div>)}
                {games.map((game,i) => {
                  const t = assignments[`${drawId}:${m.id}:${i}`];
                  const score = teamFormat ? series?.[m.id]?.[i]?.score : results[m.id]?.score;
                  const partial = suspended?.[m.id + ':' + i];
                  const partialLabel = partial ? partialScore(partial, props.scoring) : null;
                  const state = score ? 'Finalizado' : partial ? 'Suspendido' : m.participants.some(p => p === null) ? 'BYE' : preview || !m.participants.every(p => typeof p === 'number') ? 'Por definir' : t ? 'Programado' : 'Sin programar';
                  const action = partial ? 'Reanudar partido' : score ? 'Editar resultado' : 'Ingresar resultado';
                  return <div key={i} className={game ? 'fixture-game' : undefined}>
                    {game && <small className="fixture-game-title">{game}</small>}
                    <small className="fixture-game-state">{state}</small>
                    {t && <small>{t.date.split('-').reverse().slice(0,2).join('/')} · {t.time.split('-')[0]} · {t.court}</small>}
                    {score && <strong>{score}</strong>}
                    {partialLabel && <small>Marcador parcial · {partialLabel}</small>}
                    {!preview && onResult && m.participants.every(p => typeof p === 'number') &&
                      <button type="button" className="fixture-pencil" title={action}
                        aria-label={action + ' · ' + (game || 'Partido') + ' ' + m.id}
                        onClick={() => onResult(m.id, i)}><FontAwesomeIcon icon={faPen} aria-hidden="true" /></button>}
                  </div>;
                })}
              </div></div>)}</div></div>;
        })}
        {tree && final && <div className="ctq-fixture-column"><h4>Campeón</h4><div className="ctq-fixture-slots"><div className="ctq-fixture-cell"><div className="ctq-fixture-match champion">
          <FontAwesomeIcon icon={faTrophy}/> {typeof final.winner === 'number' ? slots[final.winner].name : `Ganador P${final.id}`}
        </div></div></div></div>}
      </div>
    </div>
  </section>;
}
