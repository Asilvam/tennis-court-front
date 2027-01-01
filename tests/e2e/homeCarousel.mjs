import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DateTime } from 'luxon';
import { createNewsFixture } from './newsFixture.mjs';

const [base, output, playwrightPath, chromePath] = process.argv.slice(2);
assert(base && output && playwrightPath && chromePath, 'Usage: homeCarousel.mjs LOCAL_VITE OUTPUT PLAYWRIGHT CHROME');
const origin = new URL(base).origin;
assert.equal(new URL(base).hostname, '127.0.0.1');
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)).href);
const fixture = createNewsFixture();
fixture.server.listen(0, '127.0.0.1');
await once(fixture.server, 'listening');
const fixtureUrl = 'http://127.0.0.1:' + fixture.server.address().port;
const css = await readFile(new URL('../../node_modules/materialize-css/dist/css/materialize.min.css', import.meta.url));
const js = await readFile(new URL('../../node_modules/materialize-css/dist/js/materialize.min.js', import.meta.url));
const file = await readFile(new URL('../../public/images/new_logo_ctq.png', import.meta.url));
let browser;
let revision = 0;
let photos = [];
let defaults = { flag: true, logo: true };
let expired = false;
let galleryReads = 0;
let reactionWrites = 0;
let unavailableReactionId;
let loseReactionResponse = false;
let boundary = null;
const own = {};
const countsFor = id => ({ like: Number(own[id] === 'like'), love: Number(own[id] === 'love'),
    applause: Number(own[id] === 'applause'), fire: Number(own[id] === 'fire'), tennis: Number(own[id] === 'tennis') });
const longCaption = 'Jugadores del club en la premiación del campeonato de verano, junto a sus familias y los socios que acompañaron la final de la temporada.';

