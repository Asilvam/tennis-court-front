import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import Swal from 'sweetalert2';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faArrowRight, faCreditCard, faCheckCircle } from '@fortawesome/free-solid-svg-icons';
import { useAuth } from './useAuth';
import { LoadingSpinner } from './LoadingSpinner';
import { MembershipBillingSelect } from './MembershipBillingSelect';
import { BillingContext, BillingPayment, billingMoney, billingPeriodLabel, billingToday, paymentMethodLabel, paymentStatusLabel, selectedDuesTotal } from '../utils/membershipPayments';
import { canChangeCheckout, closedCheckoutMatches, legacyMembershipReturn, matchesCheckout, memberCheckoutIdentity, MemberPaymentState, MembershipAccess, membershipReference, paymentPeriods, safeMembershipCheckoutUrl, selectableMemberDues } from '../utils/memberPayments';
import '../styles/MembershipPayments.css';

interface PortalContext extends BillingContext { access: MembershipAccess; currentPeriod: string; advanceBlocked?: boolean }
interface History { items: BillingPayment[]; total: number; pageSize: number }
const api = `${import.meta.env.VITE_API_URL}/membership-billing`;
const canPay = (context: PortalContext) => context.access.canPay ?? (
  context.members.some(person => person.id === context.memberId && person.memberType === 'Titular')
);
const errorText = (error: unknown) => {
  const message = axios.isAxiosError(error) ? error.response?.data?.message : null;
  return Array.isArray(message) ? message.join('. ') : typeof message === 'string' ? message : 'No se pudo completar la solicitud. Intenta nuevamente.';
};
const showError = (error: unknown) => Swal.fire({ icon: 'error', title: 'Mensualidades', text: errorText(error), confirmButtonText: 'Aceptar' });

export default function MembershipPayments() {
  const [params] = useSearchParams();
  const returned = legacyMembershipReturn(params);
  return returned ? <Navigate to={returned} replace /> : <MembershipPaymentsPortal />;
}

