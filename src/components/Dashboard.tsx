import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DateTime } from 'luxon';
import '../styles/Dashboard.css';
import axios from "axios";
import Modal, { type BookingPlayer } from './Modal';
import Swal from "sweetalert2";
import { getTokenFromLocalStorage } from "../utils/tokenUtils.ts";
import { getUserInfoFromLocalStorage } from "../utils/userUtils.ts";
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarAlt, faClock, faChevronLeft, faChevronRight, faLightbulb } from '@fortawesome/free-solid-svg-icons';
import { useNavigate } from 'react-router-dom';
import ResultsTicker from './ResultsTicker';
import ActiveReservationTicker from './ActiveReservationTicker';
import { useAuth } from './useAuth';
import { reservationAllowed } from '../utils/memberPayments';

interface CourtReserve {
    turn: string;
    court: string;
    dateToPlay: string;
}

interface TimeSlotType {
    court: string;
    available: boolean;
    isPayed: boolean;
    isBlockedByAdmin: boolean;
    isPendingPayment?: boolean;
    data: string;
}

interface CourtType {
    time: string;
    slots: TimeSlotType[];
}

const decodeJwtPayload = (token: string): { exp?: number } | null => {
    try {
        const parts = token.split('.');
        if (parts.length !== 3) return null;
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(base64));
        return payload;
    } catch {
        return null;
    }
};

const isTokenExpired = (token: string): boolean => {
    const payload = decodeJwtPayload(token);
    if (!payload?.exp) return true;
    const nowInSeconds = Math.floor(Date.now() / 1000);
    return payload.exp <= nowInSeconds;
};

const getStatusCategory = (status: string | null | undefined) =>
    status?.trim().split(/[\s-]+/)[0]?.toLocaleLowerCase('es-CL') ?? '';

const getStatusEmoji = (status: string) => {
    const category = getStatusCategory(status);
    const normalizedStatus = status.toLocaleLowerCase('es-CL');

    if (category === 'clases') return '🎾';
    if (category === 'campeonato') return '🏆';
    if (category === 'reserva') return '✏️';
    if (category === 'mantencion') return '🛠️';
    if (category === 'clima') {
        if (normalizedStatus.includes('viento')) return '🌬️';
        if (/trueno|tormenta|rayo/.test(normalizedStatus)) return '⛈️';
        if (normalizedStatus.includes('lluvia')) return '🌧️';
        return '🌦️';
    }

    return '';
};

const getCourtNotice = (status: string, isBlockedByAdmin = false) => {
    const category = getStatusCategory(status);
    const emoji = getStatusEmoji(status);
    if (!isBlockedByAdmin && !emoji && category !== 'campeonato') return null;
    const knownReason = ['clases', 'campeonato', 'reserva', 'mantencion', 'clima'].includes(category);
    const separator = knownReason ? status.indexOf(' - ') : -1;
    return {
        reason: knownReason ? (separator >= 0 ? status.slice(0, separator) : status).trim() : '',
        detail: separator >= 0 ? status.slice(separator + 3).trim() : knownReason ? '' : status,
        emoji,
    };
};

const renderCourtName = (court: string) => (
    <span className="court-name"><span className="court-label">{court}</span></span>
);

const renderCourtStatus = (status: string, isNotice = false) => {
    const notice = getCourtNotice(status, isNotice);
    if (notice) {
        return (
            <>
                {notice.reason && <div className="status-notice-heading">
                    <span className="status-reason">{notice.reason}</span>
                    {notice.emoji && <span className="status-notice-emoji" aria-hidden="true">{notice.emoji}</span>}
                </div>}
                {notice.detail && <span className="status-text">{notice.detail}</span>}
            </>
        );
    }

    if (!status.includes(',')) {
        return <span className="status-text">{status}</span>;
    }

    const players = status.split(',').map(player => player.trim()).filter(Boolean);

    if (players.length === 2) {
        return (
            <div className="status-matchup">
                <span className="status-player">{players[0]}</span>
                <span className="status-vs">vs</span>
                <span className="status-player">{players[1]}</span>
            </div>
        );
    }

    if (players.length === 4) {
        return (
            <div className="status-matchup status-matchup-doubles">
                <div className="status-team" role="group" aria-label="Team 1">
                    <span className="status-player">{players[0]}</span>
                    <span className="status-player">{players[1]}</span>
                </div>
                <span className="status-vs">vs</span>
                <div className="status-team" role="group" aria-label="Team 2">
                    <span className="status-player">{players[2]}</span>
                    <span className="status-player">{players[3]}</span>
                </div>
            </div>
        );
    }

    return <span className="status-text">{status}</span>;
};

