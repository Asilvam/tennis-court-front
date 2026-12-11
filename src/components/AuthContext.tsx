import React, { useState, useEffect, useRef, ReactNode, useCallback } from 'react';
import { AuthContext, User } from './auth-context';
import axios from 'axios';
import { MembershipAccess } from '../utils/memberPayments';
import { currentSessionUnauthorized, SessionEndReason, tokenExpiry } from '../utils/authSession';

interface Session { token: string | null; user: User | null; reason: SessionEndReason | null }

function restoreSession(): Session {
    const token = localStorage.getItem('token');
    if (!token) return { token: null, user: null, reason: null };
    try {
        const user = JSON.parse(localStorage.getItem('userInfo') || 'null');
        const expiry = tokenExpiry(token);
        if (expiry && expiry > Date.now() && user && typeof user.email === 'string')
            return { token, user, reason: null };
    } catch { /* An invalid cached session must not mount protected views. */ }
    return { token: null, user: null, reason: 'expired' };
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [session, setSession] = useState<Session>(restoreSession);
    const { token, user, reason } = session;
    const currentToken = useRef(token);

    const logout = useCallback((reason?: SessionEndReason) => {
        currentToken.current = null;
        localStorage.removeItem('token');
        localStorage.removeItem('userInfo');
        setSession({ token: null, user: null, reason: reason || null });
    }, []);

    const refreshReservationAccess = useCallback(async () => {
        if (!token || currentToken.current !== token) return null;
        try {
            const { data } = await axios.get<MembershipAccess>(`${import.meta.env.VITE_API_URL}/membership-billing/me/access`, {
                headers: { Authorization: `Bearer ${token}` }, timeout: 15000,
            });
            if (currentToken.current !== token) return null;
            const access = {
                financiallyRestricted: data.financiallyRestricted,
                canReserve: data.canReserve ?? !data.financiallyRestricted,
                reservationBlockReason: data.reason,
            };
            setSession(previous => previous.token === token && previous.user ? {
                ...previous, user: { ...previous.user, name: data.name, role: data.role, ...access },
            } : previous);
            return access;
        } catch {
            return null;
        }
    }, [token]);

    useEffect(() => {
        if (token) {
            localStorage.setItem('token', token);
            localStorage.setItem('userInfo', JSON.stringify(user));
        } else {
            localStorage.removeItem('token');
            localStorage.removeItem('userInfo');
        }
    }, [token, user]);

    useEffect(() => {
        if (!token) return;
        let active = true;
        let expiryTimer: number;
        const isCurrent = () => active && currentToken.current === token;
        const expire = () => { if (isCurrent()) logout('expired'); };
        const checkExpiry = (): boolean => {
            const remaining = (tokenExpiry(token) || 0) - Date.now();
            if (remaining <= 0) { expire(); return false; }
            window.clearTimeout(expiryTimer);
            expiryTimer = window.setTimeout(checkExpiry, Math.min(remaining, 2147483647));
            return true;
        };
        const intercept = axios.interceptors.response.use(response => response, error => {
            if (isCurrent() && currentSessionUnauthorized(error, token, import.meta.env.VITE_API_URL)) expire();
            else if (isCurrent() && ['RESERVATION_BLOCKED', 'PAYMENTS_ONLY'].includes(error.response?.data?.code))
                setSession(previous => ({ ...previous, user: previous.user ? { ...previous.user, financiallyRestricted: true, canReserve: false, reservationBlockReason: error.response?.data?.reason } : null }));
            return Promise.reject(error);
        });
        const onVisible = () => { if (document.visibilityState === 'visible') checkExpiry(); };
        if (checkExpiry()) void refreshReservationAccess();
        window.addEventListener('focus', checkExpiry);
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            active = false;
            window.clearTimeout(expiryTimer);
            window.removeEventListener('focus', checkExpiry);
            document.removeEventListener('visibilitychange', onVisible);
            axios.interceptors.response.eject(intercept);
        };
    }, [token, logout, refreshReservationAccess]);

    const login = (userData: User, token: string) => {
        currentToken.current = token;
        setSession({ token, user: userData, reason: null });
    };
    const acknowledgeSessionEnd = useCallback(() => {
        setSession(previous => previous.reason ? { ...previous, reason: null } : previous);
    }, []);

    return (
        <AuthContext.Provider value={{ isAuthenticated: !!token, user, token, login, logout, sessionEndReason: reason, acknowledgeSessionEnd, refreshReservationAccess }}>
            {children}
        </AuthContext.Provider>
    );
};
