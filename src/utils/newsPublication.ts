import { DateTime } from 'luxon';

export const newsTypes = ['noticia', 'ctq', 'resultado', 'importante', 'en_vivo', 'aviso'] as const;
export const newsTitleMaxLength = 160;
export type NewsType = (typeof newsTypes)[number];
export type NewsPriority = 'normal' | 'alta' | 'urgente';
export type NewsState = 'borrador' | 'publicado' | 'archivado';

export interface NewsHeadline {
    titulo: string;
    url: string | null;
    tipo: NewsType;
}

export interface TickerPublication extends NewsHeadline {
    prioridad: NewsPriority;
    id: string;
    resumen: string | null;
    origen: 'manual' | 'rss';
    fuente: string;
    fecha: string;
    publicarHasta: string | null;
}

export interface NewsFields {
    titulo: string;
    resumen: string | null;
    url: string | null;
    tipo: NewsType;
    prioridad: NewsPriority;
    publicarDesde: string | null;
    publicarHasta: string | null;
    vigenciaMensual?: { desdeDia: number; hastaDia: number } | null;
}

export interface AdminPublication extends NewsFields {
    id: string;
    estado: NewsState;
    fechaPublicacion: string | null;
    creadoEn: string;
    actualizadoEn: string;
}

export type NewsPayload = NewsFields & { estado?: NewsState };
export type NewsDraft = Omit<NewsFields, 'resumen' | 'url' | 'prioridad' | 'publicarDesde' | 'publicarHasta' | 'vigenciaMensual'> & {
    resumen: string;
    url: string;
    publicarDesde: string;
    publicarHasta: string;
    mensual: boolean;
    desdeDia: string;
    hastaDia: string;
};

export const newsLabels: Record<NewsHeadline['tipo'], string> = {
    ctq: 'CTQ',
    aviso: 'Aviso',
    resultado: 'Resultados',
    noticia: 'Noticias',
    importante: 'Importante',
    en_vivo: 'En vivo',
};

const chile = 'America/Santiago';

export function safeHeadlineLink(raw: string | null): string | null {
    const value = raw?.trim();
    if (!value || /[\s\\]/.test(value) || Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127))
        return null;
    if (value.startsWith('/') && !value.startsWith('//')) return value;
    if (!/^https:\/\//i.test(value)) return null;
    try {
        const url = new URL(value);
        return url.hostname && !url.username && !url.password ? url.href : null;
    } catch {
        return null;
    }
}

export function newsToday(now = Date.now()) {
    return DateTime.fromMillis(now, { zone: chile }).toISODate() ?? '';
}

function chileDay(value: string) {
    const date = DateTime.fromISO(value, { zone: chile });
    return date.isValid && date.toISODate() === value ? date.startOf('day') : null;
}

export function earliestNewsEnd(start: string, today: string) {
    if (!start) return '';
    return start === today ? chileDay(start)?.plus({ days: 1 }).toISODate() ?? '' : start;
}

function inclusiveNewsEnd(value: string) {
    const deadline = DateTime.fromISO(value, { zone: chile });
    // Older publications could end during the day rather than at the next midnight.
    return deadline.equals(deadline.startOf('day')) ? deadline.minus({ days: 1 }) : deadline;
}

export function newsHistoryDates(row: Pick<AdminPublication, 'publicarDesde' | 'publicarHasta' | 'vigenciaMensual'>) {
    if (row.vigenciaMensual)
        return { from: `Día ${row.vigenciaMensual.desdeDia}`, until: `Día ${row.vigenciaMensual.hastaDia}`, monthly: true };
    return {
        from: row.publicarDesde ? formatNewsDate(row.publicarDesde) : 'Sin fecha',
        until: row.publicarHasta ? inclusiveNewsEnd(row.publicarHasta).toFormat('dd/MM/yyyy') : 'Sin fecha',
        monthly: false,
    };
}

