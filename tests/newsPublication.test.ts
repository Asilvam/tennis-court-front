import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    buildNewsFields, changeNewsStart, headlineRotation, liveHeadlines, monthlyWindow, newsDraft, newsStatus, newsToday, safeHeadlineLink,
    insertNewsTitleEmoji, newsHistoryDates, newsLabels, newsTitleMaxLength, newsTypes,
} from '../src/utils/newsPublication.ts';
import type { AdminPublication, TickerPublication } from '../src/utils/newsPublication.ts';

const now = Date.parse('2026-12-17T14:30:00Z');

test('inserts a recommended emoji at the cursor without replacing text', () => {
    const tennis = '\u{1F3BE}';
    const title = 'Final del club';
    assert.deepEqual(insertNewsTitleEmoji(title, tennis, 6), { title: `Final ${tennis}del club`, cursor: 8 });
    assert.deepEqual(insertNewsTitleEmoji(title, tennis, 0), { title: tennis + title, cursor: 2 });
    assert.deepEqual(insertNewsTitleEmoji('', tennis, 0), { title: tennis, cursor: 2 });
});

test('keeps the full emoji or rejects insertion when the headline limit is reached', () => {
    const rain = '\u{1F327}\uFE0F';
    const title = 'a'.repeat(newsTitleMaxLength - rain.length);
    assert.deepEqual(insertNewsTitleEmoji(title, rain, title.length), {
        title: title + rain, cursor: newsTitleMaxLength,
    });
    assert.equal(insertNewsTitleEmoji(title + 'a', rain, title.length), null);
});

test('all six editorial types keep their label and derive the fixed priority', () => {
    assert.deepEqual(newsTypes.map(type => newsLabels[type]), ['Noticias', 'CTQ', 'Resultados', 'Importante', 'En vivo', 'Aviso']);
    assert.deepEqual(newsTypes.map(tipo => {
        const draft = { ...newsDraft(undefined, now), titulo: 'Titular de prueba', tipo };
        const { fields, errors } = buildNewsFields(draft, undefined, now);
        assert.deepEqual(errors, {});
        assert.equal(fields.tipo, tipo);
        return fields.prioridad;
    }), ['normal', 'normal', 'normal', 'urgente', 'alta', 'normal']);
});

const headline = (id: string, prioridad: TickerPublication['prioridad'] = 'normal',
    origen: TickerPublication['origen'] = 'manual'): TickerPublication => ({
    id, prioridad, titulo: id, resumen: null, url: null, tipo: 'noticia', origen, fuente: origen,
    fecha: '', publicarHasta: null,
});
const headlineIds = (rows: TickerPublication[]) => headlineRotation(rows).map(item => item.id);

test('club rotation preserves urgent and high priority intervals', () => {
    const row = headline;
    const urgent = row('U', 'urgente');
    const highs = [row('A1', 'alta'), row('A2', 'alta')];
    const normals = Array.from({ length: 6 }, (_, index) => row(String(index + 1)));
    const ids = (rows: TickerPublication[]) => headlineRotation(rows).map(item => item.id);
    assert.deepEqual(ids([urgent, ...highs, ...normals]),
        ['U', 'A2', '1', '2', 'U', '3', 'A1', '4', 'U', '5', '6']);
    assert.deepEqual(ids([urgent, highs[0], ...normals.slice(0, 2)]), ['U', 'A1', '1', '2']);
    assert.deepEqual(ids([urgent, highs[0], normals[0]]), ['U', 'A1', '1']);
    assert.deepEqual(ids([...highs, urgent]), ['U', 'A1', 'A2']);
    assert.deepEqual(ids(normals), normals.map(item => item.id));
});

test('opens each block with all club headlines and uses every external news item once', () => {
    const external = Array.from({ length: 8 }, (_, index) => headline(`RSS ${index + 1}`, 'normal', 'rss'));
    const results = ['Final 3ra', 'Final 4ta'].map(id => headline(id));
    assert.deepEqual(headlineIds([external[0], ...results, ...external.slice(1)]), [
        'Final 3ra', 'Final 4ta', 'RSS 1', 'RSS 2', 'RSS 3',
        'Final 3ra', 'Final 4ta', 'RSS 4', 'RSS 5', 'RSS 6',
        'Final 3ra', 'Final 4ta', 'RSS 7', 'RSS 8',
    ]);
});

