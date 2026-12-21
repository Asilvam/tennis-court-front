import { useEffect, useId, useMemo, useState } from 'react';
import { getHomeCarousel } from '../utils/homeCarouselApi';
import { defaultCarouselVisibility, homeCarouselSlides, type HomePhoto } from '../utils/homeCarousel';

export default function HomeCarousel() {
    const imageId = useId();
    const [photos, setPhotos] = useState<HomePhoto[]>([]);
    const [defaults, setDefaults] = useState(defaultCarouselVisibility);
    const [failed, setFailed] = useState<Set<string>>(() => new Set());
    const slides = useMemo(() => homeCarouselSlides(photos, failed, defaults), [photos, failed, defaults]);
    const [activeId, setActiveId] = useState('flag');
    const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const activeIndex = Math.max(0, slides.findIndex(photo => photo.id === activeId));
    const active = slides[activeIndex];

    useEffect(() => {
        let controller: AbortController | undefined;
        let timer: number | undefined;
        async function refresh() {
            controller?.abort();
            window.clearTimeout(timer);
            const request = new AbortController();
            controller = request;
            try {
                const result = await getHomeCarousel(request.signal);
                if (request.signal.aborted) return;
                setPhotos(result.photos);
                setDefaults(previous => previous.flag === result.defaults.flag && previous.logo === result.defaults.logo ? previous : result.defaults);
                const boundary = Date.parse(result.nextChangeAt ?? '');
                if (Number.isFinite(boundary))
                    timer = window.setTimeout(() => {
                        if (boundary <= Date.now()) setPhotos([]);
                        void refresh();
                    },
                        Math.min(2_147_483_647, Math.max(1000, boundary - Date.now() + 50)));
            } catch {
                if (!request.signal.aborted) setPhotos([]);
            }
        }
        const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
        void refresh();
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            controller?.abort();
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, []);

    useEffect(() => {
        const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
        const update = () => setPaused(preference.matches);
        preference.addEventListener('change', update);
        return () => preference.removeEventListener('change', update);
    }, []);

    useEffect(() => {
        if (paused || slides.length < 2) return;
        const timer = window.setTimeout(() => setActiveId(slides[(activeIndex + 1) % slides.length].id), 5000);
        return () => window.clearTimeout(timer);
    }, [activeIndex, paused, slides]);

    if (!active) return null;

    return (
        <section className="home-hero__flag" aria-label="Carrusel del club" aria-roledescription="carrusel">
            <div className={`home-hero__flag-stage home-hero__flag-stage--${active.variant}`}>
                    <button type="button" className="home-carousel__image-button"
                        aria-label={slides.length === 1 ? active.alt || 'Foto del club' : paused ? 'Reanudar carrusel' : 'Pausar carrusel'}
                        aria-describedby={active.alt ? imageId : undefined}
                        title={slides.length === 1 ? undefined : paused ? 'Reanudar carrusel' : 'Pausar carrusel'}
                        disabled={slides.length === 1}
                        onClick={() => setPaused(value => !value)}>
                        <img key={active.id} id={imageId} src={active.url} alt={active.alt}
                            className={`home-hero__flag-image home-hero__flag-image--${active.variant} is-active`}
                            onError={active.variant === 'photo' ? () => {
                                setFailed(previous => new Set([...previous, active.id]));
                                setActiveId('flag');
                            } : undefined} />
                    </button>
            </div>
        </section>
    );
}
