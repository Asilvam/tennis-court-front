import axios from 'axios';
import { carouselPhotoSizeError, defaultCarouselVisibility, type AdminHomePhoto, type CarouselDefaults, type HomeCarouselEditor, type HomePhoto } from './homeCarousel';
import type { CarouselReaction, CarouselStats, MyCarouselReactions, ReactionCounts } from './carouselReactions';

const endpoint = () => `${import.meta.env.VITE_API_URL}/home-carousel`;
const admin = (token: string, signal?: AbortSignal) => ({
    headers: { Authorization: `Bearer ${token}` }, timeout: 15000, signal,
});

export async function getCarouselStats(signal: AbortSignal, token?: string) {
    const { data } = await axios.get<CarouselStats>(`${endpoint()}/${token ? 'admin/' : ''}reactions`,
        token ? admin(token, signal) : { signal, timeout: 10000 });
    return data;
}

export async function getMyCarouselReactions(token: string, signal: AbortSignal) {
    const { data } = await axios.get<MyCarouselReactions>(`${endpoint()}/me/reactions`, admin(token, signal));
    return data;
}

export async function saveCarouselReaction(token: string, id: string, reaction: CarouselReaction | null, signal: AbortSignal) {
    const url = `${endpoint()}/photos/${encodeURIComponent(id)}/reaction`;
    const options = admin(token, signal);
    const response = reaction === null
        ? await axios.delete<{ reaction: null; counts: ReactionCounts }>(url, options)
        : await axios.put<{ reaction: CarouselReaction; counts: ReactionCounts }>(url, { reaction }, options);
    return response.data;
}

export async function getHomeCarousel(signal: AbortSignal) {
    const { data } = await axios.get<{ photos: HomePhoto[]; nextChangeAt: string | null; defaults?: CarouselDefaults }>(
        endpoint(), { signal, timeout: 10000 });
    if (!Array.isArray(data?.photos)) throw new Error('Respuesta del carrusel no válida.');
    return { ...data, defaults: data.defaults ?? defaultCarouselVisibility };
}

export async function listHomePhotos(token: string, signal?: AbortSignal) {
    const { data } = await axios.get<HomeCarouselEditor>(`${endpoint()}/admin`, admin(token, signal));
    if (!Array.isArray(data?.photos) || !Number.isInteger(data.revision)) throw new Error('Respuesta del carrusel no válida.');
    return { ...data, defaults: data.defaults ?? defaultCarouselVisibility };
}

export async function publishHomePhotos(token: string, revision: number, files: File[],
    details: { descriptions: string[]; from: string | null; until: string | null }) {
    const body = new FormData();
    files.forEach(file => body.append('photos', file));
    body.append('details', JSON.stringify(details));
    const { data } = await axios.post<HomeCarouselEditor>(`${endpoint()}/admin/photos`, body, {
        ...admin(token), timeout: 90000, params: { revision },
    });
    return { ...data, defaults: data.defaults ?? defaultCarouselVisibility };
}

export async function saveHomePhotos(token: string, revision: number, photos: AdminHomePhoto[], defaults: CarouselDefaults) {
    const settings = photos.map(({ id, alt, from, until, published }) => ({ id, alt, from, until, published }));
    const { data } = await axios.patch<HomeCarouselEditor>(`${endpoint()}/admin`, { revision, photos: settings, defaults }, admin(token));
    return data;
}

export async function deleteHomePhoto(token: string, id: string, revision: number) {
    const { data } = await axios.delete<HomeCarouselEditor>(`${endpoint()}/admin/photos/${encodeURIComponent(id)}`, {
        ...admin(token), params: { revision },
    });
    return { ...data, defaults: data.defaults ?? defaultCarouselVisibility };
}

export function carouselError(error: unknown, fallback: string) {
    if (!axios.isAxiosError(error)) return fallback;
    if (error.response?.status === 413) return carouselPhotoSizeError;
    const message = error.response?.data?.message;
    return typeof message === 'string' ? message : fallback;
}
