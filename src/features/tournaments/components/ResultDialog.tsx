import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPen, faListOl } from '@fortawesome/free-solid-svg-icons';
import type { Draft } from '../types';
import { resolveMatches, saveMatchResult, seriesResult, seriesGames } from '../domain/tournamentDraw';
import { championshipMatches, finalsStarted, invalidateTies } from '../domain/roundRobin';
import { blankScore, evaluateScore, needsTie, partialScore, type ScoreSheet } from '../domain/tennisScore';
import { savedTurns } from '../services/programmingStorage';

export default function ResultDialog({ item: draft, id, game: gameIndex, close, commit }: {
  item: Draft; id: number; game: number; close: () => void; commit: (next: Draft) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const [error, setError] = useState('');
  const matches = championshipMatches(draft);
  const results = draft.results ?? {};
  const match = resolveMatches(matches, draft.slots, results).find(m => m.id === id)!;
  const existing = draft.teamFormat ? draft.series?.[id]?.[gameIndex] : results[id];
  const key = id + ':' + gameIndex;
  const config = draft.scoring;
  const bestOf = config?.bestOf ?? 3;
  const [sheet, setSheet] = useState<ScoreSheet>(() => {
    const saved = existing?.sheet ?? draft.suspended?.[key];
    const empty = blankScore(config);
    return saved ? { ...saved, sets: empty.sets.map((pair, i) => saved.sets[i] ?? pair),
      breaks: empty.breaks.map((pair, i) => saved.breaks[i] ?? pair) } : empty;
  });
  const suspended = { ...draft.suspended };
  delete suspended[key];
  const drawId = draft.id ?? 'local';
  const turn = savedTurns(drawId)[`${drawId}:${id}:${gameIndex}`];
  const { result: outcome, deciding, error: issue } = evaluateScore(sheet, config);
  const names = match.participants.map(slot => draft.slots[slot!].name);
  const update = (patch: Partial<ScoreSheet>) => { setError(''); setSheet({ ...sheet, ...patch }); };
  const columns = Array.from({ length: bestOf }, (_, i) => i).filter(i => i < bestOf - 1 || bestOf === 1 || deciding).flatMap(i => {
    const superTie = bestOf > 1 && i === bestOf - 1 && (config ? config.decidingSet === 'SUPER_TIEBREAK' : sheet.superTie);
    return [{ i, tie: false, label: superTie ? 'Super TB' : 'Set ' + (i+1) },
      ...(!superTie && needsTie(sheet.sets[i], config) ? [{ i, tie: true, label: (config?.tieBreakPoints === 10 ? 'STB ' : 'TB ') + (i+1) }] : [])];
  });
  return <dialog ref={ref} className="ctq-name-dialog ctq-result" aria-label="Resultado" onCancel={close}>
    <header><span className="score-heading-icon"><FontAwesomeIcon icon={existing ? faPen : faListOl}/></span><h3>{existing ? 'Editar resultado' : 'Ingresar resultado'}</h3></header>
    <form onSubmit={event => {
      event.preventDefault();
      if (!outcome) return;
      const { side, score } = outcome;
      try {
        if (match.group !== undefined && finalsStarted(draft))
          throw Error('La fase final ya comenzó. No se pueden modificar resultados de grupo.');
        if (results[id] && match.participants[side] !== results[id].winner && !draft.teamFormat &&
          matches.some(m => m.winners?.includes(id) && Object.keys(suspended).some(k => k.startsWith(m.id + ':'))))
          throw Error('La ronda siguiente ya tiene un partido suspendido.');
        if (!draft.teamFormat) {
          commit({ ...draft, ...invalidateTies(draft,match.group), suspended, results: saveMatchResult(matches, draft.slots, results, id, { winner: match.participants[side]!, score, sheet }) });
          return;
        }
      const games = [...(draft.series?.[match.id] ?? [])];
      games[gameIndex] = { ...outcome, sheet };
      const result = seriesResult(draft.teamFormat!, games, match.participants as [number, number]);
      const nextResults = result ? saveMatchResult(matches, draft.slots, results, match.id, result) : results;
      const series = { ...draft.series, [match.id]: games };
      if (result && results[match.id] && result.winner !== results[match.id].winner) {
        const before = resolveMatches(matches, draft.slots, results);
        const after = resolveMatches(matches, draft.slots, nextResults);
        if (after.some((next, i) => next.participants.join(':') !== before[i].participants.join(':') &&
          (draft.series?.[next.id]?.some(Boolean) || Object.keys(suspended).some(k => k.startsWith(next.id + ':')))))
          throw Error('No puedes cambiar el ganador: ya hay partidos registrados en una serie posterior.');
      }

        commit({ ...draft, ...invalidateTies(draft,match.group), suspended, results: nextResults, series });
      } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); }
    }}>
      <strong>{draft.title} · {draft.teamFormat ? 'Serie' : 'Partido'} {id} {draft.teamFormat && seriesGames(draft.teamFormat)[gameIndex]}</strong>
      {config && <div className="score-config"><strong>Reglas de puntuación</strong><p>Mejor de {config.bestOf} {config.bestOf === 1 ? 'set' : 'sets'} · {config.gamesPerSet} juegos por set · Tie-break a {config.tieBreakPoints} puntos</p>{config.bestOf > 1 && <p>{config.decidingSet === 'SUPER_TIEBREAK' ? 'Set decisivo: super tie-break' : 'Set decisivo: completo'}</p>}</div>}
      {existing && !existing.sheet && <p>Marcador anterior: {existing.score}</p>}
      {turn && <p>Turno en borrador · {turn.date.split('-').reverse().join('/')} · {turn.time.split('-')[0]} · {turn.court}</p>}
      <div className="score-options">{(['normal','ret','wo'] as const).map((ending,i) =>
        <button type="button" key={ending} aria-pressed={sheet.ending === ending} onClick={() => update({ ending, loser: '' })}>
          {['Partido completo','Retiro','W.O.'][i]}</button>)}</div>
      {sheet.ending !== 'wo' && <>
        {deciding && !config && <div className="score-options">{[false,true].map(superTie =>
          <button type="button" key={String(superTie)} aria-pressed={sheet.superTie === superTie} onClick={() => {
            if (superTie === sheet.superTie) return;
            update({ superTie, sets: [sheet.sets[0],sheet.sets[1],['','']], breaks: [sheet.breaks[0],sheet.breaks[1],['','']] });
          }}>{superTie ? 'Super tie-break' : 'Tercer set'}</button>)}</div>}
        <div className="score-scroll" tabIndex={0} role="region" aria-label="Marcador por sets"><table><thead><tr><th>{draft.teamFormat ? 'Equipos' : draft.doubles ? 'Parejas' : 'Jugadores'}</th>{columns.map(c => <th key={c.label}>{c.label}</th>)}</tr></thead>
          <tbody>{names.map((name, side) => <tr key={side}><th scope="row">{name}</th>
            {columns.map(({i,tie,label}) => <td key={label}><input aria-label={name + ' · ' + label} inputMode="numeric" placeholder="–" maxLength={3}
              value={(tie ? sheet.breaks : sheet.sets)[i][side]} onChange={event => {
                const value = event.target.value;
                if (!/^\d*$/.test(value)) return;
                const next = structuredClone(sheet);
                (tie ? next.breaks : next.sets)[i][side] = value;
                if (!tie && !needsTie(next.sets[i], config)) next.breaks[i] = ['',''];
                if (!config && i < 2 && !evaluateScore(next).deciding) {
                  next.sets[2] = ['','']; next.breaks[2] = ['','']; next.superTie = false;
                }
                update(next);
              }}/></td>)}</tr>)}</tbody></table></div>
      </>}
      {sheet.ending !== 'normal' && <><p>{sheet.ending === 'wo' ? '¿Quién no se presentó?' : '¿Quién se retiró?'}</p>
        <div className="score-options">{names.map((name,i) => <button type="button" key={i}
          aria-pressed={sheet.loser === String(i)} onClick={() => update({ loser: i ? '1' : '0' })}>{name}</button>)}</div></>}
      <p className={outcome ? 'score-outcome' : 'score-feedback'} role="status">{outcome ? 'Ganador: ' + names[outcome.side] + ' · ' + outcome.score : issue}</p>
      {error && <p role="alert">{error}</p>}
      {!existing && !(match.group !== undefined && finalsStarted(draft)) && sheet.ending === 'normal' && !outcome && <button type="button" disabled={!partialScore(sheet, config)}
        onClick={() => { try { commit({ ...draft, suspended: { ...suspended, [key]: sheet } }); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); } }}>Suspender y guardar parcial</button>}
      <footer><button type="button" onClick={close}>Cancelar</button><button disabled={!outcome} className="ap-primary">Guardar resultado</button></footer>
    </form>
  </dialog>;
}
