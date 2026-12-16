import type { Format, Player, Replacement, Results, TeamFormat, TeamGame } from './domain/tournamentDraw';
import type { TieDecision } from './domain/roundRobin';
import type { ScoreSheet, ScoringConfig } from './domain/tennisScore';

export type Change = { slot: number; outgoing: string; incoming: string; kind: Replacement; reason: string };
export type RegistrationConfig = {
  enabled: boolean;
  allowExternal: boolean;
  opensAt?: string;
  closesAt?: string;
  memberFee: number;
  externalFee: number;
  paymentMethods: ('MERCADO_PAGO' | 'BANK_TRANSFER')[];
};
export type TeamComposition = { mode: 'SINGLE' | 'MIXED' | 'QUOTA'; allowedCategories: string[]; quotas?: { category: string; count: number }[] };
export type Draft = {
  sportRevision?: number;
  teamComposition?: TeamComposition;
  visibility?: 'PUBLIC' | 'MEMBERS';
  registration?: RegistrationConfig;
  startsAt?: string;
  endsAt?: string;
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
