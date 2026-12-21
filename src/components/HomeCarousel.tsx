import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { getHomeCarousel } from '../utils/homeCarouselApi';
import { canAdvanceCarousel, defaultCarouselVisibility, homeCarouselSlides, type HomePhoto } from '../utils/homeCarousel';
import { useAuth } from './useAuth';
import HomeCarouselReactions from './HomeCarouselReactions';

const visibleMs = 5000;
const fadeFallbackMs = 400;

export default function HomeCarousel() {
    const { token } = useAuth();
    const imageId = useId();
    const [photos, setPhotos] = useState<HomePhoto[]>([]);
    const [defaults, setDefaults] = useState(defaultCarouselVisibility);
    const [failed, setFailed] = useState<Set<string>>(() => new Set());
    const slides = useMemo(() => homeCarouselSlides(photos, failed, defaults), [photos, failed, defaults]);
    const [activeId, setActiveId] = useState('flag');
    const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const [paused, setPaused] = useState(reducedMotion);
    const [reactionPaused, setReactionPaused] = useState(false);
    const [loaded, setLoaded] = useState<Set<string>>(() => new Set());
    const [elapsedId, setElapsedId] = useState<string | null>(null);
    const [fadingId, setFadingId] = useState<string | null>(null);
    const activeIndex = Math.max(0, slides.findIndex(photo => photo.id === activeId));
    const active = slides[activeIndex];
    const activeKey = active?.id;
    const currentReady = !!active && loaded.has(active.id);
    const next = currentReady && slides.length > 1 ? slides[(activeIndex + 1) % slides.length] : undefined;
    const nextKey = next?.id;
    const transitioning = !!next && fadingId === next.id;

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
        const update = () => {
            setReducedMotion(preference.matches);
            setElapsedId(null);
            setPaused(preference.matches);
        };
        preference.addEventListener('change', update);
        return () => preference.removeEventListener('change', update);
    }, []);

    useEffect(() => {
        setLoaded(previous => {
            const kept = [...previous].filter(id => id === activeKey || id === nextKey);
            return kept.length === previous.size ? previous : new Set(kept);
        });
    }, [activeKey, nextKey]);

    const hasNext = nextKey !== undefined;
    useEffect(() => {
        if (!activeKey || paused || reactionPaused || transitioning || !currentReady || !hasNext) return;
        const timer = window.setTimeout(() => setElapsedId(activeKey), visibleMs);
        return () => window.clearTimeout(timer);
    }, [activeKey, paused, reactionPaused, transitioning, currentReady, hasNext]);

    const finish = useCallback((id: string) => {
        setActiveId(id);
        setFadingId(null);
        setElapsedId(null);
    }, []);

    useEffect(() => {
        if (!nextKey || !canAdvanceCarousel({
            paused: paused || reactionPaused, transitioning: fadingId !== null, currentReady, nextReady: loaded.has(nextKey), elapsed: elapsedId === activeKey,
        })) return;
        if (reducedMotion) finish(nextKey);
        else setFadingId(nextKey);
    }, [activeKey, currentReady, elapsedId, fadingId, finish, loaded, nextKey, paused, reactionPaused, reducedMotion]);

    const pauseForReactions = useCallback((interaction: boolean) => {
        setReactionPaused(interaction);
        if (interaction) setElapsedId(null);
    }, []);

    useEffect(() => {
        if (!fadingId) return;
        if (!transitioning) {
            setFadingId(null);
            return;
        }
        if (reducedMotion) {
            finish(fadingId);
            return;
        }
        const timer = window.setTimeout(() => finish(fadingId), fadeFallbackMs);
        return () => window.clearTimeout(timer);
    }, [fadingId, finish, reducedMotion, transitioning]);

    async function markLoaded(image: HTMLImageElement, id: string, url: string) {
        await image.decode?.().catch(() => undefined);
        if (!image.isConnected || image.getAttribute('src') !== url || !image.naturalWidth) return;
        setLoaded(previous => previous.has(id) ? previous : new Set([...previous, id]));
    }

    if (!active) return null;

    return (
        <section className="home-hero__flag" aria-label="Carrusel del club" aria-roledescription="carrusel">
            <div className="home-hero__flag-stage">
                <button type="button" className="home-carousel__image-button"
                    aria-label={slides.length === 1 ? active.alt || 'Foto del club' : paused ? 'Reanudar carrusel' : 'Pausar carrusel'}
                    aria-describedby={active.alt ? imageId : undefined}
                    title={slides.length === 1 ? undefined : paused ? 'Reanudar carrusel' : 'Pausar carrusel'}
                    disabled={slides.length === 1}
                    onClick={() => { setElapsedId(null); setPaused(value => !value); }}>
                    {(next ? [active, next] : [active]).map((slide, index) => {
                        const current = index === 0;
                        const incoming = !current && transitioning;
                        return (
                            <span key={slide.id}
                                className={`home-carousel__slide home-carousel__slide--${slide.variant}${current ? ' is-current' : incoming ? ' is-incoming' : ''}`}
                                aria-hidden={current ? undefined : true}
                                onTransitionEnd={event => {
                                    if (incoming && event.target === event.currentTarget && event.propertyName === 'opacity')
                                        finish(slide.id);
                                }}>
                                <img id={current ? imageId : undefined} src={slide.url} alt={current ? slide.alt : ''}
                                    className={`home-hero__flag-image home-hero__flag-image--${slide.variant}`}
                                    onLoad={event => void markLoaded(event.currentTarget, slide.id, slide.url)}
                                    onError={() => setFailed(previous => new Set([...previous, slide.id]))} />
                            </span>
                        );
                    })}
                </button>
                <HomeCarouselReactions key={token ?? 'guest'} token={token}
                    photoId={currentReady && active.variant === 'photo' ? active.id : undefined}
                    photoIds={photos.map(photo => photo.id).sort().join(',')} onInteraction={pauseForReactions} />
            </div>
        </section>
    );
}