test('retains the club priority order in each block, even for manually published Noticias', () => {
    const club = [headline('Normal'), headline('Urgente', 'urgente'), headline('En vivo', 'alta')];
    const external = ['Uno', 'Dos', 'Tres', 'Cuatro'].map(id => headline(id, 'normal', 'rss'));
    assert.deepEqual(headlineIds([...club, ...external]), [
        'Urgente', 'En vivo', 'Normal', 'Uno', 'Dos', 'Tres', 'Urgente', 'En vivo', 'Normal', 'Cuatro',
    ]);
});

test('does not repeat external articles, including when there are no club headlines', () => {
    const a = headline('A', 'normal', 'rss');
    const b = headline('B', 'normal', 'rss');
    assert.deepEqual(headlineIds([a, b, a]), ['A', 'B']);
    assert.deepEqual(headlineIds([a, headline('Club'), a, b]), ['Club', 'A', 'B']);
    assert.deepEqual(headlineRotation([]), []);
});

test('monthly drafts default to 1–5, omit unique dates and preview Santiago boundaries', () => {
    const draft = { ...newsDraft(undefined, now), titulo: 'Mensualidad', mensual: true };
    const { fields, errors } = buildNewsFields(draft, undefined, now, true);
    assert.deepEqual(errors, {});
    assert.deepEqual(fields.vigenciaMensual, { desdeDia: 1, hastaDia: 5 });
    assert.equal(fields.publicarDesde, null);
    assert.equal(fields.publicarHasta, null);
    assert.ok(buildNewsFields({ ...draft, desdeDia: '6' }, undefined, now).errors.hastaDia);
    assert.deepEqual(monthlyWindow(1, 5, now), { visible: false, start: '01/01/2027', end: '05/01/2027' });
    assert.equal(monthlyWindow(1, 5, Date.parse('2027-01-06T02:59:59Z'))?.visible, true);
    assert.equal(monthlyWindow(1, 5, Date.parse('2027-01-06T03:00:00Z'))?.start, '01/02/2027');
    const stored: AdminPublication = { ...fields, id: '1', estado: 'publicado', fechaPublicacion: null, creadoEn: '', actualizadoEn: '' };
    assert.equal(newsDraft(stored, now).mensual, true);
    const once = buildNewsFields({ ...newsDraft(stored, now), mensual: false }, stored, now);
    assert.deepEqual(once.errors, {});
    assert.equal(once.fields.vigenciaMensual, null);
});

test('new publications start today in Santiago and run through tomorrow', () => {
    const late = Date.parse('2026-12-18T02:59:00Z');
    const draft = { ...newsDraft(undefined, late), titulo: 'Aviso' };
    assert.equal(draft.publicarDesde, '2026-12-17');
    assert.equal(draft.publicarHasta, '2026-12-18');
    const { fields, errors } = buildNewsFields(draft, undefined, late, true);
    assert.deepEqual(errors, {});
    assert.equal(fields.publicarDesde, '2026-12-17T00:00:00.000-03:00');
    assert.equal(fields.publicarHasta, '2026-12-19T00:00:00.000-03:00');
    assert.ok(Date.parse(fields.publicarDesde!) < late && Date.parse(fields.publicarHasta!) - late > 86400000);
});

test('can schedule a first-to-fifth window, with an exclusive boundary on the sixth', () => {
    const draft = changeNewsStart(newsDraft(undefined, now), '2027-01-01', newsToday(now));
    assert.equal(draft.publicarHasta, '2027-01-01');
    const { fields, errors } = buildNewsFields({
        ...draft, titulo: 'Mensualidad', publicarHasta: '2027-01-05',
    }, undefined, now, true);
    assert.deepEqual(errors, {});
    assert.equal(fields.publicarDesde, '2027-01-01T00:00:00.000-03:00');
    assert.equal(fields.publicarHasta, '2027-01-06T00:00:00.000-03:00');
});