export function newsDraft(row?: AdminPublication, now = Date.now()): NewsDraft {
    const today = newsToday(now);
    const useDefaults = !row || row.estado === 'borrador' || !!row.vigenciaMensual;
    const start = row?.publicarDesde ? DateTime.fromISO(row.publicarDesde, { zone: chile }).toISODate() ?? '' :
        useDefaults ? today : '';
    let end = useDefaults ? earliestNewsEnd(start, today) : '';
    if (row?.publicarHasta) end = inclusiveNewsEnd(row.publicarHasta).toISODate() ?? '';
    return {
        titulo: row?.titulo ?? '',
        resumen: row?.resumen ?? '',
        url: row?.url ?? '',
        tipo: row?.tipo ?? 'ctq',
        publicarDesde: start,
        publicarHasta: end,
        mensual: !!row?.vigenciaMensual,
        desdeDia: String(row?.vigenciaMensual?.desdeDia ?? 1),
        hastaDia: String(row?.vigenciaMensual?.hastaDia ?? 5),
    };
}

export function changeNewsStart(draft: NewsDraft, start: string, today: string): NewsDraft {
    const minimum = earliestNewsEnd(start, today);
    const previousMinimum = earliestNewsEnd(draft.publicarDesde, today);
    const end = !draft.publicarHasta || draft.publicarHasta === previousMinimum || draft.publicarHasta < minimum
        ? minimum : draft.publicarHasta;
    return { ...draft, publicarDesde: start, publicarHasta: end };
}

export function insertNewsTitleEmoji(title: string, emoji: string, cursor: number) {
    if (title.length + emoji.length > newsTitleMaxLength) return null;
    const at = Math.max(0, Math.min(cursor, title.length));
    return { title: title.slice(0, at) + emoji + title.slice(at), cursor: at + emoji.length };
}

export function buildNewsFields(draft: NewsDraft, original?: AdminPublication, now = Date.now(), publishing = false) {
    const errors: Partial<Record<keyof NewsDraft, string>> = {};
    const titulo = draft.titulo.trim();
    const resumen = draft.resumen.trim();
    const url = safeHeadlineLink(draft.url);
    if (!titulo || titulo.length > newsTitleMaxLength) errors.titulo = 'Ingresa un titular de 1 a 160 caracteres.';
    if (resumen.length > 500) errors.resumen = 'Usa hasta 500 caracteres.';
    if (draft.url.trim() && (!url || url.length > 2048)) errors.url = 'Usa una ruta interna o un enlace HTTPS válido.';
    const prioridad: NewsPriority = draft.tipo === 'importante' ? 'urgente' : draft.tipo === 'en_vivo' ? 'alta' : 'normal';
    const shared = { titulo, resumen: resumen || null, url, tipo: draft.tipo, prioridad };
    if (draft.mensual) {
        const desdeDia = Number(draft.desdeDia);
        const hastaDia = Number(draft.hastaDia);
        const valid = (day: number) => Number.isInteger(day) && day >= 1 && day <= 28;
        if (!valid(desdeDia)) errors.desdeDia = 'Elige un día entre 1 y 28.';
        if (!valid(hastaDia)) errors.hastaDia = 'Elige un día entre 1 y 28.';
        else if (hastaDia < desdeDia) errors.hastaDia = 'El fin no puede ser anterior al inicio.';
        const fields: NewsFields = { ...shared, publicarDesde: null, publicarHasta: null, vigenciaMensual: { desdeDia, hastaDia } };
        return { fields, errors };
    }
    const initial = newsDraft(original, now);
    const datesChanged = !original || publishing || !!original.vigenciaMensual ||
        draft.publicarDesde !== initial.publicarDesde || draft.publicarHasta !== initial.publicarHasta;
    const date = (field: 'publicarDesde' | 'publicarHasta', nextDay = false) => {
        if (original && !datesChanged && (original.estado !== 'borrador' || original[field])) return original[field];
        const day = chileDay(draft[field]);
        if (!day) {
            errors[field] = 'Elige una fecha válida.';
            return null;
        }
        return (nextDay ? day.plus({ days: 1 }).startOf('day') : day).toISO();
    };
    const publicarDesde = date('publicarDesde');
    const publicarHasta = date('publicarHasta', true);
    if (datesChanged && publicarDesde && publicarHasta) {
        const today = newsToday(now);
        if ((!original || publishing || draft.publicarDesde !== initial.publicarDesde) && draft.publicarDesde < today)
            errors.publicarDesde = 'Elige hoy o una fecha posterior.';
        if (draft.publicarHasta < earliestNewsEnd(draft.publicarDesde, today))
            errors.publicarHasta = draft.publicarDesde === today
                ? 'Si publicas hoy, elige mañana o una fecha posterior.'
                : 'El fin no puede ser anterior al inicio.';
    }
    const fields: NewsFields = { ...shared, publicarDesde, publicarHasta, vigenciaMensual: null };
    return { fields, errors };
}

