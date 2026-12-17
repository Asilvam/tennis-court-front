import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPen, faListOl, faFlag, faUserSlash, faPause, faXmark } from '@fortawesome/free-solid-svg-icons';
import type { Draft } from '../types';
import { resolveMatches, saveMatchResult, seriesResult, seriesGames } from '../domain/tournamentDraw';
import { championshipMatches, finalsStarted, invalidateTies } from '../domain/roundRobin';
import { blankScore, scoreEntry, needsTie, partialScore, type ScoreSheet } from '../domain/tennisScore';
import { savedTurns } from '../services/programmingStorage';

type Action = 'ret' | 'wo' | 'pause';
const titles = { ret: 'Retiro', wo: 'Incomparecencia (W.O.)', pause: 'Suspender partido' };
const actionIcons = { ret: faFlag, wo: faUserSlash, pause: faPause };

export function ActionDialog({ action, names, sheet, partial, cancel, confirm }: {
  action: Action; names: string[]; sheet: ScoreSheet; partial: string | null;
  cancel: () => void; confirm: (loser: ScoreSheet['loser']) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [loser, select] = useState<ScoreSheet['loser']>(sheet.ending === action ? sheet.loser : '');
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const pause = action === 'pause';
  return <dialog ref={dialog} className="ctq-name-dialog ctq-result score-action" aria-label={titles[action]} onCancel={cancel}>
    <header>
      <span className="score-heading-icon"><FontAwesomeIcon icon={actionIcons[action]} /></span>
      <h3>{titles[action]}</h3>
      <button type="button" aria-label="Cerrar" title="Cerrar" onClick={cancel}><FontAwesomeIcon icon={faXmark} /></button>
    </header>
    <form onSubmit={event => { event.preventDefault(); if (pause ? partial : loser) confirm(loser); }}>
      {pause ? <>
        <strong>{names.join(' vs. ')}</strong>
        <p>Marcador parcial: {partial}</p>
        <p>Se guardará el marcador para reanudar el partido sin declarar ganador.</p>
      </> : <fieldset>
        <legend>{action === 'ret' ? '¿Quién se retiró?' : '¿Quién no se presentó?'}</legend>
        {names.map((name, i) => <label key={i} className="score-choice">
          <input type="radio" name="loser" checked={loser === String(i)} onChange={() => select(i ? '1' : '0')} />
          {name}
        </label>)}
      </fieldset>}
      <footer><button type="button" onClick={cancel}>Cancelar</button>
        <button className="ap-primary" disabled={pause ? !partial : !loser}>{pause ? 'Suspender' : 'Confirmar'}</button>
      </footer>
    </form>
  </dialog>;
}

export default function ResultDialog({ item: draft, id, game: gameIndex, close, commit }: {
  item: Draft; id: number; game: number; close: () => void; commit: (next: Draft) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const [error, setError] = useState('');
  const [action, setAction] = useState<Action | null>(null);
  const matches = championshipMatches(draft);
  const results = draft.results ?? {};
  const match = resolveMatches(matches, draft.slots, results).find(m => m.id === id)!;
  const existing = draft.teamFormat ? draft.series?.[id]?.[gameIndex] : results[id];
  const key = id + ':' + gameIndex;
  const config = draft.scoring;
  const bestOf = config?.bestOf ?? 3;
  const [editable, setSheet] = useState<ScoreSheet>(() => {
    const saved = existing?.sheet ?? draft.suspended?.[key];
    const empty = blankScore(config);
    return saved ? { ...saved, sets: empty.sets.map((pair, i) => saved.sets[i] ?? pair),
      breaks: empty.breaks.map((pair, i) => saved.breaks[i] ?? pair) } : empty;
  });
  const suspended = { ...draft.suspended };
  delete suspended[key];
  const drawId = draft.id ?? 'local';
  const turn = savedTurns(drawId)[`${drawId}:${id}:${gameIndex}`];
  const { sheet, outcome, deciding, issue, enabledSets } = scoreEntry(editable, config);
  const wo = sheet.ending === 'wo';
  const names = match.participants.map(slot => draft.slots[slot!].name);
  const update = (patch: Partial<ScoreSheet>) => { setError(''); setSheet({ ...editable, ...patch }); };
  const columns = Array.from({ length: bestOf }, (_, i) => i).filter(i => i < bestOf - 1 || bestOf === 1 || deciding).flatMap(i => {
    const superTie = bestOf > 1 && i === bestOf - 1 && (config ? config.decidingSet === 'SUPER_TIEBREAK' : sheet.superTie);
    return [{ i, tie: false, label: superTie ? 'Super TB' : 'Set ' + (i+1) },
      ...(!superTie && needsTie(sheet.sets[i], config) ? [{ i, tie: true, label: (config?.tieBreakPoints === 10 ? 'STB ' : 'TB ') + (i+1) }] : [])];
  });
  const partial = !existing && !outcome && !(match.group !== undefined && finalsStarted(draft))
    ? partialScore(sheet, config) : null;
  return <><dialog ref={ref} className="ctq-name-dialog ctq-result" aria-label="Resultado" onCancel={close}>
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
      {existing && !existing.sheet && <p>Marcador anterior: {existing.score}</p>}
      {turn && <p>{turn.date.split('-').reverse().join('/')} · {turn.time.split('-')[0]} · {turn.court}</p>}
      <div className="score-options score-actions">
        <button type="button" aria-pressed={sheet.ending === 'normal'} onClick={() => update({ ending:'normal', loser:'' })}>Completo</button>
        {(['ret','wo'] as const).map(mode => <button type="button" key={mode} aria-haspopup="dialog"
          aria-pressed={sheet.ending === mode} onClick={() => setAction(mode)}>{mode === 'ret' ? 'Retiro' : 'W.O.'}</button>)}
        <button type="button" aria-haspopup="dialog" disabled={!partial} onClick={() => setAction('pause')}>Suspender</button>
      </div>
        {deciding && !config && <div className="score-options">{[false,true].map(superTie =>
          <button type="button" disabled={wo} key={String(superTie)} aria-pressed={sheet.superTie === superTie} onClick={() => {
            if (superTie === sheet.superTie) return;
            update({ superTie, sets: [sheet.sets[0],sheet.sets[1],['','']], breaks: [sheet.breaks[0],sheet.breaks[1],['','']] });
          }}>{superTie ? 'Super tie-break' : 'Tercer set'}</button>)}</div>}
        <div className="score-scroll" tabIndex={0} role="region" aria-label="Marcador por sets"><table><thead><tr><th>{draft.teamFormat ? 'Equipos' : draft.doubles ? 'Parejas' : 'Jugadores'}</th>{columns.map(c => <th key={c.label}>{c.label}</th>)}</tr></thead>
          <tbody>{names.map((name, side) => <tr key={side}><th scope="row">{name}</th>
            {columns.map(({i,tie,label}) => <td key={label}><input disabled={i >= enabledSets} aria-label={name + ' · ' + label} inputMode="numeric" placeholder="–" maxLength={3}
              value={wo ? '' : (tie ? sheet.breaks : sheet.sets)[i][side]} onChange={event => {
                const value = event.target.value;
                if (!/^\d*$/.test(value)) return;
                const next = structuredClone(editable);
                (tie ? next.breaks : next.sets)[i][side] = value;
                if (!tie && !needsTie(next.sets[i], config)) next.breaks[i] = ['',''];
                update(next);
              }}/></td>)}</tr>)}</tbody></table></div>
      <p className={outcome ? 'score-outcome' : 'score-feedback'} role="status">{outcome ? 'Ganador: ' + names[outcome.side] + ' · ' + outcome.score : issue}</p>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" onClick={close}>Cancelar</button><button disabled={!outcome} className="ap-primary">Guardar resultado</button></footer>
    </form>
  </dialog>
  {action && <ActionDialog action={action} sheet={sheet} names={names} partial={partial}
    cancel={() => setAction(null)} confirm={loser => {
      setAction(null);
      if (action !== 'pause') return update({ ending: action, loser });
      if (!partial) return;
      try { commit({ ...draft, suspended: { ...suspended, [key]: sheet } }); }
      catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); }
    }} />}
  </>;
}
