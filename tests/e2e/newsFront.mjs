import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createNewsFixture } from './newsFixture.mjs';

const [base, output, playwrightPath, chromePath] = process.argv.slice(2);
assert(base && output && playwrightPath && chromePath, 'Usage: newsFront.mjs LOCAL_VITE OUTPUT PLAYWRIGHT CHROME');
const origin = new URL(base).origin;
assert.equal(new URL(base).hostname, '127.0.0.1');
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)).href);
const fixture = createNewsFixture(Date.parse('2027-02-01T00:00:00Z'));
fixture.server.listen(0, '127.0.0.1');
await once(fixture.server, 'listening');
const fixtureUrl = 'http://127.0.0.1:' + fixture.server.address().port;
let browser;
const errors = [];
const escaped = [];
const css = await readFile(new URL('../../node_modules/materialize-css/dist/css/materialize.min.css', import.meta.url));
const js = await readFile(new URL('../../node_modules/materialize-css/dist/js/materialize.min.js', import.meta.url));

try {
    await mkdir(output, { recursive: true });
    browser = await chromium.launch({ executablePath: chromePath, headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Tokyo' });
    const routeLocal = async route => {
        const url = new URL(route.request().url());
        if (url.origin === 'http://127.0.0.1:5175') {
            try {
                const response = await route.fetch({ url: fixtureUrl + url.pathname + url.search, maxRetries: 0 });
                return route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': origin } });
            } catch { return route.abort(); }
        }
        if (url.origin === origin) return route.continue();
        if (url.pathname.endsWith('materialize.min.css')) return route.fulfill({ contentType: 'text/css', body: css });
        if (url.pathname.endsWith('materialize.min.js')) return route.fulfill({ contentType: 'text/javascript', body: js });
        if (['fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) return route.abort();
        escaped.push(url.origin);
        return route.abort();
    };
    await context.route('**/*', routeLocal);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    const tickerRegion = page.getByRole('region', { name: 'Titulares del club' });
    const ticker = tickerRegion.locator('.ctq-news-ticker__story');
    const track = ticker.locator('.ctq-news-ticker__track');
    const headlines = ticker.getByRole('listitem');
    const preview = page.getByRole('complementary', { name: 'Vista previa' });
    const alert = page.locator('.ctq-news-admin').getByRole('alert');
    const title = page.getByLabel('Titular', { exact: true });
    const goto = path => page.goto(origin + path);
    const fit = async () => {
        const { scrollWidth, width, offenders } = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            width: innerWidth,
            offenders: [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1)
                .slice(0, 15).map(el => [el.tagName, el.className, el.getBoundingClientRect().right]),
        }));
        assert.ok(scrollWidth <= width + 1, 'Horizontal overflow: ' + JSON.stringify({ scrollWidth, width, offenders }));
    };
    const clock = Date.parse('2026-12-17T14:30:00Z');
    let simulated = clock;
    fixture.now = () => simulated;
    await page.clock.install({ time: new Date(clock) });
    await goto('/');
    await headlines.getByText('Cancha 2 en mantención').waitFor();
    await headlines.getByText('Importante', { exact: true }).waitFor();
    await headlines.getByText('Actualidad del circuito internacional').waitFor();
    assert.equal(await tickerRegion.getByRole('button').count(), 0);
    assert.equal(await track.evaluate(node => getComputedStyle(node).animationName), 'ctq-news-scroll');
    const position = () => track.evaluate(node => node.getBoundingClientRect().left);
    const before = await position();
    await page.waitForFunction(previous => document.querySelector('.ctq-news-ticker__track').getBoundingClientRect().left < previous - 8, before);
    await page.screenshot({ path: resolve(output, 'franja-escritorio.png') });

    await goto('/adminnews');
    await page.waitForURL('**/login');
    await page.getByLabel('Correo Electrónico').fill('admin@example.invalid');
    await page.getByLabel('Contraseña').fill('ctq-demo');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await page.waitForURL(url => url.pathname === '/');
    await page.locator('.dropdown-trigger').click();
    await page.locator('#dropdown1').getByRole('link', { name: 'Publicaciones CTQ' }).click();
    await page.waitForURL('**/adminnews');
    await page.getByRole('heading', { name: 'Publicaciones CTQ' }).waitFor();
    const from = page.locator('#news-publicarDesde');
    const until = page.locator('#news-publicarHasta');
    assert.equal(await from.innerText(), '17/12/2026');
    assert.equal(await until.innerText(), '18/12/2026');
    assert.equal(await page.locator('input[type=datetime-local], input[type=time]').count(), 0);
    await page.getByRole('button', { name: /Cancha 2 en mantención/ }).waitFor();
    await page.getByRole('button', { name: 'Guardar borrador' }).click();
    await page.getByText('Ingresa un titular de 1 a 160 caracteres.').waitFor();
    assert.equal(await title.getAttribute('aria-invalid'), 'true');
    await title.fill('Inscripción de prueba');
    await page.getByLabel('Tipo', { exact: true }).selectOption('aviso');
    await page.getByLabel('Prioridad', { exact: true }).selectOption('urgente');
    await preview.getByText('Inscripción de prueba').waitFor();
    await preview.getByText('Importante', { exact: true }).waitFor();
    assert.equal(fixture.requests.filter(path => path === 'POST /news-ctq/admin').length, 0);
    await page.locator('.ctq-nav__brand').click();
    await page.getByRole('heading', { name: 'Cambios sin guardar' }).waitFor();
    await page.getByRole('button', { name: 'Seguir editando' }).click();
    assert.equal(await title.inputValue(), 'Inscripción de prueba');
    await page.getByRole('button', { name: 'Guardar borrador' }).click();
    await page.getByText('Borrador guardado.', { exact: true }).waitFor();
    assert.equal(fixture.rows[0].estado, 'borrador');
    const start = Date.parse('2027-01-01T03:00:00Z');
    const end = Date.parse('2027-01-06T03:00:00Z');
    const calendar = page.locator('.ctq-news-calendar');
    const day = dayLabel => calendar.locator('.react-datepicker__day').filter({ hasText: new RegExp('^' + dayLabel + '$') })
        .and(calendar.locator('.react-datepicker__day:not(.react-datepicker__day--outside-month)'));
    await from.focus();
    await page.keyboard.press('Enter');
    await calendar.getByRole('heading', { name: 'diciembre 2026' }).waitFor();
    await calendar.getByRole('button', { name: 'Mes siguiente' }).click();
    await calendar.getByRole('heading', { name: 'enero 2027' }).waitFor();
    await day(1).click();
    assert.equal(await from.innerText(), '01/01/2027');
    assert.equal(await until.innerText(), '01/01/2027');
    await until.click();
    await day(5).click();
    assert.equal(await until.innerText(), '05/01/2027');
    await page.getByRole('button', { name: 'Programar', exact: true }).click();
    await page.getByText('Publicación programada.', { exact: true }).waitFor();
    assert.equal(Date.parse(fixture.rows[0].publicarDesde), start, 'Uses Chile, not browser timezone');
    assert.equal(Date.parse(fixture.rows[0].publicarHasta), end);
    await goto('/');
    await headlines.getByText('Cancha 2 en mantención').waitFor();
    assert.equal(await ticker.getByText('Inscripción de prueba').count(), 0);
    simulated = start;
    await page.clock.setSystemTime(new Date(start));
    fixture.failTicker = false;
    await goto('/');
    await headlines.getByText('Inscripción de prueba').waitFor();
    fixture.failTicker = true;
    simulated = end;
    await page.clock.setSystemTime(new Date(end));
    await page.clock.fastForward(61000);
    await ticker.getByText('Noticias sin actualizar').waitFor();
    assert.equal(await ticker.getByText('Inscripción de prueba').count(), 0);
    await headlines.getByText('Cancha 2 en mantención').waitFor();
    fixture.failTicker = false;

    await goto('/adminnews');
    await page.getByRole('button', { name: /Inscripción de prueba.*Vencido/ }).click();
    await page.getByRole('button', { name: 'Archivar', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Archivar', exact: true }).click();
    await page.getByText('Publicación archivada.', { exact: true }).waitFor();
    assert.equal(fixture.rows[0].estado, 'archivado');
    await page.getByRole('button', { name: 'Nueva publicación', exact: true }).click();
    await title.fill('Respuesta perdida de prueba');
    fixture.failAfterCreate = true;
    await page.getByRole('button', { name: 'Guardar borrador' }).click();
    await alert.filter({ hasText: /No se pudo confirmar el envío/ }).waitFor();
    assert.equal(await title.inputValue(), 'Respuesta perdida de prueba');
    assert.equal(await page.getByRole('button', { name: 'Guardar borrador' }).isDisabled(), true);
    assert.equal(fixture.rows.filter(row => row.titulo === 'Respuesta perdida de prueba').length, 1);
    await page.getByRole('button', { name: /Respuesta perdida de prueba/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Descartar/ }).click();
    await page.getByRole('heading', { name: 'Editar publicación' }).waitFor();
    assert.equal(await alert.count(), 0);
    await fit();
    await page.screenshot({ path: resolve(output, 'editor-escritorio.png'), fullPage: true });

    for (const width of [320, 390, 820, 1024]) {
        await page.setViewportSize({ width, height: 844 });
        await fit();
        await until.click();
        await calendar.waitFor();
        const box = await calendar.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1, 'Calendar fits width ' + width);
        await fit();
        if (width === 390) await page.screenshot({ path: resolve(output, 'calendario-movil.png') });
        await page.keyboard.press('Escape');
        await calendar.waitFor({ state: 'hidden' });
    }
    await page.getByRole('button', { name: 'Nueva publicación', exact: true }).click();
    await title.fill('Comunicado inmediato');
    await page.getByLabel('Tipo', { exact: true }).selectOption('resultado');
    await page.getByRole('button', { name: 'Publicar ahora', exact: true }).click();
    await page.getByText('Publicación visible en la franja.', { exact: true }).waitFor();
    assert.equal(fixture.rows[0].estado, 'publicado');
    assert.equal(fixture.rows[0].tipo, 'resultado');
    assert.equal(Date.parse(fixture.rows[0].publicarDesde), end);
    assert.equal(Date.parse(fixture.rows[0].publicarHasta), Date.parse('2027-01-08T03:00:00Z'));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await goto('/');
    await headlines.getByText('Cancha 2 en mantención').waitFor();
    await headlines.getByText('Comunicado inmediato').waitFor();
    await headlines.getByText('Resultados', { exact: true }).waitFor();
    assert.equal(await track.evaluate(node => getComputedStyle(node).animationName), 'none');
    await fit();
    await page.screenshot({ path: resolve(output, 'franja-movil.png'), fullPage: true });
    await goto('/adminnews');
    await title.fill('Recuerda pagar tu mensualidad por la app');
    await page.getByLabel('Tipo', { exact: true }).selectOption('aviso');
    await page.getByLabel('Frecuencia').selectOption('monthly');
    assert.equal(await page.getByLabel('Día inicial').inputValue(), '1');
    assert.equal(await page.getByLabel('Día final (inclusive)').inputValue(), '5');
    await page.getByText('Próxima vigencia: 01/02/2027 al 05/02/2027').waitFor();
    await fit();
    await page.getByRole('button', { name: 'Programar', exact: true }).click();
    await page.getByText('Publicación programada.', { exact: true }).waitFor();
    assert.deepEqual(fixture.rows[0].vigenciaMensual, { desdeDia: 1, hastaDia: 5 });
    assert.equal(fixture.rows[0].publicarHasta, null);
    const memberContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await memberContext.route('**/*', routeLocal);
    const newUser = await memberContext.newPage();
    await newUser.goto(origin + '/adminnews');
    await newUser.waitForURL('**/login');
    await newUser.getByLabel('Correo Electrónico').fill('socio@example.invalid');
    await newUser.getByLabel('Contraseña').fill('ctq-demo');
    await newUser.getByRole('button', { name: 'Ingresar' }).click();
    await newUser.waitForURL(url => url.pathname === '/');
    await newUser.goto(origin + '/adminnews');
    await newUser.waitForURL('**/unauthorized');
    assert.deepEqual(errors, []);
    assert.deepEqual(escaped, []);
    console.log('OK: cinta continua, movimiento reducido, caducidad durante fallo, editor y permisos.');
} finally {
    await browser?.close();
    if (fixture.server.listening) await new Promise(resolve => fixture.server.close(resolve));
}
