export interface HomePhoto {
    id: string;
    url: string;
    alt: string;
}

export interface AdminHomePhoto extends HomePhoto {
    from: string | null;
    until: string | null;
    published: boolean;
}

export interface HomeCarouselEditor {
    revision: number;
    photos: AdminHomePhoto[];
    defaults: CarouselDefaults;
}

export interface CarouselDefaults {
    flag: boolean;
    logo: boolean;
}

export const defaultCarouselVisibility: CarouselDefaults = { flag: true, logo: true };
export const carouselPhotoMaxBytes = 10_000_000;
export const carouselPhotoSizeError = 'Cada foto debe pesar hasta 10 MB.';

export interface CarouselBatchPhoto {
    key: string;
    file: File;
    alt: string;
}

export function addCarouselFiles(current: CarouselBatchPhoto[], files: File[]) {
    const next = new Map(current.map(photo => [photo.key, photo]));
    for (const file of files) {
        if (!/\.(jpe?g|png|webp)$/i.test(file.name) || !file.size)
            return { photos: current, error: 'Selecciona una foto válida en formato JPG, PNG o WebP.' };
        if (file.size > carouselPhotoMaxBytes)
            return { photos: current, error: carouselPhotoSizeError };
        const key = JSON.stringify([file.name, file.lastModified, file.size, file.type]);
        if (!next.has(key)) next.set(key, { key, file, alt: '' });
    }
    if (next.size > 5) return { photos: current, error: 'Puedes publicar hasta 5 fotos por tanda.' };
    return { photos: [...next.values()], error: '' };
}

export function isFutureCarouselBatch(from: string | null, today: string) {
    return !!from && from > today;
}

export function defaultCarouselDates(today: string) {
    return { from: today, until: today };
}

export function carouselEndDate(from: string | null, today: string, noExpiration: boolean) {
    if (noExpiration) return null;
    return from && from > today ? from : today;
}

export const defaultHomeSlides = [
    { id: 'flag', url: '/images/new_logo_ctq.png', alt: 'Bandera Club de Tenis Quintero', variant: 'landscape' },
    { id: 'logo', url: '/images/logo_circ_ctq.jpeg', alt: 'Insignia Club de Tenis Quintero', variant: 'circle' },
] as const;

export function homeCarouselSlides(photos: HomePhoto[], failed: ReadonlySet<string> = new Set(),
    defaults = defaultCarouselVisibility) {
    return [...defaultHomeSlides.filter(photo => defaults[photo.id] && !failed.has(photo.id)), ...photos
        .filter(photo => !failed.has(photo.id))
        .map(photo => ({ ...photo, variant: 'photo' as const }))];
}

export function canAdvanceCarousel(input: {
    paused: boolean;
    transitioning: boolean;
    currentReady: boolean;
    nextReady: boolean;
    elapsed: boolean;
}) {
    return !input.paused && !input.transitioning && input.currentReady && input.nextReady && input.elapsed;
}

export function moveCarouselPhoto<T>(photos: T[], index: number, offset: -1 | 1) {
    const target = index + offset;
    if (index < 0 || index >= photos.length || target < 0 || target >= photos.length) return photos;
    const next = [...photos];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
}

export function carouselPhotoStatus(photo: AdminHomePhoto, today: string) {
    if (!photo.published) return 'Oculta';
    if (photo.from && photo.from > today) return 'Programada';
    if (photo.until && photo.until < today) return 'Vencida';
    return 'Visible';
}