function MembershipPaymentsPortal() {
  const { token, user } = useAuth();
  const [params, setParams] = useSearchParams();
  const storageKey = `ctq-membership-attempt:${user?.email}`;
  const rawReference = params.get('reference');
  const [reference, setReference] = useState(() => {
    const saved = sessionStorage.getItem(storageKey);
    return membershipReference(rawReference) ? rawReference : membershipReference(saved) ? saved : '';
  });
  const [context, setContext] = useState<PortalContext | null>(null);
  const [tab, setTab] = useState('dues');
  const [beneficiary, setBeneficiary] = useState('');
  const [payThrough, setPayThrough] = useState('');
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState<History>({ items: [], total: 0, pageSize: 20 });
  const [payment, setPayment] = useState<MemberPaymentState | null>(null);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const requestIdentity = useRef<{ hash: string; key: string }>();
  const currentStatus = useRef('');
  const checkoutLock = useRef(false);
  const headers = useCallback(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const loadHome = useCallback(async () => {
    const { data } = await axios.post<PortalContext>(`${api}/me/dues`, {}, { headers: headers(), timeout: 20000 });
    setContext(data);
    return data;
  }, [headers]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    loadHome().catch(error => { if (active) void showError(error); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadHome]);

  const loadHistory = useCallback(async () => {
    const { data } = await axios.get<History>(`${api}/me/payments`, { params: { ...(beneficiary ? { beneficiaryId: beneficiary } : {}), page }, headers: headers(), timeout: 15000 });
    setHistory(data);
  }, [beneficiary, headers, page]);
  useEffect(() => {
    if (tab !== 'history') return;
    let active = true;
    setHistoryLoading(true);
    loadHistory().catch(error => { if (active) void showError(error); }).finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [loadHistory, tab]);

  useEffect(() => {
    const refreshOnFocus = () => {
      if (document.visibilityState !== 'visible' || busy || loading) return;
      void loadHome().catch(() => { /* Keep the last known data on background refresh failure. */ });
      if (tab === 'history') void loadHistory().catch(() => {});
    };
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [busy, loading, loadHome, loadHistory, tab]);

  useEffect(() => {
    if (busy || !reference || !context?.access.mpEnabled) return;
    let active = true;
    const read = async () => {
      try {
        const { data } = await axios.get<MemberPaymentState>(`${api}/payments/${reference}`, { headers: headers(), timeout: 15000 });
        if (!active || checkoutLock.current || data.reference !== reference) return;
        setPayment(data);
        if (['CONFIRMED', 'CANCELLED', 'REJECTED'].includes(data.status)) {
          requestIdentity.current = undefined;
          sessionStorage.removeItem(`${storageKey}:identity`);
        }
        if (data.status === 'CONFIRMED' && currentStatus.current !== 'CONFIRMED') {
          setPayThrough('');
          currentStatus.current = data.status;
          await loadHome();
          window.dispatchEvent(new Event('focus'));
          if (tab === 'history') await loadHistory();
          await Swal.fire({ icon: 'success', title: 'Pago confirmado', text: `Se registraron ${billingMoney(data.amount)} en tus mensualidades.`, confirmButtonText: 'Aceptar' });
        } else currentStatus.current = data.status;
      } catch { /* Retry automatically on the next poll; do not start another checkout on an unknown state. */ }
    };
    const interval = window.setInterval(() => { if (!['CONFIRMED', 'CANCELLED', 'REJECTED', 'REVIEW_REQUIRED'].includes(currentStatus.current)) void read(); }, 5000);
    void read();
    return () => { active = false; window.clearInterval(interval); };
  }, [busy, context?.access.mpEnabled, headers, loadHistory, loadHome, reference, storageKey, tab]);

  const remember = (value: string) => {
    if (!membershipReference(value)) return;
    sessionStorage.setItem(storageKey, value);
    currentStatus.current = '';
    setPayment(null);
    setReference(value);
    setParams({ reference: value }, { replace: true });
  };
  const currentPeriod = context?.currentPeriod || billingToday().slice(0, 7);
  const actorCanPay = context ? canPay(context) : false;
  const eligible = context?.members.filter(person => person.active && person.enrolled).map(person => person.id) || [];
  const open = selectableMemberDues(context?.dues || [], eligible);
  const periods = paymentPeriods(open, currentPeriod);
  const pending = payment?.status === 'PENDING' ? payment : null;
  const requested = pending ? pending.allocations.map(row => row.period).sort().at(-1) : payThrough;
  const through = requested && periods.includes(requested) ? requested : periods[0] || currentPeriod;
  const visibleDues = actorCanPay ? open.filter(due => due.period <= through) : open;
  const selected = actorCanPay ? visibleDues.map(due => due.id) : [];
  const changePeriod = async (value: string) => {
    if (busy || checkoutLock.current || value === through) return;
    if (!pending) return setPayThrough(value);
    if (!canChangeCheckout(pending) || pending.reference !== reference) return;
    checkoutLock.current = true;
    try {
      const answer = await Swal.fire({
        icon: 'question', title: 'Cambiar período de pago',
        text: `Se invalidará el enlace de ${billingMoney(pending.amount)} para pagar hasta ${billingPeriodLabel(value)}. No se realizará ningún cobro ahora.`,
        showCancelButton: true, confirmButtonText: 'Cambiar período', cancelButtonText: 'Cancelar',
      });
      if (!answer.isConfirmed) return;
      setBusy(true);
      const { data } = await axios.post(`${api}/payments/${reference}/expire`, {}, { headers: headers(), timeout: 35000 });
      if (!closedCheckoutMatches(pending, data)) throw new Error('Unverified closure');
      requestIdentity.current = undefined;
      currentStatus.current = '';
      sessionStorage.removeItem(storageKey);
      sessionStorage.removeItem(`${storageKey}:identity`);
      setReference('');
      setPayment(null);
      setParams(previous => { previous.delete('reference'); return previous; }, { replace: true });
      setPayThrough(value);
      await loadHome();
    } catch (error) {
      await showError(error);
    } finally {
      checkoutLock.current = false;
      setBusy(false);
    }
  };
  const checkout = async () => {
    if (!context || busy || checkoutLock.current || !selected.length || paymentBlocked) return;
    checkoutLock.current = true;
    try {
    const total = selectedDuesTotal(context.dues, selected);
    const confirmation = await Swal.fire({ icon: 'question', title: 'Pagar mensualidades', text: `${selected.length} cuota(s) completas por ${billingMoney(total)}. Continuarás en Mercado Pago.`, showCancelButton: true, confirmButtonText: 'Continuar', cancelButtonText: 'Cancelar' });
    if (!confirmation.isConfirmed) return;
    setBusy(true);
    let redirecting = false;
    try {
      if (resumeUrl && pending) {
        const { data } = await axios.get<MemberPaymentState>(`${api}/payments/${reference}`, { headers: headers(), timeout: 15000 });
        setPayment(data);
        if (!canChangeCheckout(data) || data.reference !== reference || data.amount !== total ||
            !matchesCheckout(visibleDues, data) || data.initPoint !== resumeUrl) {
          await loadHome();
          return;
        }
        window.location.assign(resumeUrl);
        redirecting = true;
        return;
      }
      const stored = sessionStorage.getItem(`${storageKey}:identity`);
      if (!requestIdentity.current && stored) {
        try { const parsed = JSON.parse(stored); if (typeof parsed.hash === 'string' && typeof parsed.key === 'string') requestIdentity.current = parsed; } catch { /* Invalid local state is not payment evidence. */ }
      }
      requestIdentity.current = memberCheckoutIdentity(selected, requestIdentity.current);
      sessionStorage.setItem(`${storageKey}:identity`, JSON.stringify(requestIdentity.current));
      const { data } = await axios.post<MemberPaymentState>(`${api}/checkout`, { dueIds: [...selected].sort() }, { headers: { ...headers(), 'Idempotency-Key': requestIdentity.current.key }, timeout: 25000 });
      remember(data.reference);
      setPayment(data);
      const url = safeMembershipCheckoutUrl(data.initPoint);
      if (url && canChangeCheckout(data) && data.amount === total && matchesCheckout(visibleDues, data)) { window.location.assign(url); redirecting = true; }
      else await Swal.fire({ icon: 'info', title: paymentStatusLabel(data.status), text: 'Consulta este intento antes de iniciar otro pago.', confirmButtonText: 'Aceptar' });
    } catch (error) {
      if (axios.isAxiosError(error) && membershipReference(error.response?.data?.reference)) remember(error.response?.data?.reference);
      await showError(error);
    } finally { if (!redirecting) setBusy(false); }
    } finally { checkoutLock.current = false; }
  };

  const total = selectedDuesTotal(context?.dues || [], selected);
  const closedAttempt = (status: string) => ["CANCELLED", "REJECTED"].includes(status);
  const historyAttempts = history.items.filter(item => closedAttempt(item.status) || item.status === "PENDING");
  const historyPayments = history.items.filter(item => !closedAttempt(item.status) && item.status !== "PENDING");
  const allMembersReady = !!context?.members.length && context.members.every(person => person.active && person.enrolled);
  const noPendingDues = allMembersReady && !context?.advanceBlocked && !visibleDues.length && !context?.access.householdHasOverdueDues && !context?.access.financiallyRestricted;
  const resumeUrl = pending && pending.reference === reference && pending.amount === total && matchesCheckout(visibleDues, pending)
    ? safeMembershipCheckoutUrl(pending.initPoint) : null;
  const paymentBlocked = !!reference && (!payment || (!["CONFIRMED", "CANCELLED", "REJECTED"].includes(payment.status) && !(canChangeCheckout(payment) && resumeUrl)));
  useEffect(() => {
    const reset = () => { setBusy(false); checkoutLock.current = false; };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  return <main className="member-payments" aria-busy={busy || loading}>
    <header className="mp-header">
      <div><h1>Mis mensualidades</h1><p>{user?.name}</p></div>
    </header>
    {context?.access.financiallyRestricted && <p className="mp-access">{context.access.householdHasOverdueDues ? 'El grupo familiar tiene mensualidades vencidas. El titular debe regularizarlas para volver a reservar.' : context.access.reason === 'OVERDUE_DUES' ? 'Tienes mensualidades vencidas. No puedes crear reservas hasta regularizarlas.' : 'Las nuevas reservas están bloqueadas. Comunícate con administración para revisar tu habilitación.'}</p>}
    {payment?.status === 'REVIEW_REQUIRED' && <p className="mp-access" role="status">La operación necesita revisión de administración. No vuelvas a pagar estas cuotas.</p>}
    {busy && <div className="mp-checkout-overlay" role="status" aria-live="polite"><div><LoadingSpinner size={80} label="Preparando tu pago" /><h2>Preparando tu pago</h2><p>Conectando con Mercado Pago...</p></div></div>}
    <div className="mp-tabs" role="tablist" aria-label="Mensualidades"><button role="tab" id="mp-dues-tab" aria-controls="mp-dues-panel" aria-selected={tab === 'dues'} onClick={() => setTab('dues')}>Cuotas</button><button role="tab" id="mp-history-tab" aria-controls="mp-history-panel" aria-selected={tab === 'history'} onClick={() => setTab('history')}>Mi historial de pagos</button></div>
    {loading ? <div className="mp-loading"><LoadingSpinner size={56} /></div> : !context ? <div className="mp-empty"><p>No se pudieron cargar tus mensualidades.</p><button onClick={async () => { setLoading(true); try { await loadHome(); } catch (error) { await showError(error); } finally { setLoading(false); } }}>Reintentar</button></div> : tab === 'dues' ? <section id="mp-dues-panel" role="tabpanel" aria-labelledby="mp-dues-tab">
      {noPendingDues ? <div className="mp-clear-state"><FontAwesomeIcon icon={faCheckCircle} aria-hidden="true" /><h2>No tienes cuotas pendientes</h2><p>Tus mensualidades están al día.</p></div> : <>
      {actorCanPay && periods.length > 1 && <div className="mp-filters">
        <MembershipBillingSelect label="Pagar hasta" value={through} disabled={busy || (pending ? !canChangeCheckout(pending) : paymentBlocked)}
          options={periods.map(value => ({ value, label: billingPeriodLabel(value) }))} onChange={changePeriod} />
      </div>}
      {context.advanceBlocked && <p className="mp-empty" role="status">Faltan cuotas por emitir para adelantar otros meses. Consulta con administración.</p>}
      {context.members.map(person => <section className="mp-beneficiary" key={person.id}>
        <h2>{context.members.length > 1 ? person.name : "Mis cuotas"} <small>{person.memberType}</small></h2>
        {!person.active || !person.enrolled ? <p>Requiere revisión administrativa antes de generar cuotas.</p> : <>
          <div className="mp-dues">{visibleDues.filter(due => due.beneficiaryId === person.id).map(due => (
              <div className="mp-due mp-due--readonly" key={due.id}>
                <span>{billingPeriodLabel(due.period)}
                  {due.period > currentPeriod && <small className="mp-test">Anticipada</small>}
                  {due.pricingMode === 'TEST' && <small className="mp-test">Prueba</small>}</span>
                <div className="mp-due-amount"><strong>{billingMoney(due.amount)}</strong></div>
              </div>
          ))}</div>
          {!visibleDues.some(due => due.beneficiaryId === person.id) && <p className="mp-empty">Sin cuotas por pagar en este período.</p>}
        </>}
      </section>)}
      {actorCanPay ? selected.length > 0 && <>
        <div className="mp-checkout"><div aria-live="polite"><span>{selected.length === 1 ? '1 cuota incluida' : selected.length + ' cuotas incluidas'} en el pago</span><strong>{billingMoney(total)}</strong></div><button className="mp-primary" disabled={busy || paymentBlocked || !selected.length || !context.access.mpEnabled} onClick={checkout}><FontAwesomeIcon icon={faCreditCard} /> Pagar con Mercado Pago</button></div>
        {paymentBlocked && payment?.status !== "REVIEW_REQUIRED" && <p className="mp-empty" role="status">Estamos verificando tu operación. No realices otro pago hasta conocer su resultado.</p>}
        {context.access.mpEnabled && <p className="mp-empty">También puedes pagar mediante efectivo, depósito o transferencia.</p>}
        {!context.access.mpEnabled && <p className="mp-empty">El pago en línea aún no está habilitado. Los pagos bancarios se registran con administración.</p>}
      </> : <p className="mp-empty">Las cuotas del grupo familiar las paga el titular. Puedes consultar tus cuotas e historial, pero no iniciar un pago.</p>}
      </>}
    </section> : <section id="mp-history-panel" role="tabpanel" aria-labelledby="mp-history-tab">
      {context.members.length > 1 && <div className="mp-filters"><MembershipBillingSelect label="Socio" value={beneficiary || "all"} options={[{ value: "all", label: "Todo el grupo familiar" }, ...context.members.map(person => ({ value: person.id, label: person.name }))]} onChange={id => { setBeneficiary(id === "all" ? "" : id); setPage(1); }} /></div>}
      {historyLoading ? <div className="mp-loading"><LoadingSpinner size={48} /></div> : history.items.length ? <>{historyPayments.map(item => <article className={`mp-receipt ${["CANCELLED", "REJECTED"].includes(item.status) ? "mp-receipt--attempt" : ""}`} key={item.id}>
        <div className="mp-receipt-summary"><div><h2>{item.allocations.length ? [...new Set(item.allocations.map(allocation => billingPeriodLabel(allocation.period)))].join(" · ") : paymentMethodLabel(item.method)}</h2><small>{item.paidAt ? new Date(item.paidAt).toLocaleDateString('es-CL') : 'Sin confirmar'} · {paymentMethodLabel(item.method)}</small></div><div><strong>{billingMoney(item.amount)}</strong>{["CANCELLED", "REJECTED"].includes(item.status) && <small>Intento sin pago confirmado</small>}<span className={`mp-status mp-status--${item.status}`}>{paymentStatusLabel(item.status)}</span></div></div>
        {(item.allocations.length > 1 || context.members.length > 1 || item.pricingMode === "TEST") && <details><summary>Detalle del pago</summary>{item.pricingMode === 'TEST' && <small className="mp-test">Tarifa de prueba</small>}<ul>{item.allocations.map((allocation, index) => <li key={`${allocation.beneficiaryId}-${allocation.period}-${index}`}><span>{context.members.find(person => person.id === allocation.beneficiaryId)?.name || 'Beneficiario'} · {billingPeriodLabel(allocation.period)}</span><strong>{billingMoney(allocation.amount)}</strong></li>)}</ul></details>}
      </article>)}{!historyPayments.length && <p className="mp-empty">No hay pagos confirmados en esta página.</p>}{historyAttempts.length > 0 && <details className="mp-history-attempts"><summary>Intentos de pago ({historyAttempts.length} en esta página)</summary>{historyAttempts.map(item => <article className="mp-receipt mp-receipt--attempt" key={item.id}><div className="mp-receipt-summary"><div><h2>{paymentMethodLabel(item.method)}</h2><small>{item.allocations.map(allocation => billingPeriodLabel(allocation.period)).filter((period, index, periods) => periods.indexOf(period) === index).join(" · ")}</small><small>{paymentStatusLabel(item.status)} · Sin pago confirmado</small>{item.pricingMode === "TEST" && <small className="mp-test">Tarifa de prueba</small>}</div><div><strong>{billingMoney(item.amount)}</strong></div></div></article>)}</details>}</> : <p className="mp-empty">No hay pagos registrados.</p>}
      <div className="mp-pagination"><span>{history.total} registros</span><button className="mp-icon" aria-label="Página anterior" title="Página anterior" disabled={page === 1 || historyLoading} onClick={() => setPage(value => value - 1)}><FontAwesomeIcon icon={faArrowLeft} /></button><span>{page}</span><button className="mp-icon" aria-label="Página siguiente" title="Página siguiente" disabled={page * history.pageSize >= history.total || historyLoading} onClick={() => setPage(value => value + 1)}><FontAwesomeIcon icon={faArrowRight} /></button></div>
    </section>}
  </main>;
}
