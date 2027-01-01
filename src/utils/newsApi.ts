import axios from 'axios';
import type { AdminPublication, NewsPayload, NewsState, TickerPublication } from './newsPublication';

const endpoint = () => `${import.meta.env.VITE_API_URL}/news-ctq`;
const adminConfig = (token: string, signal?: AbortSignal) => ({
    headers: { Authorization: `Bearer ${token}` },
    timeout: 10000,
    signal,
});

export async function getNewsTicker(signal: AbortSignal) {
    const { data } = await axios.get<{ publicaciones: TickerPublication[] }>(`${endpoint()}/ticker`, {
        params: { limit: 10 }, timeout: 10000, signal,
    });
    if (!Array.isArray(data?.publicaciones)) throw new Error('Respuesta de noticias no válida.');
    return data.publicaciones;
}

export async function listNewsPublications(token: string, page: number, signal: AbortSignal) {
    const { data } = await axios.get<{ publicaciones: AdminPublication[]; total: number }>(`${endpoint()}/admin`, {
        ...adminConfig(token, signal), params: { page, limit: 10 },
    });
    if (!Array.isArray(data?.publicaciones) || !Number.isSafeInteger(data.total))
        throw new Error('Respuesta de publicaciones no válida.');
    return data;
}

export async function saveNewsPublication(token: string, fields: NewsPayload, id?: string) {
    const path = `${endpoint()}/admin`;
    const result = id
        ? await axios.patch<AdminPublication>(`${path}/${encodeURIComponent(id)}`, fields, adminConfig(token))
        : await axios.post<AdminPublication>(path, fields, adminConfig(token));
    return result.data;
}

export async function setNewsPublicationState(token: string, id: string, estado: NewsState) {
    const { data } = await axios.patch<AdminPublication>(
        `${endpoint()}/admin/${encodeURIComponent(id)}`, { estado }, adminConfig(token),
    );
    return data;
}

export function newsRequestError(error: unknown, fallback: string) {
    if (!axios.isAxiosError<{ message?: unknown }>(error)) return fallback;
    if (error.response?.status === 401) return 'Tu sesión venció. Vuelve a ingresar.';
    if (error.response?.status === 403) return 'Se requiere una cuenta de administrador activa.';
    const message = error.response?.data?.message;
    if (error.response?.status && error.response.status < 500) {
        if (typeof message === 'string') return message;
        if (Array.isArray(message) && message.every(item => typeof item === 'string')) return message.join(' ');
    }
    return fallback;
}

export function isUncertainNewsWrite(error: unknown) {
    return axios.isAxiosError(error) && (!error.response || error.response.status >= 500);
}
