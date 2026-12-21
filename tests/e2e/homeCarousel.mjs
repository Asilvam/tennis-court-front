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
let boundary = null;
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
                    'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS' };
                if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
                if (url.pathname === '/home-carousel')
                    return route.fulfill({ headers, json: { photos: expired ? [] : photos.filter(photo => photo.published), nextChangeAt: boundary, defaults } });
                assert.ok(request.headers().authorization?.startsWith('Bearer '));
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
            const bounds = await gallery.boundingBox();
            const stage = await gallery.locator('.home-hero__flag-stage').boundingBox();
            assert.equal(bounds.height, stage.height, 'No space remains below the photo');
        }
    };
    assert.equal(await gallery.getByRole('button', { name: 'Foto siguiente' }).count(), 0);
    await gallery.getByRole('button', { name: 'Reanudar carrusel' }).click();
    await page.clock.fastForward(5000);
    await gallery.getByRole('img', { name: 'Insignia Club de Tenis Quintero' }).waitFor();
    await page.clock.fastForward(5000);
    await gallery.getByRole('img', { name: longCaption }).waitFor();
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
    assert.deepEqual(errors, []);
    console.log('OK: carga múltiple, orden, publicación, vigencia y respaldo en Inicio.');
} finally {
    await browser?.close();
    if (fixture.server.listening) await new Promise(resolve => fixture.server.close(resolve));
}
