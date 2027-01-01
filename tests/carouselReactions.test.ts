import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carouselReactions, toggleCarouselReaction, totalCarouselReactions } from '../src/utils/carouselReactions.ts';

test('offers exactly the five approved reactions in order', () => {
    assert.deepEqual(carouselReactions.map(({ emoji }) => emoji), ['👍', '❤️', '👏', '🔥', '🎾']);
});

test('selects, switches and removes a reaction when chosen again', () => {
    assert.equal(toggleCarouselReaction(undefined, 'like'), 'like');
    assert.equal(toggleCarouselReaction('like', 'fire'), 'fire');
    assert.equal(toggleCarouselReaction('fire', 'fire'), null);
});

test('sums the five reaction counts and reports zero for a new photo', () => {
    assert.equal(totalCarouselReactions(), 0);
    assert.equal(totalCarouselReactions({ like: 9, love: 1, applause: 3, fire: 7, tennis: 2 }), 22);
});
