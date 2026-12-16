import { useEffect, useState } from 'react';
import { loadFinalizedRoster, type FinalizedEntry } from '../services/tournamentApi';
import { LoadingSpinner } from '../../../components/LoadingSpinner';
import SportConfiguration from './SportConfiguration';
import type { Draft } from '../types';

export default function FinalizedRoster({ id, modality, format, onSave }: { id: string; modality?: Draft['modality']; format: Draft['format']; onSave: (rows: FinalizedEntry[], groups: number, qualifiers: number, bestNext: boolean) => void }) {
  const [rows, setRows] = useState<FinalizedEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setRows(null); setFailed(false);
    void loadFinalizedRoster(id, controller.signal).then(value => {
      if (!controller.signal.aborted) setRows(value);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id, attempt]);
  const unit = modality === 'TEAMS' ? 'equipos' : modality === 'DOUBLES' ? 'parejas' : 'inscripciones';
  return <section className="ctq-create-section" aria-label="Nómina definitiva">
    <h3>Nómina definitiva</h3>
    {failed ? <><p role="alert">No se pudo consultar la nómina definitiva.</p><button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></> :
      !rows ? <div aria-busy="true"><LoadingSpinner label="Cargando participantes" /></div> :
      <><p role="status">{rows.length} {unit} confirmadas. Nómina de solo lectura.</p>
      <ol className="ctq-tournaments-matches">{rows.map((entry, index) => <li key={entry.enrollmentId}>
        {modality !== 'SINGLES' && <strong>{entry.teamName || (modality === 'DOUBLES' ? 'Pareja ' : 'Inscripción ') + (index + 1)}</strong>}
        {entry.participants.map((player, position) => <div key={position}>{player.name} · {player.category}</div>)}
      </li>)}</ol>
      <SportConfiguration count={rows.length} format={format} onSave={(groups, qualifiers, bestNext) => onSave(rows, groups, qualifiers, bestNext)} /></>}
  </section>;
}
