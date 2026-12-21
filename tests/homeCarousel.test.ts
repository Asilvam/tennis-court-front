import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addCarouselFiles, canAdvanceCarousel, carouselEndDate, carouselPhotoStatus, defaultCarouselDates, defaultHomeSlides, homeCarouselSlides, isFutureCarouselBatch, moveCarouselPhoto, type AdminHomePhoto } from '../src/utils/homeCarousel.ts';

const photo: AdminHomePhoto = {
    id: 'championship', url: '/fixture.jpg', alt: 'Final del campeonato',
    published: true, from: '2027-01-01', until: '2027-01-03',
};

test('always keeps the flag and logo, even if the gallery is empty or a photo fails', () => {
    assert.deepEqual(homeCarouselSlides([]), [...defaultHomeSlides]);
    assert.deepEqual(homeCarouselSlides([photo]).map(slide => slide.id), ['flag', 'logo', 'championship']);
    assert.deepEqual(homeCarouselSlides([photo], new Set(['championship'])), [...defaultHomeSlides]);
});

test('includes only the chosen default images alongside published photos', () => {
    const failed = new Set<string>();
    assert.deepEqual(homeCarouselSlides([photo], failed, { flag: true, logo: false }).map(slide => slide.id), ['flag', 'championship']);
    assert.deepEqual(homeCarouselSlides([photo], failed, { flag: false, logo: true }).map(slide => slide.id), ['logo', 'championship']);
    assert.deepEqual(homeCarouselSlides([photo], failed, { flag: false, logo: false }).map(slide => slide.id), ['championship']);
    assert.deepEqual(homeCarouselSlides([], failed, { flag: false, logo: false }), []);
});

test('advances only after both photos are ready and the current photo has had a full turn', () => {
    const ready = { paused: false, transitioning: false, currentReady: true, nextReady: true, elapsed: true };
    assert.equal(canAdvanceCarousel(ready), true);
    assert.equal(canAdvanceCarousel({ ...ready, currentReady: false }), false);
    assert.equal(canAdvanceCarousel({ ...ready, nextReady: false }), false);
    assert.equal(canAdvanceCarousel({ ...ready, elapsed: false }), false);
    assert.equal(canAdvanceCarousel({ ...ready, paused: true }), false);
    assert.equal(canAdvanceCarousel({ ...ready, transitioning: true }), false);
});

test('moves a photo without mutating the original list', () => {
    const original = ['a', 'b', 'c'];
    assert.deepEqual(moveCarouselPhoto(original, 1, -1), ['b', 'a', 'c']);
    assert.deepEqual(moveCarouselPhoto(original, 1, 1), ['a', 'c', 'b']);
    assert.equal(moveCarouselPhoto(original, 2, 1), original);
    assert.deepEqual(original, ['a', 'b', 'c']);
});

test('shows the configured day as inclusive, without publishing hidden photos', () => {
    assert.equal(carouselPhotoStatus(photo, '2026-12-31'), 'Programada');
    assert.equal(carouselPhotoStatus(photo, '2027-01-03'), 'Visible');
    assert.equal(carouselPhotoStatus(photo, '2027-01-04'), 'Vencida');
    assert.equal(carouselPhotoStatus({ ...photo, published: false }, '2027-01-02'), 'Oculta');
});

test('adds separate selections without resetting pending descriptions or allowing duplicates', () => {
    const a = new File(['a'], 'a.jpg', { lastModified: 10 });
    const b = new File(['b'], 'b.png', { lastModified: 20 });
    const { photos } = addCarouselFiles([], [a]);
    photos[0].alt = 'Primera foto';
    const result = addCarouselFiles(photos, [b, a]);
    assert.equal(result.error, '');
    assert.deepEqual(result.photos.map(item => [item.file.name, item.alt]), [['a.jpg', 'Primera foto'], ['b.png', '']]);
});

test('preserves the current batch when a new selection is invalid or exceeds the batch limit', () => {
    const { photos } = addCarouselFiles([], [new File(['a'], 'a.jpg')]);
    assert.equal(addCarouselFiles(photos, [new File(['b'], 'bad.svg')]).photos, photos);
    const overflow = addCarouselFiles(photos, Array.from({ length: 5 }, (_, index) => new File(['b'], `${index}.jpg`)));
    assert.equal(overflow.photos, photos);
    assert.notEqual(overflow.error, '');
});

test('accepts a 10 MB photo and rejects one byte more without discarding selected photos', () => {
    const limit = addCarouselFiles([], [new File([new Uint8Array(10_000_000)], 'ten.jpg')]);
    assert.equal(limit.error, '');
    const oversized = addCarouselFiles(limit.photos, [new File([new Uint8Array(10_000_001)], 'oversize.jpg')]);
    assert.equal(oversized.error, 'Cada foto debe pesar hasta 10 MB.');
    assert.equal(oversized.photos, limit.photos);
});

test('only schedules when the start is after the current Santiago day', () => {
    assert.equal(isFutureCarouselBatch('2027-01-02', '2027-01-01'), true);
    assert.equal(isFutureCarouselBatch('2027-01-01', '2027-01-01'), false);
    assert.equal(isFutureCarouselBatch(null, '2027-01-01'), false);
});

test('a new batch starts and ends on the current Santiago day', () => {
    assert.deepEqual(defaultCarouselDates('2026-12-20'), { from: '2026-12-20', until: '2026-12-20' });
});

test('no expiration removes the end date; restoring it respects the start date', () => {
    assert.equal(carouselEndDate('2026-12-20', '2026-12-20', true), null);
    assert.equal(carouselEndDate('2026-12-19', '2026-12-20', false), '2026-12-20');
    assert.equal(carouselEndDate(null, '2026-12-20', false), '2026-12-20');
    assert.equal(carouselEndDate('2026-12-24', '2026-12-20', false), '2026-12-24');
});
