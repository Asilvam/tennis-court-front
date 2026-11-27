import React, { useRef, useState } from 'react';
import axios from 'axios';
import Swal from 'sweetalert2';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarAlt, faClipboardCheck, faTimes, faTrash } from '@fortawesome/free-solid-svg-icons';
import AppLoader from './AppLoader';
import { LoadingSpinner } from './LoadingSpinner';
import '../styles/AdminReserves.css';
import { useAdminDirectory } from '../hooks/useAdminDirectory';
import { reserveDirectoryDefaults, reserveRequestParams } from '../utils/adminDirectory';
import { AdminDirectoryPagination, AdminDirectoryToolbar } from './AdminDirectoryControls';

interface Reserve {
    idCourtReserve: string;
    court: string;
    player1: string;
    dateToPlay: string;
    turn: string;
    state: boolean;
}

interface BlockPreview {
    mode: 'READ_ONLY';
    checkedAt: string;
    scanned: number;
    counts: { wouldCancel: number; keepPaid: number; review: number };
    items: {
        id: string;
        date: string;
        court: string;
        turn: string;
        players: { position: number; name: string | null }[];
        action: 'WOULD_CANCEL' | 'KEEP_PAID' | 'REVIEW';
        reason: string;
        blockedPositions: number[];
        paymentReview: boolean;
    }[];
}

const actionLabels = { WOULD_CANCEL: 'Se anularía', KEEP_PAID: 'Se conserva', REVIEW: 'Revisión manual' };
const reasonLabels: Record<string, string> = {
    BLOCKED_PLAYER: 'Jugador bloqueado',
    PLAYER_ONE_PAID: 'Jugador 1 con luz o visita pagada',
    UNVERIFIED_PARTICIPANT: 'Identidad de un jugador no verificada',
    UNVERIFIED_TIME: 'Horario no verificado',
    UNVERIFIED_OWNER: 'Creador de la reserva no verificado',
    UNVERIFIED_PAYMENT: 'Pago sin confirmación suficiente',
    BILLING_REVIEW: 'Estado de la cuenta o de mensualidades por revisar',
    CANCELLED_PAID: 'Reserva anulada; pago pendiente de revisión',
    CANCEL_NOTICE_REVIEW: 'Reserva anulada; aviso pendiente de revisión',
    PAYMENT_AFTER_BLOCK: 'Pago en curso o aprobado tarde; reserva no confirmada',
};

