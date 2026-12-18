import { useEffect, useState } from 'react';
import type { CSSProperties, FocusEvent } from 'react';
import NewsHeadline from './NewsHeadline';
import { getNewsTicker } from '../utils/newsApi';
import { headlineRotation, liveHeadlines } from '../utils/newsPublication';
import type { TickerPublication } from '../utils/newsPublication';
import '../styles/NewsTicker.css';

const refreshMs = 60_000;

function revealFocusedHeadline(event: FocusEvent<HTMLDivElement>) {
    const link = event.target.closest('a:focus-visible');
    const track = event.currentTarget.querySelector('.ctq-news-ticker__track');
    const line = track?.firstElementChild;
    const animation = track?.getAnimations()[0];
    if (!link || !track || !line || !animation) return;
    const viewport = event.currentTarget.getBoundingClientRect();
    const bounds = link.getBoundingClientRect();
    if (bounds.left >= viewport.left && bounds.right <= viewport.right) return;
    const duration = animation.effect?.getComputedTiming().duration;
    if (typeof duration !== 'number' || !line.clientWidth) return;
    const offset = bounds.left - track.getBoundingClientRect().left - 4;
    animation.currentTime = Math.max(0, offset) / line.clientWidth * duration;
}

export default function NewsTicker() {
    const [rows, setRows] = useState<TickerPublication[]>([]);
    const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
    const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
    const [now, setNow] = useState(Date.now);
    const items = headlineRotation(liveHeadlines(rows, now));
    const firstPositions = new Map<string, number>();
    items.forEach((item, index) => { if (!firstPositions.has(item.id)) firstPositions.set(item.id, index); });
    const renderLine = (copy: boolean) => (
        <ul className={copy ? 'ctq-news-ticker__line ctq-news-ticker__copy' : 'ctq-news-ticker__line'} aria-hidden={copy || undefined}
            onMouseDown={copy ? event => { if (event.target instanceof Element && event.target.closest('a')) event.preventDefault(); } : undefined}>
            {items.map((item, index) => (
                <li key={`${item.id}-${index}`} data-repeat={firstPositions.get(item.id) !== index || undefined}
                    aria-hidden={firstPositions.get(item.id) !== index || undefined}>
                    <NewsHeadline headline={item} band tabIndex={copy || firstPositions.get(item.id) !== index ? -1 : undefined} />
                </li>
            ))}
        </ul>
    );

    useEffect(() => {
        const watchVisibility = () => {
            setVisible(document.visibilityState === 'visible');
            setNow(Date.now());
        };
        document.addEventListener('visibilitychange', watchVisibility);
        return () => {
            document.removeEventListener('visibilitychange', watchVisibility);
        };
    }, []);

    useEffect(() => {
        if (!visible) return;
        const controller = new AbortController();
        let timer: number | undefined;
        async function refresh() {
            try {
                const next = await getNewsTicker(controller.signal);
                if (controller.signal.aborted) return;
                setRows(next);
                setPhase('ready');
                setNow(Date.now());
            } catch {
                if (!controller.signal.aborted) {
                    setPhase('error');
                    setNow(Date.now());
                }
            } finally {
                if (!controller.signal.aborted) timer = window.setTimeout(refresh, refreshMs);
            }
        }
        void refresh();
        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [visible]);

    useEffect(() => {
        if (!visible) return;
        const deadlines = rows.map(row => Date.parse(row.publicarHasta ?? '')).filter(date => date > now);
        if (!deadlines.length) return;
        const timer = window.setTimeout(() => setNow(Date.now()), Math.min(2_147_483_647, Math.max(0, Math.min(...deadlines) - Date.now())));
        return () => window.clearTimeout(timer);
    }, [now, rows, visible]);

    return (
        <section className="ctq-news-ticker" aria-label="Titulares del club" tabIndex={items.length ? 0 : undefined}>
            <div className="ctq-news-ticker__story" onFocus={revealFocusedHeadline}>
                {items.length ? (
                    <div className="ctq-news-ticker__track" style={{ '--ctq-news-duration': `${Math.max(20, items.length * 8)}s` } as CSSProperties}>
                        {renderLine(false)}
                        {renderLine(true)}
                    </div>
                ) :
                    <p role="status">{phase === 'loading' ? 'Cargando titulares…' : phase === 'error' ?
                        'No se pudieron cargar las noticias.' : 'Sin titulares por ahora.'}</p>}
                {items.length > 0 && phase === 'error' && <p className="ctq-news-ticker__notice" role="status">Noticias sin actualizar</p>}
            </div>
        </section>
    );
}
