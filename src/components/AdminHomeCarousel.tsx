import { useEffect, useRef, useState } from 'react';
import { MdAddPhotoAlternate, MdArrowDownward, MdArrowUpward, MdClose, MdDeleteOutline, MdRefresh, MdSave, MdUpload } from 'react-icons/md';
import Swal from 'sweetalert2';
import { useAuth } from './useAuth';
import NewsDatePicker from './NewsDatePicker';
import { useUnsavedEditorChanges } from '../hooks/useUnsavedCategoryChanges';
import { useVisibleViewport } from '../hooks/useVisibleViewport';
import { confirmDiscardCategoryChanges } from '../utils/categoryConfirmation';
import { addCarouselFiles, carouselEndDate, carouselPhotoStatus, defaultCarouselDates, defaultCarouselVisibility, defaultHomeSlides, isFutureCarouselBatch, moveCarouselPhoto, type AdminHomePhoto, type CarouselBatchPhoto, type HomeCarouselEditor } from '../utils/homeCarousel';
import { carouselError, deleteHomePhoto, getCarouselStats, listHomePhotos, publishHomePhotos, saveHomePhotos } from '../utils/homeCarouselApi';
import { carouselReactions, totalCarouselReactions, type CarouselStats } from '../utils/carouselReactions';
import { newsToday } from '../utils/newsPublication';
import '../styles/AdminNews.css';
import '../styles/AdminHomeCarousel.css';

type Window = Pick<AdminHomePhoto, 'from' | 'until'>;
function BatchThumbnail({ file }: { file: File }) {
    const [url, setUrl] = useState('');
    useEffect(() => {
        const preview = URL.createObjectURL(file);
        setUrl(preview);
        return () => URL.revokeObjectURL(preview);
    }, [file]);
    return url ? <img className="ctq-carousel-admin__batch-thumbnail" src={url} alt="" /> : null;
}

function Dates({ name, value, onChange, disabled }: {
    name: string; value: Window; onChange: (dates: Window) => void; disabled: boolean;
}) {
    const today = newsToday();
    return (
        <div className="ctq-carousel-admin__dates">
            <NewsDatePicker id={`${name}-from`} label="Desde"
                value={value.from ?? ''} min={value.from && value.from < today ? value.from : today}
                today={today} disabled={disabled}
                onChange={date => onChange({ from: date, until: value.until && value.until < date ? date : value.until })} />
            <div className="ctq-carousel-admin__end-date">
                <NewsDatePicker id={`${name}-until`} label="Hasta (inclusive)"
                    value={value.until ?? ''} min={value.from ?? (value.until && value.until < today ? value.until : today)}
                    today={today} disabled={disabled || value.until === null}
                    onChange={date => onChange({ ...value, until: date })} />
                <label className="ctq-carousel-admin__no-expiration">
                    <input type="checkbox" checked={value.until === null} disabled={disabled}
                        onChange={event => onChange({ ...value, until: carouselEndDate(value.from, today, event.target.checked) })} />
                    Sin vencimiento
                </label>
            </div>
        </div>
    );
}

