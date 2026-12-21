import { Link } from 'react-router-dom';
import { MdArrowOutward } from 'react-icons/md';
import { newsLabels, safeHeadlineLink } from '../utils/newsPublication';
import type { NewsHeadline as Headline } from '../utils/newsPublication';

export default function NewsHeadline({ headline, preview = false, band = false, tabIndex }: { headline: Headline; preview?: boolean; band?: boolean; tabIndex?: number }) {
    const important = headline.tipo === 'importante';
    const label = newsLabels[headline.tipo];
    const url = safeHeadlineLink(headline.url);
    const title = headline.titulo || 'Título de la publicación';

    return (
        <div className={band ? 'ctq-headline ctq-headline--band' : 'ctq-headline'} data-category={headline.tipo}>
            <span className={important ? 'ctq-headline__label ctq-headline__label--important' : 'ctq-headline__label'}>
                {label}
            </span>
            <div className="ctq-headline__body">{preview ? (
                <div className="ctq-headline__preview-track">
                    {[false, true].map(copy => (
                        <span key={String(copy)} aria-hidden={copy || undefined}
                            className={`ctq-headline__title${url ? ' ctq-headline__title--linked' : ''}`}>
                            {title}{url && <MdArrowOutward aria-hidden="true" />}
                        </span>
                    ))}
                </div>
            ) : url?.startsWith('/') ? (
                <Link className="ctq-headline__title" to={url} tabIndex={tabIndex}>{title}<MdArrowOutward aria-hidden="true" /></Link>
            ) : url ? (
                <a className="ctq-headline__title" href={url} target="_blank" rel="noopener noreferrer" tabIndex={tabIndex}>
                    {title}<MdArrowOutward aria-hidden="true" /><span className="ctq-news-sr"> (abre en otra pestaña)</span>
                </a>
            ) : <span className="ctq-headline__title">{title}</span>}</div>
        </div>
    );
}
