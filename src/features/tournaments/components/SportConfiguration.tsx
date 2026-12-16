import { useState } from 'react';
import { configureSport, groupOptions } from '../domain/sportConfiguration';
import { finalPreview } from '../domain/roundRobin';
import type { Draft } from '../types';

export default function SportConfiguration({ count, format, onSave }: { count: number; format: Draft['format']; onSave: (groups: number, qualifiers: number, bestNext: boolean) => void }) {
  const [groups, setGroups] = useState(1);
  const [qualifiers, setQualifiers] = useState(0);
  const [bestNext, setBestNext] = useState(false);
  const options = groupOptions(count);
  let config: ReturnType<typeof configureSport> | undefined;
  let error = '';
  try { config = configureSport(format, count, groups, qualifiers, bestNext); }
  catch (cause) { error = cause instanceof Error ? cause.message : 'Configuración inválida.'; }
  return <section className="ctq-create-section" aria-label="Configuración deportiva">
    <h3>Configuración deportiva</h3>
    <p>{count} inscripciones definitivas · {format === 'rr' ? 'Round Robin' : 'Eliminación directa'}</p>
    {format === 'rr' && <div className="ctq-tournaments-fields">
      <label>Grupos<select value={groups} onChange={event => { setGroups(Number(event.target.value)); setQualifiers(0); setBestNext(false); }}>
        {options.map(value => <option key={value} value={value}>{value} · {count / value} participantes por grupo</option>)}
      </select></label>
      <label>Clasificados por grupo<select value={qualifiers} onChange={event => { setQualifiers(Number(event.target.value)); setBestNext(false); }}>
        {Array.from({ length: Math.floor(count / groups) + 1 }, (_, value) => value).map(value => <option key={value} value={value}>{value === 0 ? 'Sin fase final' : value}</option>)}
      </select></label>
      {qualifiers > 0 && <label><input type="checkbox" checked={bestNext} onChange={event => setBestNext(event.target.checked)} /> Mejores siguientes</label>}
    </div>}
    {error ? <p role="alert">{error}</p> : config && <div aria-live="polite">
      {format === 'elimination' ? <p>Cuadro de {config.size} posiciones · {config.byes} BYE</p> : <><p>{groups} grupos de {count / groups} · {count * (count / groups - 1) / 2} partidos de grupos</p><p>{finalPreview(groups, qualifiers, bestNext)}</p></>}
    </div>}
    <button type="button" className="ap-primary" disabled={!config} onClick={() => onSave(groups, qualifiers, bestNext)}>Guardar configuración deportiva</button>
  </section>;
}