export default function AdminHomeCarousel() {
    const { token } = useAuth();
    const [stored, setStored] = useState<HomeCarouselEditor>();
    const [draft, setDraft] = useState<AdminHomePhoto[]>([]);
    const [defaultDraft, setDefaultDraft] = useState(defaultCarouselVisibility);
    const [selectedId, setSelectedId] = useState<string>();
    const [batch, setBatch] = useState<CarouselBatchPhoto[]>([]);
    const fileInput = useRef<HTMLInputElement>(null);
    const [batchDates, setBatchDates] = useState<Window>(() => defaultCarouselDates(newsToday()));
    const [refreshKey, setRefreshKey] = useState(0);
    const [pending, setPending] = useState<'upload' | 'save' | 'delete'>();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [stats, setStats] = useState<CarouselStats>();
    const [statsError, setStatsError] = useState(false);
    const dirty = !!stored && (stored.defaults.flag !== defaultDraft.flag || stored.defaults.logo !== defaultDraft.logo
        || JSON.stringify(stored.photos) !== JSON.stringify(draft));
    const selected = draft.find(photo => photo.id === selectedId);
    const compact = useVisibleViewport().width <= 760;
    const today = newsToday();
    const scheduled = isFutureCarouselBatch(batchDates.from, today);
    useUnsavedEditorChanges(dirty || batch.length > 0, !!pending, 'home-carousel');

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        listHomePhotos(token, controller.signal).then(result => {
            if (controller.signal.aborted) return;
            setStored(result);
            setDraft(result.photos);
            setDefaultDraft(result.defaults);
            setSelectedId(result.photos[0]?.id);
        }).catch(err => {
            if (!controller.signal.aborted) setError(carouselError(err, 'No se pudo cargar el carrusel.'));
        }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [refreshKey, token]);

    const revision = stored?.revision;
    useEffect(() => {
        if (!token || revision === undefined) return;
        const controller = new AbortController();
        setStatsError(false);
        void getCarouselStats(controller.signal, token).then(result => {
            if (!controller.signal.aborted) setStats(result);
        }).catch(() => {
            if (!controller.signal.aborted) setStatsError(true);
        });
        return () => controller.abort();
    }, [refreshKey, revision, token]);

    const update = (id: string, changes: Partial<Pick<AdminHomePhoto, 'alt' | 'from' | 'until' | 'published'>>) => {
        setNotice('');
        setDraft(previous => previous.map(photo => photo.id === id ? { ...photo, ...changes } : photo));
    };

    async function upload() {
        if (!token || !stored || pending || dirty || !batch.length) return;
        if (batchDates.from && batchDates.until && batchDates.until < batchDates.from) {
            setError('Hasta no puede ser anterior a Desde.');
            return;
        }
        if (batchDates.until && batchDates.until < today) {
            setError('La vigencia de las fotos ya terminó.');
            return;
        }
        setPending('upload');
        setError('');
        setNotice('');
        try {
            const previousIds = new Set(stored.photos.map(photo => photo.id));
            const result = await publishHomePhotos(token, stored.revision, batch.map(photo => photo.file), {
                ...batchDates, descriptions: batch.map(photo => photo.alt.trim()),
            });
            setStored(result);
            setDraft(result.photos);
            setSelectedId(result.photos.find(photo => !previousIds.has(photo.id))?.id);
            setBatch([]);
            setBatchDates(defaultCarouselDates(newsToday()));
            setNotice(scheduled ? 'Fotos programadas.' : 'Fotos publicadas.');
        } catch (err) {
            setError(carouselError(err, 'No se confirmaron las fotos. Recarga el listado antes de intentar otra vez.'));
        } finally { setPending(undefined); }
    }

    async function save() {
        if (!token || !stored || !dirty || pending) return;
        setError('');
        setNotice('');
        const invalid = draft.find(photo => photo.from && photo.until && photo.until < photo.from);
        if (invalid) {
            setSelectedId(invalid.id);
            setError('Hasta no puede ser anterior a Desde.');
            return;
        }
        setPending('save');
        try {
            const result = await saveHomePhotos(token, stored.revision, draft, defaultDraft);
            setStored(result);
            setDraft(result.photos);
            setDefaultDraft(result.defaults);
            setNotice('Carrusel actualizado.');
        } catch (err) {
            setError(carouselError(err, 'No se pudieron guardar los cambios.'));
        } finally { setPending(undefined); }
    }

    async function remove(photo: AdminHomePhoto) {
        if (!token || !stored || dirty || pending) return;
        const confirmation = await Swal.fire({
            title: '¿Eliminar foto?', text: 'Se eliminarán definitivamente la foto y sus reacciones.',
            icon: 'warning', showCancelButton: true, confirmButtonText: 'Eliminar', cancelButtonText: 'Cancelar',
            focusCancel: true,
        });
        if (!confirmation.isConfirmed) return;
        setError('');
        setNotice('');
        setPending('delete');
        try {
            const result = await deleteHomePhoto(token, photo.id, stored.revision);
            setStored(result);
            setDraft(result.photos);
            setSelectedId(result.photos[0]?.id);
            setNotice('Foto eliminada.');
        } catch (err) {
            setError(carouselError(err, 'No se pudo eliminar la foto.'));
        } finally { setPending(undefined); }
    }

    async function refresh() {
        if (dirty && !await confirmDiscardCategoryChanges('reload', 'home-carousel')) return;
        setLoading(true);
        setError('');
        setNotice('');
        setRefreshKey(value => value + 1);
    }

    const editor = selected && (
        <div className="ctq-carousel-admin__editor">
            <img className="ctq-carousel-admin__preview" src={selected.url} alt={selected.alt || 'Vista previa de la foto'} />
            <div className="ctq-carousel-admin__reactions" aria-label="Estadísticas de la foto" role="group">
                {statsError ? <span role="status">No se pudieron actualizar las reacciones.</span>
                    : stats?.[selected.id] ? <>
                        <strong>Reacciones: {totalCarouselReactions(stats[selected.id])}</strong>
                        <div className="ctq-carousel-admin__reaction-counts">
                            {carouselReactions.map(({ id, emoji, label }) =>
                                <span role="img" key={id} aria-label={`${label}: ${stats[selected.id][id]}`} title={label}>
                                    {emoji} {stats[selected.id][id]}
                                </span>)}
                        </div>
                    </> : <span role="status">Cargando reacciones…</span>}
            </div>
            <div className="ctq-news-admin__field">
                <label htmlFor="carousel-alt">Descripción de la foto <small>Opcional</small></label>
                <input id="carousel-alt" className="browser-default" type="text" maxLength={160} value={selected.alt} disabled={!!pending}
                    onChange={event => update(selected.id, { alt: event.target.value })} />
            </div>
            <Dates name="carousel-photo" value={{ from: selected.from, until: selected.until }}
                disabled={!!pending} onChange={dates => update(selected.id, dates)} />
            <div className="ctq-carousel-admin__visibility">
                <label><input type="checkbox" className="browser-default" checked={selected.published} disabled={!!pending}
                    onChange={event => update(selected.id, { published: event.target.checked })} /> Mostrar en Inicio</label>
                <button type="button" className="ctq-news-action" disabled={dirty || !!pending}
                    aria-label="Eliminar foto" title="Eliminar foto" onClick={() => remove(selected)}><MdDeleteOutline aria-hidden="true" /></button>
            </div>
        </div>
    );

    return (
        <main className="ctq-news-admin ctq-carousel-admin">
            <header className="ctq-carousel-admin__top">
                <h1>Carrusel del inicio</h1>
                <div className="ctq-news-admin__actions">
                    <button type="button" className="ctq-news-action" onClick={refresh}
                        disabled={loading || !!pending} title="Recargar" aria-label="Recargar fotos"><MdRefresh aria-hidden="true" /></button>
                    {dirty && <button type="button" className="ctq-news-action ctq-carousel-admin__primary" onClick={save}
                        disabled={!!pending || loading}><MdSave aria-hidden="true" />{pending === 'save' ? 'Guardando...' : 'Guardar cambios'}</button>}
                </div>
            </header>
            {error && <p className="ctq-news-admin__error" role="alert">{error}</p>}
            {notice && <p className="ctq-news-admin__success" role="status">{notice}</p>}
            {loading ? <p role="status">Cargando fotos...</p> : stored && <>
                <section className="ctq-carousel-admin__section" aria-labelledby="carousel-defaults">
                    <h2 id="carousel-defaults">Imágenes predeterminadas</h2>
                    <ul className="ctq-carousel-admin__defaults">
                        {defaultHomeSlides.map(photo => {
                            const name = photo.id === 'flag' ? 'Bandera' : 'Logo';
                            return <li key={photo.id}>
                                <img src={photo.url} alt="" />
                                <div>
                                    <strong>{name}</strong>
                                    <label className="ctq-carousel-admin__visibility-label">
                                        <input type="checkbox" checked={defaultDraft[photo.id]} disabled={!!pending}
                                            aria-label={`Mostrar ${name.toLowerCase()} en Inicio`}
                                            onChange={event => {
                                                const checked = event.target.checked;
                                                setNotice('');
                                                setDefaultDraft(previous => ({ ...previous, [photo.id]: checked }));
                                            }} />
                                        Mostrar en Inicio
                                    </label>
                                </div>
                            </li>;
                        })}
                    </ul>
                </section>
                <section className="ctq-carousel-admin__section" aria-labelledby="carousel-upload">
                    <h2 id="carousel-upload">Agregar fotos</h2>
                    <button type="button" className="ctq-news-action" disabled={dirty || !!pending}
                        onClick={() => fileInput.current?.click()}><MdAddPhotoAlternate aria-hidden="true" />Elegir fotos</button>
                    <input ref={fileInput} id="carousel-files" hidden type="file" multiple accept="image/jpeg,image/png,image/webp"
                        disabled={dirty || !!pending} onChange={event => {
                            const added = addCarouselFiles(batch, Array.from(event.target.files ?? []));
                            setError(added.error);
                            if (!batch.length && added.photos.length) setBatchDates(defaultCarouselDates(newsToday()));
                            setBatch(added.photos);
                            event.target.value = '';
                        }} />
                    {batch.length > 0 && (
                        <div className="ctq-carousel-admin__upload">
                            <ul className="ctq-carousel-admin__batch" aria-label="Fotos seleccionadas">
                                {batch.map((photo, index) => (
                                    <li key={photo.key}>
                                        <BatchThumbnail file={photo.file} />
                                        <div className="ctq-news-admin__field">
                                            <label htmlFor={`carousel-batch-alt-${index}`}>{photo.file.name}</label>
                                            <input id={`carousel-batch-alt-${index}`} type="text" className="browser-default"
                                                placeholder="Descripción (opcional)" aria-label={`Descripción de ${photo.file.name}`}
                                                maxLength={160} disabled={!!pending} value={photo.alt}
                                                onChange={event => {
                                                    const alt = event.target.value;
                                                    setBatch(current => current.map(item => item.key === photo.key ? { ...item, alt } : item));
                                                }} />
                                        </div>
                                        <div className="ctq-carousel-admin__batch-actions">
                                            <button type="button" className="ctq-news-action" disabled={!!pending || index === 0}
                                                title="Subir en el orden" aria-label={`Subir en el orden: ${photo.file.name}`}
                                                onClick={() => setBatch(current => moveCarouselPhoto(current, index, -1))}><MdArrowUpward aria-hidden="true" /></button>
                                            <button type="button" className="ctq-news-action" disabled={!!pending || index === batch.length - 1}
                                                title="Bajar en el orden" aria-label={`Bajar en el orden: ${photo.file.name}`}
                                                onClick={() => setBatch(current => moveCarouselPhoto(current, index, 1))}><MdArrowDownward aria-hidden="true" /></button>
                                            <button type="button" className="ctq-news-action" disabled={!!pending}
                                                title="Quitar foto" aria-label={`Quitar ${photo.file.name}`}
                                                onClick={() => setBatch(current => current.filter(item => item.key !== photo.key))}><MdClose aria-hidden="true" /></button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                            <Dates name="carousel-batch" value={batchDates} onChange={setBatchDates} disabled={!!pending || dirty} />
                            <button type="button" className="ctq-news-action ctq-carousel-admin__primary" disabled={!!pending || dirty}
                                onClick={upload}><MdUpload aria-hidden="true" />{pending === 'upload' ? 'Subiendo...' : scheduled ? 'Programar fotos' : 'Publicar fotos'}</button>
                        </div>
                    )}
                </section>
                <section className="ctq-carousel-admin__section" aria-labelledby="carousel-photos">
                    <h2 id="carousel-photos">Fotos del club</h2>
                    {!draft.length ? <p>No hay fotos propias.</p> : (
                        <div className="ctq-carousel-admin__workspace">
                            <ul className="ctq-carousel-admin__list">
                                {draft.map((photo, index) => {
                                    const label = photo.alt || `Foto ${index + 1}`;
                                    return <li key={photo.id}>
                                        <button type="button" className="ctq-carousel-admin__item" aria-pressed={photo.id === selectedId}
                                            onClick={() => setSelectedId(photo.id)} disabled={!!pending}>
                                            <img src={photo.url} alt="" loading="lazy" />
                                            <span><strong>{label}</strong><small>{carouselPhotoStatus(photo, today)}</small></span>
                                        </button>
                                        <button className="ctq-news-action" type="button" disabled={!!pending || index === 0}
                                            title="Subir en el orden" aria-label={`Subir en el orden: ${label}`}
                                            onClick={() => { setNotice(''); setDraft(current => moveCarouselPhoto(current, index, -1)); }}><MdArrowUpward aria-hidden="true" /></button>
                                        <button className="ctq-news-action" type="button" disabled={!!pending || index === draft.length - 1}
                                            title="Bajar en el orden" aria-label={`Bajar en el orden: ${label}`}
                                            onClick={() => { setNotice(''); setDraft(current => moveCarouselPhoto(current, index, 1)); }}><MdArrowDownward aria-hidden="true" /></button>
                                        {compact && photo.id === selectedId && editor}
                                    </li>;
                                })}
                            </ul>
                            {!compact && editor}
                        </div>
                    )}
                </section>
            </>}
        </main>
    );
}
