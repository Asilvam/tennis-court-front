import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { DateTime } from 'luxon';

const roleFor = email => email === 'admin@example.invalid' ? 'admin' : 'user';

export function createNewsFixture(expiresAt = Date.now() + 86400000) {
    const demoToken = ['eyJhbGciOiJub25lIn0', Buffer.from(JSON.stringify({ exp: Math.floor(expiresAt / 1000) })).toString('base64url'), 'demo'].join('.');
    const date = new Date().toISOString();
    const rows = [{
        id: '1', titulo: 'Cancha 2 en mantención', tipo: 'importante', prioridad: 'urgente', estado: 'publicado',
        url: null, resumen: null, publicarDesde: null, publicarHasta: null, fechaPublicacion: date, creadoEn: date, actualizadoEn: date,
    }];
    const rss = { id: 'rss-1', titulo: 'Actualidad del circuito internacional', tipo: 'noticia', prioridad: 'normal',
        origen: 'rss', fuente: 'Punto de Break', fecha: date, resumen: null, url: 'https://example.invalid/tenis', publicarHasta: null };
    const fixture = { rows, requests: [], now: Date.now, failTicker: false, emptyTicker: false, failAfterCreate: false, role: 'admin' };
    const server = createServer(async (req, res) => {
        const origin = req.headers.origin;
        if (origin && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
        res.setHeader('Cache-Control', 'no-store');
        const send = (status, body) => {
            res.writeHead(status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(body));
        };
        if (req.method === 'OPTIONS') return send(204);
        const { pathname, searchParams } = new URL(req.url, 'http://127.0.0.1');
        fixture.requests.push(req.method + ' ' + pathname);
        const now = fixture.now();
        let body = '';
        for await (const chunk of req) body += chunk;
        let payload;
        try { payload = body ? JSON.parse(body) : {}; } catch { return send(400, { message: 'JSON inválido' }); }
        if (pathname === '/auth/login' && req.method === 'POST') {
            if (!['admin@example.invalid', 'socio@example.invalid'].includes(payload.username) || payload.password !== 'ctq-demo')
                return send(401, { message: 'Credenciales de prueba inválidas' });
            fixture.role = roleFor(payload.username);
            return send(200, { accessToken: demoToken, role: fixture.role, namePlayer: 'Usuario de muestra' });
        }
        if (pathname === '/membership-billing/me/access' && req.method === 'GET')
            return req.headers.authorization === 'Bearer ' + demoToken
                ? send(200, { name: 'Usuario de muestra', role: fixture.role, canReserve: true, financiallyRestricted: false })
                : send(401, { message: 'Falta sesión de muestra' });
        if (pathname === '/news-ctq/ticker' && req.method === 'GET') {
            if (fixture.failTicker) return send(503, { message: 'Fallo simulado' });
            if (fixture.emptyTicker) return send(200, { publicaciones: [] });
            const rank = { normal: 0, alta: 1, urgente: 2 };
            const chile = DateTime.fromMillis(now, { zone: 'America/Santiago' });
            const visible = rows.filter(row => row.estado === 'publicado' &&
                (row.vigenciaMensual
                    ? chile.day >= row.vigenciaMensual.desdeDia && chile.day <= row.vigenciaMensual.hastaDia
                    : (!row.publicarDesde || Date.parse(row.publicarDesde) <= now) &&
                      (!row.publicarHasta || Date.parse(row.publicarHasta) > now)));
            visible.sort((a, b) => rank[b.prioridad] - rank[a.prioridad] || b.id.localeCompare(a.id, undefined, { numeric: true }));
            const headlines = visible.map(({ id, titulo, resumen, url, tipo, prioridad, publicarHasta, publicarDesde, fechaPublicacion, vigenciaMensual }) => ({
                id, titulo, resumen, url, tipo, prioridad, origen: 'manual', fuente: 'Club de Tenis Quintero',
                publicarHasta: vigenciaMensual ? chile.set({ day: vigenciaMensual.hastaDia + 1 }).startOf('day').toUTC().toISO() : publicarHasta,
                fecha: publicarDesde ?? fechaPublicacion,
            }));
            return send(200, { publicaciones: [...headlines, rss].slice(0, Number(searchParams.get('limit') ?? 10)) });
        }
        if (pathname === '/news-ctq/admin' || pathname.startsWith('/news-ctq/admin/')) {
            if (req.headers.authorization !== 'Bearer ' + demoToken) return send(401, { message: 'Falta sesión de muestra' });
            if (fixture.role !== 'admin') return send(403, { message: 'Se requiere un administrador activo' });
            if (req.method === 'GET') {
                rows.forEach(row => {
                    if (row.estado === 'publicado' && !row.vigenciaMensual && row.publicarHasta && Date.parse(row.publicarHasta) <= now)
                        row.estado = 'archivado';
                });
                const page = Number(searchParams.get('page') ?? 1);
                const limit = Number(searchParams.get('limit') ?? 10);
                return send(200, { publicaciones: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, limit });
            }
            if (req.method === 'POST') {
                const timestamp = new Date(now).toISOString();
                const row = { ...payload, id: String(rows.length + 1), creadoEn: timestamp, actualizadoEn: timestamp,
                    fechaPublicacion: payload.estado === 'publicado' ? timestamp : null };
                rows.unshift(row);
                if (fixture.failAfterCreate) { fixture.failAfterCreate = false; return req.socket.destroy(); }
                return send(201, row);
            }
            if (req.method === 'PATCH') {
                const row = rows.find(item => pathname.endsWith('/' + item.id));
                if (!row) return send(404, { message: 'No se encontró la publicación' });
                if (payload.estado === 'publicado' && row.estado !== 'publicado') row.fechaPublicacion = new Date(now).toISOString();
                return send(200, Object.assign(row, payload, { actualizadoEn: new Date(now).toISOString() }));
            }
        }
        return send(404, { message: 'Ruta no disponible en la muestra' });
    });
    return Object.assign(fixture, { server });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const port = Number(process.argv[2] ?? 5175);
    createNewsFixture().server.listen(port, '127.0.0.1', () => console.log(`API de muestra: http://127.0.0.1:${port}`));
}
