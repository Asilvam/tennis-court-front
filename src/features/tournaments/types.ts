import type { Format, Player, Replacement, Results, TeamFormat, TeamGame } from './domain/tournamentDraw';
import type { TieDecision } from './domain/roundRobin';
import type { ScoreSheet, ScoringConfig } from './domain/tennisScore';

export type Change = { slot: number; outgoing: string; incoming: string; kind: Replacement; reason: string };
export type Draft = {
  id?: string;
  scoring?: ScoringConfig;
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