const isExpiredSlot = (selectedDate: string, turn: string) => {
    const timezone = 'America/Santiago';
    const currentTime = DateTime.now().setZone(timezone);
    const playDate = DateTime.fromISO(selectedDate, { zone: timezone }).startOf('day');
    const today = currentTime.startOf('day');

    if (playDate < today) {
        return true;
    }

    if (!playDate.hasSame(today, 'day')) {
        return false;
    }

    const [start, end] = turn.split('-');
    const turnStartTime = DateTime.fromISO(`${selectedDate}T${start}`, { zone: timezone });
    let turnEndTime = DateTime.fromISO(`${selectedDate}T${end}`, { zone: timezone });

    if (turnEndTime <= turnStartTime) {
        turnEndTime = turnEndTime.plus({ days: 1 });
    }

    return currentTime >= turnEndTime;
};

const Dashboard: React.FC = () => {
    const navigate = useNavigate();
    const userInfo = getUserInfoFromLocalStorage();
    const namePlayer = userInfo?.name || '';
    const userEmail = userInfo?.email || '';
    const isAdmin = userInfo?.role === 'admin';
    const [timeSlots, setTimeSlots] = useState<CourtType[]>([]);
    const [selectedDate, setSelectedDate] = useState<string>(DateTime.now().toISODate());
    const [selectedTimeSlot, setSelectedTimeSlot] = useState<{
        courtId: string;
        time: string;
        date: string;
        player1: string | undefined;
        isPayed: boolean;
    } | null>(null);
    const [isModalOpen, setModalOpen] = useState(false);
    const [bookingPlayers, setBookingPlayers] = useState<BookingPlayer[]>([]);
    const [activeReserve, setActiveReserve] = useState<CourtReserve[] | null>(null);
    const blockedStatusCache = useRef<Record<string, boolean>>({});

    const forceLogoutToLogin = useCallback(async () => {
        localStorage.removeItem('token');
        localStorage.removeItem('userInfo');
        await Swal.fire({
            icon: 'warning',
            title: 'Sesión expirada',
            text: 'Debes iniciar sesión nuevamente.',
            confirmButtonColor: '#1e88e5',
        });
        navigate('/login', { replace: true });
    }, [navigate]);

    let minDate = DateTime.now().toISODate();
    let maxDate = DateTime.now().plus({ days: 2 }).toISODate();
    if (isAdmin) {
        minDate = DateTime.now().minus({ months: 2 }).toISODate();
        maxDate = DateTime.now().plus({ month: 2 }).toISODate();
    }

    const apiUrl = import.meta.env.VITE_API_URL;
    const token = getTokenFromLocalStorage();

    const handleDateChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const newDate = event.target.value;
        if (newDate < minDate || newDate > maxDate) {
            Swal.fire({
                icon: 'error',
                title: 'Fecha Inválida',
                text: `Por favor seleccione fecha entre ${minDate} y ${maxDate}.`,
                confirmButtonColor: '#1e88e5',
            });
            return;
        }
        setSelectedDate(newDate);
        setSelectedTimeSlot(null);
    };

    const changeDateByDays = (days: number) => {
        const newDate = DateTime.fromISO(selectedDate).plus({ days }).toISODate();
        if (newDate === null) {
            return;
        }
        if (newDate >= minDate && newDate <= maxDate) {
            setSelectedDate(newDate);
            setSelectedTimeSlot(null);
        }
    };

    const { refreshReservationAccess } = useAuth();
    const checkingReservationAccess = useRef(false);
    const handleOpenModal = useCallback(async (timeSlot: React.SetStateAction<{
        courtId: string;
        time: string;
        date: string;
        player1: string | undefined;
        isPayed: boolean;
    } | null>) => {
        if (checkingReservationAccess.current) return;
        checkingReservationAccess.current = true;
        const access = await refreshReservationAccess().finally(() => { checkingReservationAccess.current = false; });
        if (!access) {
            void Swal.fire({ icon: 'error', title: 'No pudimos verificar tu acceso', text: 'Intenta seleccionar el turno nuevamente.', confirmButtonText: 'Aceptar' });
            return;
        }
        if (!reservationAllowed(access)) {
            if (access.reservationBlockReason === 'OVERDUE_DUES') {
                void Swal.fire({
                    icon: 'warning',
                    title: 'No puedes reservar por ahora',
                    text: 'Tienes mensualidades pendientes. Revisa tus pagos en «Mis mensualidades» para volver a reservar.',
                    showCancelButton: true,
                    confirmButtonText: 'Ver mis mensualidades',
                    cancelButtonText: 'Cerrar',
                }).then(({ isConfirmed }) => {
                    if (isConfirmed) navigate('/monthlypayments');
                });
                return;
            }
            void Swal.fire({ icon: 'warning', title: 'Reservas bloqueadas', text: 'Regulariza tu habilitación de pago para crear una nueva reserva.', confirmButtonText: 'Aceptar' });
            return;
        }
        setSelectedTimeSlot(timeSlot);
        setModalOpen(true);
    }, [navigate, refreshReservationAccess]);

    const handleCloseModal = () => {
        setModalOpen(false);
        setSelectedTimeSlot(null);
    };

    const handleTimeSlotClick = useCallback(
        (courtId: string, time: string, isPayed: boolean, available: boolean, _data: string, isBlockedByAdmin: boolean) => {
            if (isExpiredSlot(selectedDate, time)) {
                void Swal.fire({
                    icon: 'info',
                    title: 'Horario vencido',
                    showConfirmButton: false,
                    timer: 1000,
                    timerProgressBar: false,
                });
                return;
            }
            if (isBlockedByAdmin) {
                /*                 Swal.fire({
                                    icon: 'info',
                                    title: 'Horario Bloqueado',
                                    html: `Motivo<br><strong>${data}</strong>`,
                                    confirmButtonColor: '#1e88e5',
                                }); */
                return;
            }
            // If the slot is not available, do nothing. The user can already see the details.
            if (!available) {
                return;
            }
            if (activeReserve) {
                Swal.fire({
                    icon: 'error',
                    title: 'Información',
                    text: 'Ya tienes una reserva activa.',
                    confirmButtonColor: '#1e88e5',
                });
                return;
            }
            const timeSlot = { courtId, time, date: selectedDate, player1: namePlayer, isPayed };
            setSelectedTimeSlot(timeSlot);
            handleOpenModal(timeSlot);
        },
        [selectedDate, namePlayer, activeReserve, handleOpenModal]
    );


    const getBookingPlayers = useCallback(async (signal: AbortSignal) => {
        const { data } = await axios.get<BookingPlayer[]>(`${apiUrl}/register/booking-players`, {
            signal,
            headers: {
                Authorization: `Bearer ${token}`,
            },
        });
        if (!signal.aborted) setBookingPlayers(data);
    }, [apiUrl, token]);

    const getActiveReserves = useCallback(async () => {
        const url = `${apiUrl}/court-reserve/my-active`;
        const headers = { Authorization: `Bearer ${token}` };
        try {
            const { data } = await axios.get(url, { headers });
            setActiveReserve(data);
        } catch (error) {
            console.error("Error fetching active reserves:", error);
            setActiveReserve(null);
        }
    }, [apiUrl, token]);

    // const getActiveNigthsLigths = async () => {
    //     const url = `${apiUrl}/register/active/${namePlayer}`;
    //     const headers = { Authorization: `Bearer ${token}` };
    //     try {
    //         const { data } = await axios.get(url, { headers });
    //         setActiveNigthsLigths(data);
    //     } catch (error) {
    //         console.error("Error fetching active reserves:", error);
    //         setActiveNigthsLigths(false);
    //     }
    // }

    const fetchData = useCallback(async () => {
        try {
            const response = await axios.get<CourtType[]>(`${apiUrl}/court-reserve/available/${selectedDate}`);
            if (!response.data) throw new Error('No data received');
            setTimeSlots(response.data);
        } catch (error) {
            console.error(error);
        }
    }, [apiUrl, selectedDate]);

    useEffect(() => {
        const timer = window.setInterval(() => {
            if (document.visibilityState === 'visible') void fetchData();
        }, 30_000);
        return () => window.clearInterval(timer);
    }, [fetchData]);

    const getStateUser = useCallback(async (email: string): Promise<boolean> => {
        const cachedStatus = blockedStatusCache.current[email];
        if (typeof cachedStatus === 'boolean') {
            return cachedStatus;
        }

        try {
            const { data } = await axios.post(
                `${apiUrl}/auth/checkBlocked`,
                { email },
                {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                }
            );

            const isBlocked = typeof data === 'boolean' ? data : Boolean(data?.blocked);
            blockedStatusCache.current[email] = isBlocked;
            return isBlocked;
        } catch (error) {
            console.error('Error validando estado del usuario:', error);
            return false;
        }
    }, [apiUrl, token]);


    useEffect(() => {
        if (!isModalOpen || !token) return;
        const controller = new AbortController();
        setBookingPlayers([]);
        void getBookingPlayers(controller.signal).catch(async () => {
            if (!controller.signal.aborted)
                await Swal.fire({ icon: 'error', title: 'Jugadores no disponibles', text: 'Cierra y vuelve a abrir la reserva para intentar de nuevo.' });
        });
        return () => controller.abort();
    }, [getBookingPlayers, isModalOpen, token]);

    useEffect(() => {
        const currentToken = getTokenFromLocalStorage();
        if (!currentToken || isTokenExpired(currentToken)) {
            void forceLogoutToLogin();
        }
    }, [forceLogoutToLogin]);

    useEffect(() => {
        const currentToken = getTokenFromLocalStorage();
        if (!currentToken || isTokenExpired(currentToken)) {
            void forceLogoutToLogin();
            return;
        }

        const loadDashboardData = async () => {
            if (!userEmail) {
                return;
            }

            const isBlocked = await getStateUser(userEmail);

            if (isBlocked) {
                localStorage.removeItem('token');
                localStorage.removeItem('userInfo');

                await Swal.fire({
                    icon: 'warning',
                    title: 'Usuario bloqueado',
                    text: 'Tu cuenta fue bloqueada. Debes iniciar sesión nuevamente.',
                    confirmButtonColor: '#1e88e5',
                });

                navigate('/login', { replace: true });
                return;
            }

            Swal.fire({
                title: 'Cargando...',
                text: 'Buscando horarios disponibles.',
                allowOutsideClick: false,
                didOpen: () => Swal.showLoading(),
            });

            await Promise.all([
                fetchData(),
                getActiveReserves(),
            ]);

            Swal.close();
        };

        void loadDashboardData();
    }, [fetchData, forceLogoutToLogin, getActiveReserves, getStateUser, navigate, selectedDate, userEmail]);


    return (
        <div className="dashboard-container">
            {/* Header Section */}
            <div className="dashboard-header">
                <p className="date-display">
                    <FontAwesomeIcon icon={faCalendarAlt} className="mr-2" />
                    {DateTime.fromISO(selectedDate).setLocale('es').toFormat('EEEE, d MMMM yyyy').replace(/^./, (str) => str.toUpperCase())}
                </p>

                {/* Date Navigation */}
                <div className="date-navigation">
                    <button
                        className="nav-btn"
                        onClick={() => changeDateByDays(-1)}
                        disabled={selectedDate <= minDate}
                    >
                        <FontAwesomeIcon icon={faChevronLeft} />
                    </button>
                    <div className="date-picker-wrapper">
                        <input
                            type="date"
                            value={selectedDate}
                            onChange={handleDateChange}
                            min={minDate}
                            max={maxDate}
                            className="date-input"
                        />
                    </div>
                    <button
                        className="nav-btn"
                        onClick={() => changeDateByDays(1)}
                        disabled={selectedDate >= maxDate}
                    >
                        <FontAwesomeIcon icon={faChevronRight} />
                    </button>
                </div>
            </div>

            {/* Dashboard reminders */}
            <ResultsTicker />
            {activeReserve?.[0] && (
                <ActiveReservationTicker
                    court={activeReserve[0].court}
                    dateToPlay={activeReserve[0].dateToPlay}
                    turn={activeReserve[0].turn}
                />
            )}

            {/* Legend Section */}
            <div className="legend-bar">
                <div className="legend-item available"><span className="dot available"></span>Disponible</div>
                <div className="legend-item reserved"><span className="dot reserved"></span>Reservado</div>
                <div className="legend-item pending-payment"><span className="dot pending-payment"></span>Pendiente de pago</div>
                <div className="legend-item maintenance"><span className="legend-event-emoji" aria-hidden="true">🛠️</span>Mantención</div>
                <div className="legend-item championship"><span className="legend-event-emoji" aria-hidden="true">🏆</span>Campeonato</div>
                <div className="legend-item class"><span className="legend-event-emoji" aria-hidden="true">🎾</span>Clases</div>
                <div className="legend-item weather"><span className="legend-event-emoji" aria-hidden="true">🌦️</span>Clima</div>
            </div>

            {/* Time Slots Grid */}
            <div className="slots-grid">
                {timeSlots.map((timeSlot, index) => {
                    const allAvailable = timeSlot.slots.every(slot => slot.available);
                    const expiredTimeSlot = isExpiredSlot(selectedDate, timeSlot.time);
                    return (
                        <div key={index} className="time-row">
                            <div className="time-label">
                                <FontAwesomeIcon icon={faClock} className="mr-1" />
                                {timeSlot.time}
                                {timeSlot.slots.some(slot => slot.isPayed) && (
                                    <FontAwesomeIcon icon={faLightbulb} className="time-paid-icon" title="Turno con luz nocturna" />
                                )}
                            </div>
                            <div className={`courts-container ${allAvailable ? 'all-available' : ''}`}>
                                {timeSlot.slots.map((slot, idx) => {
                                    const notice = !slot.available && getCourtNotice(slot.data, slot.isBlockedByAdmin);
                                    const playerCount = slot.available ? 0 : slot.data.split(',').filter(player => player.trim()).length;
                                    const isMatch = !slot.available && !notice && [2, 4].includes(playerCount);
                                    return (
                                    <div
                                        key={idx}
                                        className={`court-card ${slot.available ? 'available' : 'unavailable'} 
                                                    ${notice ? 'court-card--notice' : isMatch ? 'court-card--match' : ''}
                                                    ${expiredTimeSlot ? 'expired' : ''}
                                                    ${slot.isPayed ? 'paid' : ''} 
                                                    ${slot.isPendingPayment ? 'pending-payment' : ''}
                                                    ${getStatusCategory(slot.data) === 'campeonato' ? 'championship' : ''}
                                                    ${getStatusCategory(slot.data) === 'mantencion' ? 'maintenance' : ''}
                                                    ${getStatusCategory(slot.data) === 'clases' ? 'class' : ''}
                                                    ${getStatusCategory(slot.data) === 'clima' ? 'weather' : ''}
                                                    ${getStatusCategory(slot.data) === 'reserva' ? 'reserved' : ''}`}
                                        onClick={() => handleTimeSlotClick(slot.court, timeSlot.time, slot.isPayed, slot.available, slot.data, slot.isBlockedByAdmin)}
                                    >
                                        {renderCourtName(slot.court)}
                                        {!slot.available && <div className="court-content">{renderCourtStatus(slot.data, slot.isBlockedByAdmin)}</div>}
                                    </div>
                                    );
                                })}
                            </div>
                        </div>
                    )
                })}
            </div>

            {isModalOpen && (
                <Modal
                    title="Reserva de Cancha"
                    isOpen={isModalOpen}
                    selectedTimeSlot={selectedTimeSlot}
                    bookingPlayers={bookingPlayers}
                    onClose={handleCloseModal}
                    onReservationCreated={async () => {
                        await Promise.all([fetchData(), getActiveReserves()]);
                    }}
                />
            )}
        </div>
    );
};

export default Dashboard;
