export const carouselReactions = [
    { id: 'like', emoji: '\u{1F44D}', label: 'Me gusta' },
    { id: 'love', emoji: '\u2764\uFE0F', label: 'Me encanta' },
    { id: 'applause', emoji: '\u{1F44F}', label: 'Aplausos' },
    { id: 'fire', emoji: '\u{1F525}', label: 'Genial' },
    { id: 'tennis', emoji: '\u{1F3BE}', label: 'Tenis' },
] as const;

export type CarouselReaction = typeof carouselReactions[number]['id'];
export type ReactionCounts = Record<CarouselReaction, number>;
export type CarouselStats = Record<string, ReactionCounts>;
export type MyCarouselReactions = Partial<Record<string, CarouselReaction | null>>;
export const emptyReactionCounts: ReactionCounts = { like: 0, love: 0, applause: 0, fire: 0, tennis: 0 };

export function toggleCarouselReaction(current: CarouselReaction | null | undefined, chosen: CarouselReaction) {
    return current === chosen ? null : chosen;
}

export function totalCarouselReactions(counts: ReactionCounts = emptyReactionCounts) {
    return carouselReactions.reduce((total, { id }) => total + counts[id], 0);
}
