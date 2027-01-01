import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { MdAdd, MdArchive, MdChevronLeft, MdChevronRight, MdEdit, MdPause, MdPlayArrow, MdRefresh } from 'react-icons/md';
import Swal from 'sweetalert2';
import { useUnsavedEditorChanges } from '../hooks/useUnsavedCategoryChanges';
import { confirmDiscardCategoryChanges } from '../utils/categoryConfirmation';
import { isUncertainNewsWrite, listNewsPublications, newsRequestError, saveNewsPublication, setNewsPublicationState } from '../utils/newsApi';
import {
    buildNewsFields, changeNewsStart, earliestNewsEnd, monthlyWindow, newsDraft, newsHistoryDates, newsLabels, newsStatus,
    insertNewsTitleEmoji, newsTitleMaxLength, newsToday, newsTypes,
} from '../utils/newsPublication';
import type { AdminPublication, NewsDraft, NewsPayload } from '../utils/newsPublication';
import NewsHeadline from './NewsHeadline';
import { MembershipBillingSelect } from './MembershipBillingSelect';
import NewsDatePicker from './NewsDatePicker';
import { useAuth } from './useAuth';
import '../styles/NewsTicker.css';
import '../styles/AdminNews.css';

const pageSize = 10;
const typeOptions = newsTypes.map(value => ({ value, label: newsLabels[value] }));
const frequencyOptions = [{ value: 'once', label: 'Una vez' }, { value: 'monthly', label: 'Cada mes' }];
const dayOptions = Array.from({ length: 28 }, (_, index) => ({ value: String(index + 1), label: String(index + 1) }));
const headlineEmojis = [
    { emoji: '\u{1F3BE}', label: 'Tenis' },
    { emoji: '\u{1F3C6}', label: 'Campeonato' },
    { emoji: '\u{1F4E2}', label: 'Aviso' },
    { emoji: '\u26A0\uFE0F', label: 'Importante' },
    { emoji: '\u{1F327}\uFE0F', label: 'Lluvia' },
    { emoji: '\u{1F6E0}\uFE0F', label: 'Mantención' },
    { emoji: '\u{1F4C5}', label: 'Fecha' },
];
const fieldOrder: (keyof NewsDraft)[] = ['titulo', 'tipo', 'resumen', 'url', 'publicarDesde', 'publicarHasta', 'desdeDia', 'hastaDia'];