const AdminReserves: React.FC = () => {
    const apiUrl = import.meta.env.VITE_API_URL;
    const directory = useAdminDirectory<Reserve>('reserves', reserveDirectoryDefaults, reserveRequestParams);
    const { items: reserves, loading } = directory;
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const deleting = useRef(false);
    const [preview, setPreview] = useState<BlockPreview | null>(null);
    const [previewLoading, setPreviewLoading] = useState(false);
    const previewRequest = useRef(false);

    const loadPreview = async () => {
        if (previewRequest.current || deleting.current) return;
        previewRequest.current = true;
        setPreviewLoading(true);
        setPreview(null);
        try {
            const { data } = await axios.get<BlockPreview>(`${apiUrl}/court-reserve/blocked-players/preview`, {
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
                timeout: 20_000,
            });
            setPreview(data);
        } catch {
            await Swal.fire({ icon: 'error', title: 'Vista previa no disponible', text: 'No se pudieron revisar las reservas.', confirmButtonText: 'Aceptar' });
        } finally {
            previewRequest.current = false;
            setPreviewLoading(false);
        }
    };

    const handleDelete = async (reserveId: string) => {
        if (deleting.current || previewRequest.current) return;
        deleting.current = true;
        try {
            const confirm = await Swal.fire({
                title: '¿Eliminar reserva?',
                text: 'Esta acción no se puede deshacer.',
                icon: 'warning',
                showCancelButton: true,
                confirmButtonText: 'Sí, eliminar',
                cancelButtonText: 'Cancelar',
                focusCancel: true,
                allowOutsideClick: false,
            });

            if (confirm.isConfirmed) {
                setDeletingId(reserveId);
                try {
                    await axios.delete(`${apiUrl}/court-reserve/${reserveId}`, {
                        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
                    });
                    setPreview(null);
                    await directory.refresh();
                    await Swal.fire({
                        icon: 'success',
                        title: 'Eliminada',
                        text: 'La reserva fue eliminada correctamente.',
                        confirmButtonText: 'Aceptar',
                    });
                } catch (error) {
                    console.error('Error deleting reservation:', error);
                    await Swal.fire({
                        icon: 'error',
                        title: 'Error',
                        text: 'No se pudo eliminar la reserva.',
                        confirmButtonText: 'Aceptar',
                    });
                }
            }
        } finally {
            deleting.current = false;
            setDeletingId(null);
        }
    };

    if (loading) return <AppLoader text="Cargando reservas..." />;

    return (
        <main className="ar-container" aria-busy={deletingId !== null || previewLoading}>
            {/* Hero */}
            <div className="ar-hero">
                <div className="ar-hero-text">
                    <h1>Reservas activas</h1>
                    <p>Gestión y eliminación de reservas de cancha</p>
                </div>
                <div className="ar-hero-actions">
                    {reserves.length > 0 && (
                        <span className="ar-hero-badge">
                            {directory.total} reserva{directory.total !== 1 ? 's' : ''}
                        </span>
                    )}
                    <button type="button" className="ar-preview-button" onClick={() => void loadPreview()}
                        disabled={previewLoading || deletingId !== null} aria-busy={previewLoading}>
                        {previewLoading ? <LoadingSpinner size={18} /> : <FontAwesomeIcon icon={faClipboardCheck} />}
                        Vista previa de bloqueos
                    </button>
                </div>
            </div>

            {preview && (
                <section className="ar-block-preview" aria-labelledby="ar-preview-title" aria-live="polite">
                    <div className="ar-preview-heading">
                        <h2 id="ar-preview-title">Reservas futuras y bloqueos</h2>
                        <button type="button" className="ar-preview-button ar-preview-close"
                            onClick={() => setPreview(null)} title="Cerrar vista previa" aria-label="Cerrar vista previa"
                            disabled={deletingId !== null}>
                            <FontAwesomeIcon icon={faTimes} />
                        </button>
                    </div>
                    <div className="ar-preview-counts">
                        <span>Solo lectura · {preview.scanned} revisadas</span>
                        <time dateTime={preview.checkedAt}>
                            {new Date(preview.checkedAt).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}
                        </time>
                        <span>{preview.counts.wouldCancel} se anularían</span>
                        <span>{preview.counts.keepPaid} se conservan</span>
                        <span>{preview.counts.review} por revisar</span>
                    </div>
                    {preview.items.length ? (
                        <ul className="ar-preview-list">
                            {preview.items.map((item) => (
                                <li key={item.id} className="ar-preview-row">
                                    <div>
                                        <strong>{item.date} · {item.turn} · {item.court}</strong>
                                        <span>{item.players.map((player) => `J${player.position}: ${player.name || 'Sin identificar'}`).join(' · ')}</span>
                                    </div>
                                    <div>
                                        <strong data-status={item.action}>{actionLabels[item.action]}</strong>
                                        <span>{reasonLabels[item.reason] || 'Requiere revisión'}
                                            {item.blockedPositions.length > 0 && ` · J${item.blockedPositions.join(', J')}`}
                                        </span>
                                        {item.paymentReview && <span>Pago por revisar</span>}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    ) : <p className="ar-preview-empty">No hay reservas afectadas.</p>}
                </section>
            )}

            <AdminDirectoryToolbar list={directory} placeholder="Buscar jugador" fields={[
                { key: 'date', label: 'Fecha', options: [{ value: 'upcoming', label: 'Todas las próximas' }, { value: 'today', label: 'Hoy' }, { value: 'tomorrow', label: 'Mañana' }, { value: 'range', label: 'Rango de fechas' }] },
                ...(directory.params.date === 'range' ? [{ key: 'from', label: 'Desde', date: true }, { key: 'to', label: 'Hasta', date: true }] : []),
                { key: 'court', label: 'Cancha', options: [{ value: '', label: 'Todas' }, ...[1, 2, 3].map(n => ({ value: `Cancha ${n}`, label: `Cancha ${n}` }))] },
                { key: 'turn', label: 'Turno', options: [{ value: '', label: 'Todos' }, ...['08:15-10:00', '10:15-12:00', '12:15-14:00', '14:15-16:00', '16:15-18:00', '18:15-20:00', '20:15-22:00', '22:15-00:00'].map(value => ({ value, label: value }))] },
            ]} />

            {/* Card */}
            <div className="ar-card">
                {reserves.length === 0 ? (
                    <div className="ar-empty">
                        <FontAwesomeIcon icon={faCalendarAlt} className="ar-empty-icon" />
                        No hay reservas activas.
                    </div>
                ) : (
                    <div className="ar-table-wrapper">
                        <table className="ar-table" role="table" aria-label="Reservas activas">
                            <thead role="rowgroup">
                                <tr role="row">
                                    <th scope="col" role="columnheader">
                                        Jugador
                                    </th>
                                    <th scope="col" role="columnheader">
                                        Fecha
                                    </th>
                                    <th scope="col" role="columnheader">
                                        Turno
                                    </th>
                                    <th scope="col" role="columnheader">
                                        Cancha
                                    </th>
                                    <th scope="col" role="columnheader">
                                        <span className="ar-sr-only">Acciones</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody role="rowgroup">
                                {reserves.map((reserve) => (
                                    <tr key={reserve.idCourtReserve} role="row">
                                        <td className="ar-cell-player" role="cell">
                                            <span className="ar-player-name">
                                                {reserve.player1}
                                            </span>
                                        </td>
                                        <td className="ar-cell-date" data-label="Fecha" role="cell">
                                            <time dateTime={reserve.dateToPlay.slice(0, 10)}>
                                                {reserve.dateToPlay.slice(8, 10)}-
                                                {reserve.dateToPlay.slice(5, 7)}-
                                                {reserve.dateToPlay.slice(0, 4)}
                                            </time>
                                        </td>
                                        <td className="ar-cell-turn" data-label="Turno" role="cell">
                                            {reserve.turn}
                                        </td>
                                        <td
                                            className="ar-cell-court"
                                            data-label="Cancha"
                                            role="cell"
                                        >
                                            {reserve.court}
                                        </td>
                                        <td className="ar-cell-action" role="cell">
                                            <button
                                                type="button"
                                                className="ar-btn-delete"
                                                onClick={() => handleDelete(reserve.idCourtReserve)}
                                                title="Eliminar reserva"
                                                aria-label={`Eliminar reserva de ${reserve.player1}, ${reserve.dateToPlay.slice(0, 10)}, ${reserve.turn}`}
                                                disabled={deletingId !== null || previewLoading}
                                            >
                                                {deletingId === reserve.idCourtReserve ? (
                                                    <LoadingSpinner size={18} />
                                                ) : (
                                                    <FontAwesomeIcon icon={faTrash} />
                                                )}
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
            <AdminDirectoryPagination list={directory} />
        </main>
    );
};

export default AdminReserves;