try {
    await mkdir(output, { recursive: true });
    browser = await chromium.launch({ executablePath: chromePath, headless: true });
    const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' });
    await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        const request = route.request();
        if (url.origin === 'http://127.0.0.1:5175') {
            if (url.pathname.startsWith('/home-carousel')) {
                const headers = { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'Authorization, Content-Type',
                    'access-control-allow-methods': 'GET, POST, PUT, DELETE, PATCH, OPTIONS' };
                if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
                if (url.pathname === '/home-carousel') {
                    galleryReads++;
                    return route.fulfill({ headers, json: { photos: expired ? [] : photos.filter(photo => photo.published), nextChangeAt: boundary, defaults } });
                }
                if (url.pathname === '/home-carousel/reactions')
                    return route.fulfill({ headers, json: Object.fromEntries((expired ? [] : photos.filter(photo => photo.published))
                        .map(photo => [photo.id, countsFor(photo.id)])) });
                assert.ok(request.headers().authorization?.startsWith('Bearer '));
                if (url.pathname === '/home-carousel/me/reactions') return route.fulfill({ headers, json: own });
                if (url.pathname === '/home-carousel/admin/reactions')
                    return route.fulfill({ headers, json: Object.fromEntries(photos.map(photo => [photo.id, countsFor(photo.id)])) });
                const photoId = /^\/home-carousel\/photos\/([^/]+)\/reaction$/.exec(url.pathname)?.[1];
                if (photoId) {
                    reactionWrites++;
                    if (photoId === unavailableReactionId) return route.fulfill({ status: 404, headers, json: {} });
                    if (request.method() === 'PUT') own[photoId] = request.postDataJSON().reaction;
                    else delete own[photoId];
                    if (loseReactionResponse) {
                        loseReactionResponse = false;
                        return route.fulfill({ status: 503, headers, json: {} });
                    }
                    return route.fulfill({ headers, json: { reaction: own[photoId] ?? null, counts: countsFor(photoId) } });
                }
                if (request.method() === 'POST') {
                    assert.equal(url.searchParams.get('revision'), String(revision));
                    const form = await new Request(url, {
                        method: 'POST', headers: { 'content-type': request.headers()['content-type'] }, body: request.postDataBuffer(),
                    }).formData();
                    assert.deepEqual(form.getAll('photos').map(item => item.name), ['final-b.png', 'final-a.png', 'final-c.png']);
                    const details = JSON.parse(form.get('details'));
                    assert.deepEqual(details.descriptions, [longCaption, 'Final del campeonato', '']);
                    photos = details.descriptions.map((alt, index) => ({
                        id: String(index), url: '/images/new_logo_ctq.png', alt, from: details.from, until: details.until, published: true,
                    }));
                    revision++;
                }
                if (request.method() === 'PATCH') {
                    const payload = request.postDataJSON();
                    assert.equal(payload.revision, revision);
                    defaults = payload.defaults;
                    photos = payload.photos.map(settings => ({ ...photos.find(photo => photo.id === settings.id), ...settings }));
                    revision++;
                }
                return route.fulfill({ headers, json: { revision, photos, defaults } });
            }
            const response = await route.fetch({ url: fixtureUrl + url.pathname + url.search, maxRetries: 0 });
            return route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': origin } });
        }
        if (url.origin === origin) return route.continue();
        if (url.pathname.endsWith('materialize.min.css')) return route.fulfill({ contentType: 'text/css', body: css });
        if (url.pathname.endsWith('materialize.min.js')) return route.fulfill({ contentType: 'text/javascript', body: js });
        return route.abort();
    });

    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/admincarousel');
    await page.waitForURL('**/login');
    await page.getByLabel('Correo Electrónico').fill('admin@example.invalid');
    await page.getByLabel('Contraseña').fill('ctq-demo');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await page.waitForURL(url => url.pathname === '/');
    await page.locator('.dropdown-trigger').click();
    await page.locator('#dropdown1').getByRole('link', { name: 'Carrusel del inicio' }).click();
    await page.waitForURL('**/admincarousel');
    await page.getByText('No hay fotos propias.').waitFor();
    const choose = async ids => {
        const picker = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: 'Elegir fotos' }).click();
        await (await picker).setFiles(ids.map(id => ({ name: `final-${id}.png`, mimeType: 'image/png', buffer: file })));
    };
    await choose(['a']);
    await page.getByLabel('Descripción de final-a.png').fill('Final del campeonato');
    await choose(['b', 'c']);
    const pending = page.getByRole('list', { name: 'Fotos seleccionadas' });
    assert.equal(await pending.locator('img').count(), 3);
    assert.equal(await page.getByLabel('Descripción de final-a.png').inputValue(), 'Final del campeonato');
    await page.getByLabel('Descripción de final-b.png').fill(longCaption);
    await page.getByRole('button', { name: 'Subir en el orden: final-b.png' }).click();
    const today = DateTime.now().setZone('America/Santiago').toFormat('dd/MM/yyyy');
    assert.equal(await page.locator('#carousel-batch-from-value').innerText(), today);
    assert.equal(await page.locator('#carousel-batch-until-value').innerText(), today);
    assert.equal(await page.getByRole('button', { name: /Sin fecha de (inicio|término)/ }).count(), 0);
    const noExpiration = page.getByRole('checkbox', { name: 'Sin vencimiento' });
    await noExpiration.check();
    assert.equal(await page.locator('#carousel-batch-until').isDisabled(), true);
    await noExpiration.uncheck();
    assert.equal(await page.locator('#carousel-batch-until-value').innerText(), today);
    const row = pending.getByRole('listitem').first();
    const descriptionBounds = await row.getByRole('textbox').boundingBox();
    const actionBounds = await row.getByRole('button', { name: 'Quitar final-b.png' }).boundingBox();
    assert.ok(Math.abs(descriptionBounds.y - actionBounds.y) < 2);
    await page.locator('#carousel-batch-from').click();
    await page.getByRole('button', { name: 'Mes siguiente' }).click();
    await page.locator('.ctq-news-calendar .react-datepicker__day:not(.react-datepicker__day--outside-month)')
        .filter({ hasText: /^1$/ }).click();
    await page.getByRole('button', { name: 'Programar fotos' }).waitFor();
    const future = await page.locator('#carousel-batch-from-value').innerText();
    await noExpiration.check();
    await noExpiration.uncheck();
    assert.equal(await page.locator('#carousel-batch-until-value').innerText(), future);
    await page.locator('#carousel-batch-from').click();
    await page.getByRole('button', { name: 'Mes anterior' }).click();
    await page.locator('.ctq-news-calendar .react-datepicker__day--today').click();
    await noExpiration.check();
    assert.equal(await page.getByRole('button', { name: 'Guardar cambios' }).count(), 0);
    await page.getByRole('button', { name: 'Publicar fotos' }).click();
    await page.getByText('Fotos publicadas.').waitFor();
    await page.getByText('Reacciones: 0', { exact: true }).waitFor();
    assert.deepEqual(photos.map(photo => photo.published), [true, true, true]);
    await page.screenshot({ path: resolve(output, 'admin-carrusel-escritorio.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    const selectedRow = page.locator('.ctq-carousel-admin__list li').filter({
        has: page.getByRole('button', { name: new RegExp(longCaption) }),
    });
    await selectedRow.locator('.ctq-carousel-admin__editor').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: resolve(output, 'admin-carrusel-movil.png'), fullPage: true });

    const now = Date.now();
    boundary = new Date(now + 30000).toISOString();
    await page.clock.install({ time: new Date(now) });
    await page.goto(origin + '/');
    const gallery = page.getByRole('region', { name: 'Carrusel del club' });
    await gallery.getByRole('img', { name: 'Bandera Club de Tenis Quintero' }).waitFor();
    assert.equal(await gallery.getByRole('group', { name: 'Reacciones a la foto' }).count(), 0);
    assert.equal(await gallery.locator('figcaption').count(), 0);
    const band = page.locator('.home-news-band');
    await band.waitFor();
    const screenWidths = [390, 1360];
    const bandTop = [];
    for (const width of screenWidths) {
        await page.setViewportSize({ width, height: 900 });
        bandTop.push((await band.boundingBox()).y);
    }
    const assertStableBand = async () => {
        for (const [index, width] of screenWidths.entries()) {
            await page.setViewportSize({ width, height: 900 });
            assert.equal((await band.boundingBox()).y, bandTop[index], `Ticker stays put at ${width}px`);
            assert.equal(await gallery.locator('figcaption').count(), 0);
            const frame = gallery.locator('.home-hero__flag-stage');
            const stage = await frame.boundingBox();
            const image = await frame.locator('.home-carousel__image-button').boundingBox();
            const slot = frame.locator('.home-carousel__reaction-slot');
            const reactions = await slot.boundingBox();
            assert.equal(reactions.y, image.y + image.height, 'The reaction row starts after the image');
            assert.ok(reactions.y + reactions.height <= stage.y + stage.height, 'The row stays inside the frame');
            assert.ok(reactions.x >= stage.x && reactions.x + reactions.width <= stage.x + stage.width);
            assert.equal(await slot.evaluate(element => getComputedStyle(element).borderTopWidth), '0px');
            const group = slot.getByRole('group', { name: 'Reacciones a la foto' });
            if (await group.count()) {
                const buttons = await group.boundingBox();
                assert.equal(buttons.y - (image.y + image.height), 12, '12px above reactions');
                assert.equal(reactions.y + reactions.height - (buttons.y + buttons.height), 12, '12px below reactions');
            }
        }
    };
    assert.equal(await gallery.getByRole('button', { name: 'Foto siguiente' }).count(), 0);
    await gallery.getByRole('button', { name: 'Reanudar carrusel' }).click();
    await page.clock.fastForward(5000);
    await gallery.getByRole('img', { name: 'Insignia Club de Tenis Quintero' }).waitFor();
    assert.equal(await gallery.getByRole('group', { name: 'Reacciones a la foto' }).count(), 0);
    await assertStableBand();
    await page.clock.fastForward(5000);
    await gallery.getByRole('img', { name: longCaption }).waitFor();
    await gallery.getByRole('group', { name: 'Reacciones a la foto' }).waitFor();
    await assertStableBand();
    await page.clock.fastForward(5000);
    await gallery.getByRole('img', { name: 'Final del campeonato' }).waitFor();
    await assertStableBand();
    await page.clock.fastForward(5000);
    assert.equal(await gallery.locator('figcaption').count(), 0);
    await assertStableBand();
    expired = true;
    boundary = null;
    await gallery.getByRole('button', { name: 'Pausar carrusel' }).press('Enter');
    await page.clock.fastForward(16000);
    await gallery.getByRole('img', { name: 'Bandera Club de Tenis Quintero' }).waitFor();
    assert.equal(await gallery.locator('figcaption').count(), 0, 'No caption space is reserved without described photos');
    await page.goto(origin + '/admincarousel');
    const flag = page.getByRole('checkbox', { name: 'Mostrar bandera en Inicio' });
    const logo = page.getByRole('checkbox', { name: 'Mostrar logo en Inicio' });
    assert.equal(await flag.isChecked(), true);
    assert.equal(await logo.isChecked(), true);
    await flag.uncheck();
    await logo.uncheck();
    assert.deepEqual(defaults, { flag: true, logo: true });
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await page.getByText('Carrusel actualizado.').waitFor();
    assert.deepEqual(defaults, { flag: false, logo: false });
    const hiddenCarouselResponse = page.waitForResponse(response => response.url().endsWith('/home-carousel') && response.ok());
    await page.goto(origin + '/');
    await hiddenCarouselResponse;
    await gallery.waitFor({ state: 'detached' });

    // Reproduce a slow next photo, followed by an image that fails.
    expired = false;
    photos = ['Actual', 'Lenta', 'Fallida', 'Siguiente'].map((alt, index) => ({
        id: `fade-${index}`, url: `/__carousel-fixture-${index}.png`, alt, published: true,
    }));
    let releaseNext;
    const delivery = new Promise(resolve => { releaseNext = resolve; });
    await context.route(`${origin}/__carousel-fixture-*.png`, async route => {
        const url = route.request().url();
        if (url.endsWith('-1.png')) await delivery;
        if (url.endsWith('-2.png')) return route.fulfill({ status: 404, body: '' });
        return route.fulfill({ contentType: 'image/png', body: file });
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(origin + '/');
    const loadingLayer = gallery.locator('.home-carousel__slide:not(.is-current)');
    await loadingLayer.waitFor({ state: 'attached' });
    for (const [width, duration] of [[390, '0.2s'], [1360, '0.3s']]) {
        await page.setViewportSize({ width, height: 900 });
        assert.equal(await loadingLayer.evaluate(el => getComputedStyle(el).transitionDuration), duration);
    }
    const currentSlide = gallery.locator('.home-carousel__slide.is-current img');
    await page.clock.fastForward(6500);
    assert.equal(await currentSlide.getAttribute('alt'), 'Actual');
    assert.equal(await currentSlide.evaluate(img => img.complete && img.naturalWidth > 0), true);
    assert.equal(await gallery.locator('.is-incoming').count(), 0);
    releaseNext();
    await gallery.locator('.is-incoming').waitFor();
    assert.equal(await currentSlide.getAttribute('alt'), 'Actual');
    await gallery.getByRole('img', { name: 'Lenta' }).waitFor();
    await page.clock.fastForward(4200);
    assert.equal(await currentSlide.getAttribute('alt'), 'Lenta');
    await page.clock.fastForward(1000);
    await gallery.getByRole('img', { name: 'Siguiente' }).waitFor();
    assert.equal(await gallery.getByRole('img', { name: 'Fallida' }).count(), 0);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reactions = gallery.getByRole('group', { name: 'Reacciones a la foto' });
    const galleryReadsBeforeReactions = galleryReads;
    await reactions.getByRole('button', { name: 'Me gusta: 0' }).click();
    await reactions.getByRole('button', { name: 'Me gusta: 1', pressed: true }).waitFor();
    await reactions.getByRole('button', { name: 'Tenis: 0' }).click();
    await reactions.getByRole('button', { name: 'Tenis: 1', pressed: true }).waitFor();
    await reactions.getByRole('button', { name: 'Me gusta: 0', pressed: false }).waitFor();
    await reactions.getByRole('button', { name: 'Tenis: 1' }).click();
    await reactions.getByRole('button', { name: 'Tenis: 0', pressed: false }).waitFor();
    loseReactionResponse = true;
    const writesBeforeLostResponse = reactionWrites;
    await reactions.getByRole('button', { name: 'Aplausos: 0' }).press('Enter');
    await page.getByText('No se pudo confirmar el cambio.').waitFor();
    await reactions.getByRole('button', { name: 'Aplausos: 1', pressed: true }).waitFor();
    assert.equal(reactionWrites, writesBeforeLostResponse + 1, 'A lost reply is reconciled without replaying the write');
    assert.equal(galleryReads, galleryReadsBeforeReactions, 'Updating counts never reloads gallery metadata');
    for (const width of [390, 1360]) {
        await page.setViewportSize({ width, height: 900 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await page.screenshot({ path: resolve(output, `reacciones-${width}.png`), fullPage: true });
    }
    unavailableReactionId = 'fade-3';
    await reactions.getByRole('button', { name: 'Me gusta: 0' }).click();
    await page.getByText('La foto ya no admite reacciones.').waitFor();
    const unavailable = reactions.getByRole('button', { name: 'Me gusta: sin datos' });
    assert.equal(await unavailable.getAttribute('aria-disabled'), 'true');
    const writesAfterUnavailable = reactionWrites;
    await unavailable.dispatchEvent('click');
    assert.equal(reactionWrites, writesAfterUnavailable);
    assert.equal(await currentSlide.getAttribute('alt'), 'Siguiente');
    assert.equal(galleryReads, galleryReadsBeforeReactions);

    await page.goto(origin + '/admincarousel');
    await page.getByRole('button', { name: /^Siguiente Visible$/ }).click();
    await page.getByText('Reacciones: 1', { exact: true }).waitFor();
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    photos = photos.filter(photo => photo.id === 'fade-3');
    await page.goto(origin + '/');
    await reactions.getByRole('img', { name: 'Aplausos: 1' }).waitFor();
    assert.equal(await reactions.getByRole('button').count(), 0);
    assert.deepEqual(errors, []);
    console.log('OK: carrusel, publicación, transiciones y reacciones públicas, personales y administrativas.');
} finally {
    await browser?.close();
    if (fixture.server.listening) await new Promise(resolve => fixture.server.close(resolve));
}
