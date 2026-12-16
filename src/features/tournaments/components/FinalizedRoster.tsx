import TournamentSportRoster from './TournamentSportRoster';
import { useEffect, useState } from 'react';
import { loadFinalizedRoster, type FinalizedEntry, type AdminEnrollment, type ClubRanking } from '../services/tournamentApi';
import { LoadingSpinner } from '../../../components/LoadingSpinner';
import SportConfiguration from './SportConfiguration';
import type { Draft } from '../types';

export default function FinalizedRoster({ ranking, rankingFailed, enrollments, id, format, onSave }: { ranking: ClubRanking | null; rankingFailed: boolean; enrollments: AdminEnrollment[]; id: string; modality?: Draft['modality']; format: Draft['format']; onSave: (rows: FinalizedEntry[], groups: number, qualifiers: number, bestNext: boolean) => void }) {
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
  return <section className="ctq-create-section" aria-label="Nómina definitiva">
    {failed ? <><p role="alert">No se pudo consultar la nómina definitiva.</p><button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></> :
      !rows ? <div aria-busy="true"><LoadingSpinner label="Cargando participantes" /></div> :
      <><TournamentSportRoster rows={rows.map(entry => ({ _id: entry.enrollmentId, status: 'ACTIVE', teamName: entry.teamName, payment: { amount: 0, status: 'CONFIRMED' }, participants: entry.participants.map((player, index) => {
        const original = enrollments.find(row => row._id === entry.enrollmentId)?.participants[index];
        return { ...player, email: original?.name === player.name && original.category === player.category ? original.email : '' };
      }) }))} capacity={rows.length} ranking={ranking} rankingFailed={rankingFailed} loading={false} failed={false} finalized format={format} />
      <div style={{ marginTop: '24px' }}><SportConfiguration count={rows.length} format={format} onSave={(groups, qualifiers, bestNext) => onSave(rows, groups, qualifiers, bestNext)} /></div></>}
  </section>;
}
