import { seedLegacyTeams, restoreDoublesNames } from '../../../utils/tournamentDraw';
import type { Draft } from '../types';

const storageKey = 'ctq-championship-draft-v1';
const archiveKey = 'ctq-championship-list-v1';
export function restore(): Draft | null {
  try {
    const value = localStorage.getItem(storageKey);
    const draft: Draft | null = value ? JSON.parse(value) : null;
    if (draft?.teamFormat && !draft.drawn && !draft.teamSeedsInitialized) {
      return { ...draft, slots: seedLegacyTeams(draft.slots), teamSeedsInitialized: true };
    }
    return draft && restoreDoublesNames(draft);
  } catch { return null; }
}

export function storedDraws(): Draft[] {
  try { return (JSON.parse(localStorage.getItem(archiveKey) ?? '[]') as Draft[]).map(restoreDoublesNames); }
  catch { return []; }
}


export function saveDraft(next: Draft | null) {
  if (next) localStorage.setItem(storageKey, JSON.stringify(next));
  else localStorage.removeItem(storageKey);
}

export function saveDraws(next: Draft[]) {
  localStorage.setItem(archiveKey, JSON.stringify(next));
}