test('uses Chile civil dates across a midnight daylight-saving transition', () => {
    const winter = Date.parse('2026-07-17T12:00Z');
    assert.equal(buildNewsFields({ ...newsDraft(undefined, winter), titulo: 'Aviso' }, undefined, winter).fields.publicarHasta,
        '2026-07-19T00:00:00.000-04:00');
    const { fields } = buildNewsFields({
        ...newsDraft(undefined, winter), titulo: 'Aviso', publicarDesde: '2026-09-05', publicarHasta: '2026-09-05',
    }, undefined, winter);
    assert.equal(fields.publicarHasta, '2026-09-06T01:00:00.000-03:00');
});

const row: AdminPublication = {
    id: '1', titulo: 'Aviso', resumen: null, url: null, tipo: 'aviso', prioridad: 'alta', estado: 'publicado',
    publicarDesde: '2026-12-17T11:00:42.123Z', publicarHasta: '2026-12-17T12:00:00Z',
    fechaPublicacion: '2026-12-17T10:00:00Z', creadoEn: '', actualizadoEn: '',
};

test('history displays the inclusive end date and the days of recurring publications', () => {
    assert.deepEqual(newsHistoryDates({ ...row, publicarHasta: '2026-12-26T03:00:00.000Z' }), {
        from: '17/12/2026', until: '25/12/2026', monthly: false,
    });
    assert.deepEqual(newsHistoryDates({ ...row, vigenciaMensual: { desdeDia: 1, hastaDia: 5 } }), {
        from: 'Día 1', until: 'Día 5', monthly: true,
    });
    assert.equal(newsStatus({ ...row, vigenciaMensual: { desdeDia: 1, hastaDia: 5 } }, now), 'Programado');
});

test('round trips unchanged precise timestamps when editing other fields', () => {
    const draft = newsDraft(row, now);
    assert.equal(draft.publicarDesde, '2026-12-17');
    assert.equal(buildNewsFields({ ...draft, titulo: 'Nuevo título' }, row, now).fields.publicarDesde, row.publicarDesde);
    assert.equal(buildNewsFields(draft, row, now).fields.publicarHasta, row.publicarHasta);
    assert.equal(newsDraft({ ...row, publicarHasta: '2026-12-19T03:00:00Z' }, now).publicarHasta, '2026-12-18');
});

test('validates title, unsafe URLs and date ranges before saving', () => {
    const { errors } = buildNewsFields({
        ...newsDraft(undefined, now), titulo: ' ', url: 'javascript:alert(1)', publicarHasta: '2026-12-17',
    }, undefined, now);
    assert.deepEqual(Object.keys(errors), ['titulo', 'url', 'publicarHasta']);
});

test('rejects impossible calendar days and scheduling in the past', () => {
    const draft = { ...newsDraft(undefined, now), titulo: 'Aviso' };
    assert.ok(buildNewsFields({ ...draft, publicarDesde: '2027-02-30' }, undefined, now).errors.publicarDesde);
    assert.ok(buildNewsFields({ ...draft, publicarDesde: '2026-12-16' }, undefined, now).errors.publicarDesde);
});

test('headline links are internal paths or external HTTPS without credentials', () => {
    assert.equal(safeHeadlineLink('/ranking'), '/ranking');
    assert.equal(safeHeadlineLink('https://example.test'), 'https://example.test/');
    for (const link of ['//example.test', '/\\example.test', 'https://user@example.test', 'javascript:alert(1)', '/foo\0bar'])
        assert.equal(safeHeadlineLink(link), null, link);
});

test('status and ticker expiry use inclusive start and exclusive end', () => {
    const start = Date.parse(row.publicarDesde!);
    const end = Date.parse(row.publicarHasta!);
    assert.equal(newsStatus(row, start - 1), 'Programado');
    assert.equal(newsStatus(row, start), 'Vigente');
    assert.equal(newsStatus(row, end), 'Archivado');
    assert.equal(newsStatus({ ...row, estado: 'archivado' }, start), 'Archivado');
    assert.equal(newsStatus({ ...row, estado: 'borrador' }, start), 'Borrador');
    const headline: TickerPublication = { ...row, origen: 'manual', fuente: 'CTQ', fecha: row.publicarDesde! };
    assert.deepEqual(liveHeadlines([headline], end - 1), [headline]);
    assert.deepEqual(liveHeadlines([headline], end), []);
});
