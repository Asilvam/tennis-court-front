import type { Draft } from '../types';

export function participantLabel(draft: Draft | null, index: number) {
    if (!draft) return '';
    if (draft.doubles && !draft.drawn) {
      const names = draft.slots[index].roster?.map(player => player.name.trim()).filter(Boolean);
      if (names?.length) return names.join(' / ');
    }
    if (draft.slots[index].name.trim()) return draft.slots[index].name;
    if (draft.drawn || (draft.participantsFinalizedAt && draft.format === 'elimination')) return 'BYE';
    if (draft.format === 'elimination') return `Cupo ${index + 1}`;
    const perGroup = draft.slots.length / draft.groups;
    return `Grupo ${Math.floor(index / perGroup) + 1} · Cupo ${index % perGroup + 1}`;
}
