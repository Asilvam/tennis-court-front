import type { Format, Player, Replacement, Results, TeamFormat, TeamGame } from '../../utils/tournamentDraw';
import type { TieDecision } from '../../utils/roundRobin';
import type { ScoreSheet } from '../../utils/tennisScore';

export type Change = { slot: number; outgoing: string; incoming: string; kind: Replacement; reason: string };
export type Draft = {
  id?: string;
  title: string; format: Format; groups: number;
  qualifiers?: number;
  bestNext?: boolean;
  tieOrder?: number[];
  decisions?: TieDecision[];
  slots: Player[]; drawn: boolean; changes: Change[];
  results?: Results;
  teamFormat?: TeamFormat;
  doubles?: boolean;
  pairNamesInitialized?: boolean;
  teamSeedsInitialized?: boolean;
  category?: string;
  series?: Record<number, TeamGame[]>;
  suspended?: Record<string, ScoreSheet>;
};
