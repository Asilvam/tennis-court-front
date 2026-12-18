import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    buildNewsFields, changeNewsStart, headlineRotation, liveHeadlines, monthlyWindow, newsDraft, newsStatus, newsToday, safeHeadlineLink,
} from '../src/utils/newsPublication.ts';
import type { AdminPublication, TickerPublication } from '../src/utils/newsPublication.ts';

const now = Date.parse('2026-12-17T14:30:00Z');

test('rotation counts normals including RSS and alternates priority items across loops', () => {
    const row = (id: string, prioridad: TickerPublication['prioridad'] = 'normal'): TickerPublication => ({
        id, prioridad, titulo: id, resumen: null, url: null, tipo: 'noticia', origen: 'rss', fuente: 'RSS',
        fecha: '', publicarHasta: null,
    });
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
    assert.equal(newsStatus(row, end), 'Vencido');
    assert.equal(newsStatus({ ...row, estado: 'archivado' }, start), 'Archivado');
    assert.equal(newsStatus({ ...row, estado: 'borrador' }, start), 'Borrador');
    const headline: TickerPublication = { ...row, origen: 'manual', fuente: 'CTQ', fecha: row.publicarDesde! };
    assert.deepEqual(liveHeadlines([headline], end - 1), [headline]);
    assert.deepEqual(liveHeadlines([headline], end), []);
});
