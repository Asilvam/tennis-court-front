import { championshipMatches, provisionalFinal } from './roundRobin';
import { matchRoundLabel, resolveMatches, seriesGames, type TeamFormat } from './tournamentDraw';
import { partialScore, type ScoreSheet } from './tennisScore';
import type { ScheduleMatch } from './mastersSchedule';

type Draft = Parameters<typeof championshipMatches>[0] & {
  drawn: boolean; id?: string; title: string; category?: string;
  teamFormat?: TeamFormat; suspended?: Record<string, ScoreSheet>;
};

export function scheduleMatches(draft: Draft): ScheduleMatch[] {
  if (!draft.drawn) return [];
  const results = draft.results ?? {};
  const actual = championshipMatches(draft);
  const preview = draft.format === 'rr' && draft.qualifiers && actual.every(m => m.group !== undefined)
    ? provisionalFinal(draft) : null;
  const resolved = resolveMatches(actual, draft.slots, results);
  if (preview) resolved.push(...resolveMatches(preview.matches, draft.slots, {}));
  const groupIds: string[] = [];
  const lastRound = Math.max(...resolved.map(row => row.round));
  const possibleWinners = new Map<number, number[]>();
  const dependencies = new Map<number, string[]>();
  const schedule: ScheduleMatch[] = [];
  for (const match of resolved) {
    const pending = !!preview && match.group === undefined;
    const possible = match.participants.flatMap((slot, i) => slot === undefined ? possibleWinners.get(match.winners![i]) ?? []
      : slot === null ? [] : [slot]);
    possibleWinners.set(match.id, typeof match.winner === 'number' ? [match.winner] : possible);

    const after = match.winners?.flatMap(id => dependencies.get(id) ?? []) ?? (draft.format === 'rr' && match.group === undefined ? [...groupIds] : []);
    if (match.participants.includes(null)) {
      dependencies.set(match.id, after);
      continue;
    }
    // Any entrant may advance, including a best third from another group.
    const candidates = pending ? draft.slots.map((_,i) => i) : possible;
    const players = candidates.flatMap(index => {
      const team = draft.slots[index];
      return team.roster ? team.roster.map(member => member.name) : [team.name];
    });
    const label = match.participants.map((slot, i) => slot === undefined ? `Ganador ${match.winners![i]}` : pending ? preview!.names[slot!] : draft.slots[slot!].name).join(' vs. ');
    const prefix = [draft.title, draft.category, label].filter(Boolean).join(' · ');
    const suspended = (i: number) => {
      const sheet = draft.suspended?.[match.id + ':' + i];
      if (!sheet) return '';
      const score = partialScore(sheet, draft.scoring);
      return score ? 'Suspendido · ' + score : 'Suspendido';
    };
    const entries = (draft.teamFormat ? seriesGames(draft.teamFormat) : ['']).flatMap((game, i) =>
      [{
        matchId: match.id, gameIndex: i, score: draft.teamFormat ? draft.series?.[match.id]?.[i]?.score : results[match.id]?.score,
        id: `${draft.id ?? 'local'}:${match.id}:${i}`,
        label: [prefix, game, suspended(i)].filter(Boolean).join(' · '),
        stage: [match.group !== undefined ? `Grupo ${match.group + 1}` : '',
          match.group === undefined ? (draft.format === 'rr' && lastRound - match.round === 2 ? 'Cuartos' : matchRoundLabel('elimination', 2 ** lastRound, match.round))
            : matchRoundLabel(draft.format, draft.slots.length, match.round),
          draft.teamFormat ? `Serie ${match.id} · Partido ${i + 1}` : `Partido ${match.id}`].filter(Boolean).join(' · '),
        jornada: { draw: draft.id ?? 'local', round: match.round,
          final: match.group === undefined && match.round === lastRound },
        players, after, pendingGroupStage: pending, provisional: pending || match.participants.includes(undefined),
      }]);
    dependencies.set(match.id, entries.map(entry => entry.id));
    if (match.group !== undefined) groupIds.push(...entries.map(entry => entry.id));
    schedule.push(...entries);
  }
  return schedule;
}
