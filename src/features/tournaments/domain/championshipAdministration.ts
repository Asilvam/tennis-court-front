import type { Draft } from '../types';
import { championshipMatches } from './roundRobin';
import { resolveMatches, seriesGames } from './tournamentDraw';

export function protectedParticipants(draft: Draft) {
  const results = draft.results ?? {};
  const suspended = Object.keys(draft.suspended ?? {});
  return new Set(resolveMatches(championshipMatches(draft), draft.slots, results)
    .filter(match => results[match.id] || draft.series?.[match.id]?.some(Boolean) || suspended.some(key => key.startsWith(match.id + ':')))
    .flatMap(match => match.participants));
}

export function validateResultTarget(draft: Draft, id: number, game: number) {
  if (!draft.drawn) throw Error('Primero debes sortear el campeonato.');
  const match = resolveMatches(championshipMatches(draft), draft.slots, draft.results ?? {}).find(row => row.id === id);
  if (!match || !match.participants.every(slot => typeof slot === 'number')) throw Error('Los participantes del partido aún no están definidos.');
  const count = draft.teamFormat ? seriesGames(draft.teamFormat).length : 1;
  if (!Number.isInteger(game) || game < 0 || game >= count) throw Error('El partido seleccionado no existe.');
}
