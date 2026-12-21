import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';
import { carouselReactions, toggleCarouselReaction, type CarouselReaction, type CarouselStats, type MyCarouselReactions } from '../utils/carouselReactions';
import { getCarouselStats, getMyCarouselReactions, saveCarouselReaction } from '../utils/homeCarouselApi';

export default function HomeCarouselReactions({ photoId, photoIds, token, onInteraction }: {
    photoId?: string;
    photoIds: string;
    token?: string | null;
    onInteraction: (active: boolean) => void;
}) {
    const [counts, setCounts] = useState<CarouselStats>();
    const [mine, setMine] = useState<MyCarouselReactions>();
    const [error, setError] = useState<{ message: string; photoId?: string }>();
    const [busy, setBusy] = useState(false);
    const pending = useRef<AbortController | null>(null);
    const reading = useRef<AbortController | null>(null);
    const focused = useRef(false);
    const hovered = useRef(false);
    const photoCounts = photoId ? counts?.[photoId] : undefined;
    const canReact = !!(token && mine && photoCounts);

    const refresh = useCallback((clearError = true) => {
        if (pending.current) return;
        reading.current?.abort();
        const request = new AbortController();
        reading.current = request;
        const { signal } = request;
        void getCarouselStats(signal).then(result => {
            if (!signal.aborted) setCounts(result);
        }).catch(() => undefined);
        if (token) void getMyCarouselReactions(token, signal).then(result => {
            if (!signal.aborted) {
                setMine(result);
                if (clearError) setError(undefined);
            }
        }).catch(() => {
            if (!signal.aborted) {
                setMine(undefined);
                setError({ message: 'No se pudieron cargar tus reacciones.' });
            }
        });
    }, [token]);

    useEffect(() => {
        if (!photoIds) return;
        const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
        refresh();
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            reading.current?.abort();
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [photoIds, refresh]);

    useEffect(() => () => {
        pending.current?.abort();
        onInteraction(false);
    }, [onInteraction]);

    useEffect(() => {
        if (!photoId) {
            focused.current = false;
            hovered.current = false;
            onInteraction(false);
        }
    }, [photoId, onInteraction]);

    const syncPause = () => onInteraction(focused.current || hovered.current);

    async function choose(chosen: CarouselReaction) {
        if (!photoId || !token || !mine || !canReact || pending.current) return;
        reading.current?.abort();
        const request = new AbortController();
        pending.current = request;
        setBusy(true);
        setError(undefined);
        let reconcile = false;
        try {
            const result = await saveCarouselReaction(token, photoId, toggleCarouselReaction(mine[photoId], chosen), request.signal);
            if (request.signal.aborted) return;
            setMine(previous => ({ ...previous, [photoId]: result.reaction }));
            setCounts(previous => ({ ...previous, [photoId]: result.counts }));
        } catch (err) {
            if (request.signal.aborted) return;
            const status = axios.isAxiosError(err) ? err.response?.status : undefined;
            if (status === 404) {
                setCounts(previous => {
                    const remaining = { ...previous };
                    delete remaining[photoId];
                    return remaining;
                });
                setError({ photoId, message: 'La foto ya no admite reacciones.' });
            } else if (status === 401 || status === 403) {
                setMine(undefined);
                setError({ message: 'No tienes acceso para reaccionar.' });
            } else {
                setMine(undefined);
                setError({ photoId, message: 'No se pudo confirmar el cambio.' });
                reconcile = true;
            }
        } finally {
            if (!request.signal.aborted) {
                pending.current = null;
                setBusy(false);
                if (reconcile) refresh(false);
            }
        }
    }

    if (!photoIds) return null;
    return (
        <div className="home-carousel__reaction-slot"
            onPointerEnter={event => { if (token && photoId && event.pointerType === 'mouse') { hovered.current = true; syncPause(); } }}
            onPointerLeave={() => { hovered.current = false; syncPause(); }}
            onFocusCapture={() => { focused.current = true; syncPause(); }}
            onBlurCapture={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) { focused.current = false; syncPause(); }
            }}>
            {photoId && <div className="home-carousel__reactions" role="group" aria-label="Reacciones a la foto" aria-busy={busy}>
                {carouselReactions.map(({ id, emoji, label }) => {
                    const count = photoCounts?.[id];
                    const display = <><span aria-hidden="true">{emoji}</span><span>{count ?? '–'}</span></>;
                    const accessibleName = `${label}: ${count === undefined ? 'sin datos' : count}`;
                    return token
                        ? <button type="button" key={id} aria-label={accessibleName} title={label}
                            aria-pressed={!!photoCounts && mine?.[photoId] === id} aria-disabled={busy || !canReact}
                            onClick={() => void choose(id)}>{display}</button>
                        : <span key={id} aria-label={accessibleName} role="img">{display}</span>;
                })}
            </div>}
            <span className="home-carousel__reactions-status" role="status">
                {photoId && error && (!error.photoId || error.photoId === photoId) ? error.message : ''}
            </span>
        </div>
    );
}