export function newsStatus(row: AdminPublication, now: number) {
    if (row.estado === 'borrador') return 'Borrador';
    if (row.estado === 'archivado') return 'Archivado';
    if (row.vigenciaMensual)
        return monthlyWindow(row.vigenciaMensual.desdeDia, row.vigenciaMensual.hastaDia, now)?.visible ? 'Vigente' : 'Programado';
    if (row.publicarHasta && Date.parse(row.publicarHasta) <= now) return 'Archivado';
    if (row.publicarDesde && Date.parse(row.publicarDesde) > now) return 'Programado';
    return 'Vigente';
}

export function monthlyWindow(from: number, through: number, now: number) {
    if (!Number.isInteger(from) || !Number.isInteger(through) || from < 1 || through > 28 || through < from) return null;
    const today = DateTime.fromMillis(now, { zone: chile });
    const visible = today.day >= from && today.day <= through;
    const month = today.day > through ? today.plus({ months: 1 }) : today;
    return {
        visible,
        start: month.set({ day: from }).toFormat('dd/MM/yyyy'),
        end: month.set({ day: through }).toFormat('dd/MM/yyyy'),
    };
}

export function formatNewsDate(iso: string) {
    return DateTime.fromISO(iso, { zone: chile }).toFormat('dd/MM/yyyy');
}

export function liveHeadlines(rows: TickerPublication[], now: number) {
    return rows.filter(row => row.publicarHasta === null || Date.parse(row.publicarHasta) > now);
}

function clubHeadlineRotation(rows: TickerPublication[]) {
    const normal = rows.filter(row => row.prioridad === 'normal');
    const urgent = rows.filter(row => row.prioridad === 'urgente');
    const high = rows.filter(row => row.prioridad === 'alta');
    if (!normal.length || (!urgent.length && !high.length)) return [...urgent, ...high, ...normal];

    const groups = [
        { rows: urgent, interval: Math.min(2, normal.length), index: 0 },
        { rows: high, interval: Math.min(3, normal.length), index: 0 },
    ].filter(group => group.rows.length);

    // Complete each interval at the loop boundary, and give every priority item a turn.
    let slots = normal.length;
    while (groups.some(group => slots % (group.interval * group.rows.length) !== 0))
        slots += normal.length;
    const sequence: TickerPublication[] = [];
    for (let slot = 1; slot <= slots; slot++) {
        sequence.push(normal[(slot - 1) % normal.length]);
        for (const group of groups) {
            if (slot % group.interval === 0) sequence.push(group.rows[group.index++ % group.rows.length]);
        }
    }
    return [...sequence.splice(-groups.length), ...sequence];
}

export function headlineRotation(rows: TickerPublication[]) {
    const club = clubHeadlineRotation(rows.filter(row => row.origen === 'manual'));
    const seenExternal = new Set<string>();
    const external = rows.filter(row => {
        if (row.origen !== 'rss' || seenExternal.has(row.id)) return false;
        seenExternal.add(row.id);
        return true;
    });
    if (!club.length) return external;
    if (!external.length) return club;

    const sequence: TickerPublication[] = [];
    for (let index = 0; index < external.length; index += 3)
        sequence.push(...club, ...external.slice(index, index + 3));
    return sequence;
}