export default function AdminNews() {
    const { token } = useAuth();
    const [rows, setRows] = useState<AdminPublication[]>([]);
    const [view, setView] = useState<'editor' | 'history'>('editor');
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const [reload, setReload] = useState(0);
    const [loading, setLoading] = useState(true);
    const [listError, setListError] = useState('');
    const [selected, setSelected] = useState<AdminPublication>();
    const [draft, setDraft] = useState(() => newsDraft());
    const [errors, setErrors] = useState<Partial<Record<keyof NewsDraft, string>>>({});
    const [saveError, setSaveError] = useState('');
    const [success, setSuccess] = useState('');
    const [saving, setSaving] = useState(false);
    const [previewPaused, setPreviewPaused] = useState(false);
    const [uncertain, setUncertain] = useState(false);
    const [now, setNow] = useState(Date.now);
    const busy = useRef(false);
    const titleInput = useRef<HTMLInputElement>(null);
    const nextTitleCursor = useRef<number | null>(null);
    const [initialDraft, setInitialDraft] = useState(draft);
    const dirty = JSON.stringify(draft) !== JSON.stringify(initialDraft);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const today = newsToday(now);
    const monthly = draft.mensual ? monthlyWindow(Number(draft.desdeDia), Number(draft.hastaDia), now) : null;
    const scheduled = draft.mensual ? !monthly?.visible : draft.publicarDesde > today;
    useUnsavedEditorChanges(dirty, saving, 'news');

    useLayoutEffect(() => {
        if (nextTitleCursor.current === null) return;
        const cursor = nextTitleCursor.current;
        nextTitleCursor.current = null;
        titleInput.current?.focus({ preventScroll: true });
        titleInput.current?.setSelectionRange(cursor, cursor);
    }, [draft.titulo]);

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 15000);
        return () => window.clearInterval(timer);
    }, []);

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        setLoading(true);
        setListError('');
        listNewsPublications(token, page, controller.signal).then(result => {
            if (controller.signal.aborted) return;
            setRows(result.publicaciones);
            setTotal(result.total);
            setNow(Date.now());
        }).catch(error => {
            if (!controller.signal.aborted) setListError(newsRequestError(error, 'No se pudieron cargar las publicaciones.'));
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [page, reload, token]);

    const refresh = () => setReload(value => value + 1);
    const loadEditor = (row?: AdminPublication) => {
        const next = newsDraft(row);
        setSelected(row);
        setDraft(next);
        setInitialDraft(next);
        setErrors({});
        setSaveError('');
        setSuccess('');
        setUncertain(false);
    };

    async function choose(row?: AdminPublication) {
        if (busy.current) return;
        if (!row || selected?.id !== row.id || uncertain) {
            if (dirty && !await confirmDiscardCategoryChanges('reload', 'news')) return;
            loadEditor(row);
        }
        setView('editor');
        requestAnimationFrame(() => titleInput.current?.focus());
    }

    function tabKeys(event: KeyboardEvent<HTMLDivElement>) {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 'editor' : event.key === 'End' ? 'history' :
            view === 'editor' ? 'history' : 'editor';
        setView(next);
        document.getElementById(`news-tab-${next}`)?.focus();
    }

    function change<K extends keyof NewsDraft>(field: K, value: NewsDraft[K]) {
        setDraft(previous => ({ ...previous, [field]: value }));
        setErrors(previous => ({ ...previous, [field]: undefined }));
        setSuccess('');
    }

    function insertEmoji(emoji: string) {
        const insertion = insertNewsTitleEmoji(draft.titulo, emoji, titleInput.current?.selectionStart ?? draft.titulo.length);
        if (!insertion) {
            setErrors(previous => ({ ...previous, titulo: 'No hay espacio para agregar este emoji al titular.' }));
            return;
        }
        nextTitleCursor.current = insertion.cursor;
        change('titulo', insertion.title);
    }

    function changeStart(value: string) {
        setDraft(previous => changeNewsStart(previous, value, newsToday()));
        setErrors(previous => ({ ...previous, publicarDesde: undefined, publicarHasta: undefined }));
        setSuccess('');
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!token || busy.current || uncertain) return;
        const button = (event.nativeEvent as SubmitEvent).submitter;
        const publish = button?.getAttribute('value') === 'publish';
        const { fields, errors: invalid } = buildNewsFields(draft, selected, Date.now(), publish);
        if (publish && fields.publicarHasta && Date.parse(fields.publicarHasta) <= Date.now())
            invalid.publicarHasta = 'Para publicar, el fin debe estar en el futuro.';
        setErrors(invalid);
        setSaveError('');
        setSuccess('');
        if (Object.keys(invalid).length) {
            const first = fieldOrder.find(field => invalid[field]);
            document.getElementById(`news-${first}`)?.focus();
            return;
        }
        const payload: NewsPayload = {
            ...fields,
            ...(publish ? { estado: 'publicado' } : selected ? {} : { estado: 'borrador' }),
        };
        busy.current = true;
        setSaving(true);
        try {
            const saved = await saveNewsPublication(token, payload, selected?.id);
            loadEditor(publish && saved.estado === 'publicado' ? undefined : saved);
            setNow(Date.now());
            setSuccess(saved.estado === 'borrador' ? 'Borrador guardado.' :
                publish ? (newsStatus(saved, Date.now()) === 'Programado' ? 'Publicación programada.' : 'Publicación visible en la franja.') :
                    'Cambios guardados.');
            if (!selected) setPage(1);
            refresh();
        } catch (error) {
            if (!selected && isUncertainNewsWrite(error)) {
                setUncertain(true);
                setSaveError('No se pudo confirmar el envío. Revisa el listado antes de crear otra publicación; tus datos siguen en el editor.');
                setPage(1);
                refresh();
            } else {
                setSaveError(newsRequestError(error, 'No se pudo guardar la publicación.'));
            }
        } finally {
            busy.current = false;
            setSaving(false);
        }
    }

    async function archive() {
        if (!selected || !token || busy.current || dirty) return;
        busy.current = true;
        try {
            const response = await Swal.fire({
                title: '¿Archivar esta publicación?',
                text: 'Dejará de aparecer en la franja y seguirá en el historial.',
                icon: 'warning', showCancelButton: true, confirmButtonText: 'Archivar',
                cancelButtonText: 'Cancelar', focusCancel: true,
            });
            if (!response.isConfirmed) return;
            setSaving(true);
            setSaveError('');
            setSuccess('');
            const archived = await setNewsPublicationState(token, selected.id, 'archivado');
            loadEditor(archived);
            setSuccess('Publicación archivada.');
            refresh();
        } catch (error) {
            setSaveError(newsRequestError(error, 'No se pudo archivar la publicación.'));
        } finally {
            busy.current = false;
            setSaving(false);
        }
    }

    const invalidProps = (field: keyof NewsDraft) => ({
        id: `news-${field}`,
        'aria-invalid': errors[field] ? true : undefined,
        'aria-describedby': errors[field] ? `news-error-${field}` : undefined,
    });
    const mistake = (field: keyof NewsDraft) => errors[field] &&
        <span id={`news-error-${field}`} className="ctq-news-admin__error">{errors[field]}</span>;
    const archived = !!selected && newsStatus(selected, now) === 'Archivado';

    return (
        <main className="ctq-news-admin">
            <header className="ctq-news-admin__header">
                <h1>Publicaciones CTQ</h1>
                <button className="ctq-news-action ctq-news-action--primary" type="button" disabled={saving} onClick={() => void choose()}>
                    <MdAdd aria-hidden="true" /> Nueva publicación
                </button>
            </header>
            <div className="ctq-news-admin__tabs" role="tablist" aria-label="Publicaciones" onKeyDown={tabKeys}>
                {(['editor', 'history'] as const).map(tab => (
                    <button key={tab} id={`news-tab-${tab}`} type="button" role="tab" aria-selected={view === tab}
                        aria-controls={`news-panel-${tab}`} tabIndex={view === tab ? 0 : -1}
                        onClick={() => setView(tab)}>
                        {tab === 'history' ? 'Historial' : selected ? 'Editar publicación' : 'Nueva publicación'}
                    </button>
                ))}
            </div>
            <div className="ctq-news-admin__layout">
                <section id="news-panel-history" role="tabpanel" hidden={view !== 'history'} tabIndex={0}
                    aria-labelledby="news-tab-history">
                    {loading ? <p role="status">Cargando publicaciones…</p> : listError ?
                        <div><p role="alert">{listError}</p><button className="ctq-news-action" type="button" onClick={refresh}>
                            <MdRefresh aria-hidden="true" /> Reintentar
                        </button></div> : rows.length ? (
                        <ul className="ctq-news-admin__list">
                            {rows.map(row => {
                                const dates = newsHistoryDates(row);
                                return (
                                    <li key={row.id}>
                                        <button type="button" disabled={saving} aria-current={selected?.id === row.id ? 'true' : undefined}
                                            onClick={() => void choose(row)}>
                                            <span><strong>{row.titulo}</strong>
                                                <small>{newsLabels[row.tipo]} · {newsStatus(row, now)}</small>
                                            </span>
                                            <small className="ctq-news-admin__range">
                                                <span>Desde: {dates.from}</span><span>Hasta: {dates.until}</span>
                                                {dates.monthly && <span>Cada mes</span>}
                                            </small>
                                            <MdEdit aria-hidden="true" />
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : <p role="status">Aún no hay publicaciones.</p>}
                    {pageCount > 1 && <div role="navigation" className="ctq-news-pagination" aria-label="Páginas de publicaciones">
                        <button type="button" aria-label="Página anterior" title="Página anterior" disabled={loading || page <= 1}
                            onClick={() => { setLoading(true); setPage(page - 1); }}><MdChevronLeft aria-hidden="true" /></button>
                        <span>{page} / {pageCount}</span>
                        <button type="button" aria-label="Página siguiente" title="Página siguiente" disabled={loading || page >= pageCount}
                            onClick={() => { setLoading(true); setPage(page + 1); }}><MdChevronRight aria-hidden="true" /></button>
                    </div>}
                </section>

                <section id="news-panel-editor" role="tabpanel" hidden={view !== 'editor'} tabIndex={0}
                    className="ctq-news-admin__editor" aria-labelledby="news-tab-editor">
                    <h2 id="news-editor">{selected ? 'Editar publicación' : 'Nueva publicación'}</h2>
                    {selected && <p className="ctq-news-admin__state">{newsStatus(selected, now)}</p>}
                    <div className="ctq-news-admin__work">
                        <form noValidate onSubmit={submit} aria-busy={saving}>
                            <fieldset disabled={saving || archived} className="ctq-news-admin__fields">
                                <legend className="ctq-news-sr">Datos de la publicación</legend>
                                <div className="ctq-news-admin__field">
                                    <label htmlFor="news-titulo">Titular</label>
                                    <input ref={titleInput} className="browser-default" type="text" {...invalidProps('titulo')} value={draft.titulo}
                                        onChange={event => change('titulo', event.target.value)} maxLength={newsTitleMaxLength} required />
                                    <div className="ctq-news-admin__emojis" role="group" aria-label="Emojis para el titular">
                                        {headlineEmojis.map(({ emoji, label }) => (
                                            <button key={emoji} type="button" title={label} aria-label={`Insertar emoji: ${label}`}
                                                onClick={() => insertEmoji(emoji)}>
                                                <span aria-hidden="true">{emoji}</span>
                                            </button>
                                        ))}
                                    </div>
                                    {mistake('titulo')}
                                </div>
                                <aside className="ctq-news-admin__preview" aria-labelledby="news-preview" data-paused={previewPaused}>
                                    <header className="ctq-news-admin__preview-heading">
                                        <h3 id="news-preview">Vista previa</h3>
                                        <button type="button" className="ctq-news-admin__preview-toggle"
                                            aria-label={previewPaused ? 'Reanudar vista previa' : 'Pausar vista previa'}
                                            title={previewPaused ? 'Reanudar vista previa' : 'Pausar vista previa'}
                                            onClick={() => setPreviewPaused(value => !value)}>
                                            {previewPaused ? <MdPlayArrow aria-hidden="true" /> : <MdPause aria-hidden="true" />}
                                        </button>
                                    </header>
                                    <NewsHeadline headline={draft} preview band />
                                    {monthly && <p>{monthly.visible ? 'Vigencia actual' : 'Próxima vigencia'}: {monthly.start} al {monthly.end}</p>}
                                </aside>
                                <div className="ctq-news-admin__pair">
                                    <MembershipBillingSelect inputId="news-tipo" label="Tipo" value={draft.tipo}
                                        options={typeOptions} disabled={saving || archived} maxMenuHeight={280}
                                        onChange={value => change('tipo', newsTypes.find(type => type === value) ?? draft.tipo)} />
                                    <div className="ctq-news-admin__field">
                                        <label htmlFor="news-url">Enlace <small>Opcional</small></label>
                                        <input className="browser-default" type="text" {...invalidProps('url')} value={draft.url} placeholder="/dashboard"
                                            onChange={event => change('url', event.target.value)} maxLength={2048} />
                                        {mistake('url')}
                                    </div>
                                </div>
                                <div className="ctq-news-admin__field">
                                    <label htmlFor="news-resumen">Resumen <small>Opcional</small></label>
                                    <textarea className="browser-default" {...invalidProps('resumen')} value={draft.resumen} rows={2}
                                        onChange={event => change('resumen', event.target.value)} maxLength={500} />
                                    {mistake('resumen')}
                                </div>
                                <fieldset className="ctq-news-admin__dates">
                                    <legend>Vigencia</legend>
                                    <div className="ctq-news-admin__field">
                                        <MembershipBillingSelect inputId="news-frequency" label="Frecuencia" value={draft.mensual ? 'monthly' : 'once'}
                                            options={frequencyOptions} disabled={saving || archived}
                                            onChange={value => change('mensual', value === 'monthly')} />
                                    </div>
                                    {draft.mensual ? (
                                        <div className="ctq-news-admin__pair">
                                            {(['desdeDia', 'hastaDia'] as const).map(field => (
                                                <div className="ctq-news-admin__field" key={field}>
                                                    <MembershipBillingSelect inputId={`news-${field}`} label={field === 'desdeDia' ? 'Día inicial' : 'Día final (inclusive)'}
                                                        value={draft[field]} options={dayOptions} disabled={saving || archived}
                                                        errorId={errors[field] ? `news-error-${field}` : undefined}
                                                        onChange={value => change(field, value)} />
                                                    {mistake(field)}
                                                </div>
                                            ))}
                                        </div>
                                    ) : <div className="ctq-news-admin__pair">
                                        <NewsDatePicker id="news-publicarDesde" label="Desde" value={draft.publicarDesde}
                                            min={today} today={today} disabled={saving || archived} error={errors.publicarDesde}
                                            onChange={changeStart} />
                                        <NewsDatePicker id="news-publicarHasta" label="Hasta (inclusive)" value={draft.publicarHasta}
                                            min={earliestNewsEnd(draft.publicarDesde || today, today)} today={today}
                                            disabled={saving || archived} error={errors.publicarHasta}
                                            onChange={value => change('publicarHasta', value)} />
                                    </div>}
                                </fieldset>
                                {!archived && <div className="ctq-news-admin__actions">
                                    <button className="ctq-news-action" type="submit" value="save" disabled={uncertain || (!!selected && !dirty)}>
                                        {selected ? 'Guardar cambios' : 'Guardar borrador'}
                                    </button>
                                    {selected?.estado !== 'publicado' &&
                                        <button className="ctq-news-action ctq-news-action--primary" type="submit" value="publish" disabled={uncertain}>
                                            {scheduled ? 'Programar' : 'Publicar ahora'}
                                        </button>}
                                    {selected && !archived && (
                                        <button className="ctq-news-action" type="button" disabled={dirty} onClick={() => void archive()}>
                                            <MdArchive aria-hidden="true" /> Archivar
                                        </button>
                                    )}
                                </div>}
                            </fieldset>
                            {saving && <p role="status">Guardando…</p>}
                            {saveError && <p className="ctq-news-admin__error" role="alert">{saveError}</p>}
                            {uncertain && <button type="button" className="ctq-news-action" disabled={loading}
                                onClick={() => { refresh(); setView('history'); }}>
                                <MdRefresh aria-hidden="true" /> Revisar listado
                            </button>}
                            {success && <p className="ctq-news-admin__success" role="status">{success}</p>}
                        </form>
                    </div>
                </section>
            </div>
        </main>
    );
}
