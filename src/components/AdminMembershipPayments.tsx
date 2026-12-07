import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import Swal from 'sweetalert2';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowLeft,
  faChevronLeft,
  faChevronRight,
  faEye,
  faGear,
  faMoneyBillTransfer,
  faRotateLeft,
  faRotateRight,
  faSearch,
  faSave,
  faUserCheck,
} from '@fortawesome/free-solid-svg-icons';
import { LoadingSpinner } from './LoadingSpinner';
import { MembershipBatchEnrollment } from './MembershipBatchEnrollment';
import { MembershipAutomationSettings } from './MembershipAutomationSettings';
import { getTokenFromLocalStorage } from '../utils/tokenUtils';
import { useUnsavedEditorChanges } from '../hooks/useUnsavedCategoryChanges';
import { billingPeriodRange, shiftBillingPeriod } from '../utils/membershipPeriods';
import { confirmDiscardCategoryChanges } from '../utils/categoryConfirmation';
import {
  bankPaymentPayload,
  bankRequestIdentity,
  billingMoney,
  billingPeriodLabel,
  billingToday,
  mandatoryFamilyDueIds,
  paymentMethodLabel,
  paymentStatusLabel,
  selectedDuesTotal,
} from '../utils/membershipPayments';
import type {
  BankDraft,
  BillingContext,
  BillingMemberRow,
  BillingPayment,
} from '../utils/membershipPayments';
import '../styles/AdminMembershipPayments.css';
import { MembershipBillingSelect } from './MembershipBillingSelect';
import { AdminMembershipMember } from './AdminMembershipMember';

const endpoint = `${import.meta.env.VITE_API_URL}/membership-billing/admin`;
const auth = () => ({ Authorization: `Bearer ${getTokenFromLocalStorage()}` });
function failureText(error: unknown) {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 401) return 'Tu sesión venció. Inicia sesión nuevamente.';
    if (error.response?.status === 403) return 'Se requiere un administrador activo.';
    const message = error.response?.data?.message;
    if (Array.isArray(message)) return message.join(' ');
    if (typeof message === 'string') return message;
    if (!error.response)
      return 'No se pudo confirmar la respuesta. Reintenta sin cambiar los datos o revisa el historial antes de registrar nuevamente.';
  }
  return error instanceof Error ? error.message : 'No se pudo completar la solicitud.';
}
const notice = (title: string, error: unknown) =>
  Swal.fire({ icon: 'error', title, text: failureText(error), confirmButtonText: 'Aceptar' });
const dateLabel = (date?: string) =>
  date
    ? new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago' }).format(new Date(date))
    : '—';

function BankPaymentForm({
  context,
  onSaved,
  onBack,
  backLabel = 'Volver a socios',
}: {
  context: BillingContext;
  onSaved: () => void;
  onBack: () => void;
  backLabel?: string;
}) {
  const initialDate = useRef(billingToday());
  const currentPeriod = context.billing?.currentPeriod || billingToday().slice(0, 7);
  const [selectedThrough, setSelectedThrough] = useState(currentPeriod);
  const selected = mandatoryFamilyDueIds(context, selectedThrough);
  const required = new Set(selected);
  const [draft, setDraft] = useState<Omit<BankDraft, 'amount'>>({
    method: 'BANK_TRANSFER',
    payerId: context.memberId,
    payerName: '',
    receivedDate: billingToday(),
    reference: '',
    notes: '',
    verified: false,
  });
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const request = useRef<{ key: string; hash: string }>();
  const reviewedReference = useRef<string>();
  const dirty =
    selectedThrough !== currentPeriod ||
    draft.method !== 'BANK_TRANSFER' ||
    draft.receivedDate !== initialDate.current ||
    Boolean(draft.reference || draft.payerName || draft.notes || draft.verified);
  useUnsavedEditorChanges(dirty, saving, 'membership-payment');
  const total = selectedDuesTotal(context.dues, selected);
  const change = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  const back = async () => {
    if (!saving && (!dirty || (await confirmDiscardCategoryChanges('leave', 'membership-payment'))))
      onBack();
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    try {
      let payload = bankPaymentPayload(context, selected, { ...draft, amount: String(total) });
      const baseHash = JSON.stringify(payload);
      if (reviewedReference.current === baseHash)
        payload = { ...payload, matchingReferenceVerified: true };
      const showPaymentLoading = () => void Swal.fire({
        title: 'Registrando pago…',
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading(),
      });
      showPaymentLoading();
      const quote = await axios.post<{ amount: number }>(
        `${endpoint}/quote`,
        { dueIds: payload.dueIds },
        { headers: auth() },
      );
      if (quote.data.amount !== payload.amount)
        throw new Error('Las cuotas cambiaron. Vuelve a consultar al socio antes de registrar.');
      const record = () => {
        request.current = bankRequestIdentity(payload, request.current);
        return axios.post<{ status: string; duplicate: boolean }>(`${endpoint}/payments`, payload, {
          headers: { ...auth(), 'Idempotency-Key': request.current.key },
          timeout: 30000,
        });
      };
      let result;
      try {
        result = await record();
      } catch (error) {
        if (!axios.isAxiosError(error) || error.response?.data?.code !== 'BANK_REFERENCE_REVIEW')
          throw error;
        const review = await Swal.fire({
          icon: 'warning',
          title: 'Referencia bancaria repetida',
          text: 'Ya existe otro pago con la misma referencia, fecha y monto. Confirma únicamente si verificaste un ingreso bancario distinto.',
          showCancelButton: true,
          confirmButtonText: 'Verifiqué otro ingreso',
          cancelButtonText: 'No registrar',
          focusCancel: true,
          allowOutsideClick: false,
        });
        if (!review.isConfirmed) return;
        reviewedReference.current = baseHash;
        payload = { ...payload, matchingReferenceVerified: true };
        showPaymentLoading();
        result = await record();
      }
      await Swal.fire({
        icon: result.data.status === 'REVERSED' ? 'info' : 'success',
        title:
          result.data.status === 'REVERSED'
            ? 'El registro fue anulado'
            : result.data.duplicate
              ? 'Pago ya registrado'
              : 'Pago registrado',
        text:
          result.data.status === 'REVERSED'
            ? 'Revisa el historial antes de realizar otra operación.'
            : 'Las cuotas y el historial se actualizaron correctamente.',
        confirmButtonText: 'Ver historial',
      });
      onSaved();
    } catch (error) {
      await notice('No se pudo confirmar el registro', error);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };
  return (
    <section className="ap-editor">
      <div className="ap-editor-heading">
        <button
          type="button"
          className="ap-icon"
          title={backLabel}
          aria-label={backLabel}
          onClick={() => void back()}
          disabled={saving}
        >
          <FontAwesomeIcon icon={faArrowLeft} />
        </button>
        <h2>{context.members[0]?.name}</h2>
      </div>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <fieldset disabled={saving}>
          <legend>Cuotas</legend>
          <div className="ap-due-list ap-month-list">
            {[...new Set(context.dues.map(row => row.period))].sort().map(period => {
              const rows = context.dues.filter(row => row.period === period);
              const titular = context.members.find(person => person.id === context.memberId);
              const control = rows.find(row => row.beneficiaryId === titular?.id && row.status === 'OPEN');
              const canSelect = !!control && !!titular?.active && !!titular.enrolled && period > currentPeriod;
              const paid = rows.every(row => row.status === 'PAID');
              const included = rows.some(row => required.has(row.id));
              const monthDueIds = new Set(mandatoryFamilyDueIds(context, period));
              const openRows = rows.filter(row => monthDueIds.has(row.id));
              const monthTotal = (openRows.length ? openRows : rows).reduce((sum, row) => sum + row.amount, 0);
              const holderCount = rows.filter(row => row.beneficiaryId === titular?.id).length;
              const chargeCount = rows.length - holderCount;
              const familyLabel = [
                holderCount && '1 titular',
                chargeCount && `${chargeCount} ${chargeCount === 1 ? 'carga' : 'cargas'}`,
              ].filter(Boolean).join(' · ');
              const selectedMonths = new Set(context.dues.filter(row => required.has(row.id)).map(row => row.period));
              const summary = <>
                <span className="ap-month-summary">
                  <span className="ap-month-period">{billingPeriodLabel(period)}</span>
                  <small>{familyLabel}</small>
                </span>
                {(!canSelect || included) && (
                  <span className={`ap-month-state${paid ? ' ap-month-paid' : ''}`}>
                    {paid ? 'Pagado' : included ? 'Incluida' : 'No seleccionable'}
                  </span>
                )}
                {(selectedMonths.size > 1 || (canSelect && !included)) && <strong>{billingMoney(monthTotal)}</strong>}
              </>;
              return (
                <div key={period} className="ap-month-group">
                  {canSelect ? (
                    <label className={`ap-due ap-month-choice${included ? ' ap-month-selected' : ''}`}>
                      <input type="checkbox" checked={included} onChange={() => {
                        const previous = shiftBillingPeriod(period, -1);
                        setSelectedThrough(included ? (previous < currentPeriod ? currentPeriod : previous) : period);
                        change('verified', false);
                      }} />
                      {summary}
                    </label>
                  ) : <div className="ap-due ap-month-static">{summary}</div>}
                  <details className="ap-month-details">
                    <summary>Ver desglose</summary>
                    <div className="ap-month-breakdown">
                      {rows.map(row => {
                        const person = context.members.find(member => member.id === row.beneficiaryId);
                        return (
                          <div className="ap-month-beneficiary" key={row.id}>
                            <span>{person?.name || 'Socio'}{row.status !== 'OPEN' && ` · ${paymentStatusLabel(row.status)}`}</span>
                            <span>{billingMoney(row.amount)}{row.pricingMode === 'TEST' && ' · Prueba'}</span>
                          </div>
                        );
                      })}
                    </div>
                  </details>
                </div>
              );
            })}
          </div>
          <div className="ap-form-grid">
            <MembershipBillingSelect
              label="Medio de pago"
              value={draft.method}
              options={[
                { value: 'BANK_TRANSFER', label: 'Transferencia bancaria' },
                { value: 'BANK_DEPOSIT', label: 'Depósito bancario' },
                { value: 'CASH', label: 'Efectivo' },
              ]}
              onChange={(value) => setDraft(previous => ({ ...previous, method: value as BankDraft['method'], verified: false, ...(value === 'CASH' ? { reference: '' } : {}) }))}
              disabled={saving}
            />
            <label>
              Pagador
              <input value={context.members.find((person) => person.id === context.memberId)?.name || ''} readOnly />
            </label>
            <label>
              Fecha del ingreso
              <input
                type="date"
                value={draft.receivedDate}
                max={billingToday()}
                onChange={(event) => change('receivedDate', event.target.value)}
              />
            </label>
            <label>
              Monto recibido (CLP)
              <input
                type="text"
                value={String(total)}
                readOnly
              />
            </label>
            {draft.method !== 'CASH' && <label className="ap-wide">
              Referencia bancaria (opcional)
              <input
                value={draft.reference}
                maxLength={120}
                autoComplete="off"
                onChange={(event) => change('reference', event.target.value)}
              />
            </label>}
            <label className="ap-wide">
              Observación (opcional)
              <textarea
                value={draft.notes}
                maxLength={1000}
                rows={2}
                onChange={(event) => change('notes', event.target.value)}
              />
            </label>
          </div>
          <label className="ap-verification">
            <input
              type="checkbox"
              checked={draft.verified}
              onChange={(event) => change('verified', event.target.checked)}
            />
            <span>{draft.method === 'CASH' ? 'Recibí este monto completo en efectivo.' : 'Verifiqué el ingreso de este monto en la cuenta bancaria.'}</span>
          </label>
        </fieldset>
        <div className="ap-total">
          <span className="ap-record-total-label">
            <b>Total a registrar</b>
            <small>{selected.length} {selected.length === 1 ? 'cuota incluida' : 'cuotas incluidas'}</small>
          </span>
          <strong>{billingMoney(total)}</strong>
        </div>
        <div className="ap-form-actions">
          <button type="button" onClick={() => void back()} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="ap-primary" disabled={saving || !selected.length} aria-busy={saving}>
            <FontAwesomeIcon icon={faSave} /> Registrar pago
          </button>
        </div>
      </form>
    </section>
  );
}

export default function AdminMembershipPayments() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const memberId = params.get('memberId') || '';
  const [view, setView] = useState<'dues' | 'history'>('dues');
  const [context, setContext] = useState<BillingContext | null>(null);
  const [memberDetails, setMemberDetails] = useState<BillingContext | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState(memberId ? '' : billingToday().slice(0, 7));
  const [method, setMethod] = useState('');
  const [status, setStatus] = useState('');
  const [dueStatus, setDueStatus] = useState('');
  const [page, setPage] = useState(1);
  const [members, setMembers] = useState<BillingMemberRow[]>([]);
  const [payments, setPayments] = useState<BillingPayment[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [reversing, setReversing] = useState(false);
  const [verifyingPaymentId, setVerifyingPaymentId] = useState<string | null>(null);
  const [enrollmentBusy, setEnrollmentBusy] = useState(false);
  const [toolsExpanded, setToolsExpanded] = useState(false);
  const reversalRequest = useRef<{ id: string; reason: string; key: string }>();
  const verifyingPayment = useRef(false);
  const requestVersion = useRef(0);
  const opening = useRef(false);
  useEffect(() => {
    const nextSearch = searchInput.trim();
    if (memberId || view !== 'dues' || nextSearch === search) return;
    if (!nextSearch) {
      setPage(1);
      setSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setPage(1);
      setSearch(nextSearch);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, search, memberId, view]);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const version = ++requestVersion.current;
      setLoading(true);
      setUnavailable(false);
      try {
        if (memberId) {
          if (!/^[a-f\d]{24}$/i.test(memberId)) throw new Error('Identificador de socio inválido.');
          const response = await axios.get<BillingContext>(
            `${endpoint}/members/${encodeURIComponent(memberId)}`,
            { headers: auth(), signal },
          );
          if (version === requestVersion.current && !signal?.aborted)
            setMemberDetails(response.data);
        }
        if (view === 'dues' && !memberId) {
          const response = await axios.get<{ items: BillingMemberRow[]; total: number }>(
            `${endpoint}/members`,
            { headers: auth(), params: { search, period, page, ...(dueStatus ? { dueStatus } : {}) }, signal },
          );
          if (version === requestVersion.current && !signal?.aborted) {
            setMembers(response.data.items);
            setTotal(response.data.total);
          }
        } else if (view === 'history') {
          const response = await axios.get<{ items: BillingPayment[]; total: number }>(
            `${endpoint}/payments`,
            {
              headers: auth(),
              params: {
                ...(period ? { period } : {}),
                ...(method ? { method } : {}),
                ...(status ? { status } : {}),
                ...(memberId ? { beneficiaryId: memberId } : {}),
                page,
              },
              signal,
            },
          );
          if (version === requestVersion.current && !signal?.aborted) {
            setPayments(response.data.items);
            setTotal(response.data.total);
          }
        }
      } catch (error) {
        if (!axios.isCancel(error) && version === requestVersion.current) {
          setUnavailable(true);
          await notice('No se pudieron cargar mensualidades', error);
        }
      } finally {
        if (version === requestVersion.current && !signal?.aborted) setLoading(false);
      }
    },
    [view, search, period, page, method, status, dueStatus, memberId],
  );
  useEffect(() => {
    if (memberId) window.scrollTo({ top: 0, behavior: 'instant' });
    setContext(null);
    setMemberDetails(null);
    setView('dues');
    setPage(1);
    setPeriod(memberId ? '' : billingToday().slice(0, 7));
    setDetail(null);
  }, [memberId]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible' && !context && !memberId && !loading && !reversing && !enrollmentBusy && !opening.current && !Swal.isVisible()) void load();
    };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [context, memberId, loading, reversing, enrollmentBusy, load]);
  const open = async (id: string) => {
    if (enrollmentBusy || loading || opening.current) return;
    opening.current = true;
    const version = requestVersion.current;
    setLoading(true);
    try {
      const getMember = (id: string) => axios.get<BillingContext>(
        `${endpoint}/members/${encodeURIComponent(id)}`, { headers: auth() },
      );
      const response = await getMember(id);
      if (version !== requestVersion.current) return;
      const person = response.data.members.find(member => member.id === id);
      if (!person?.active || !person.enrolled) {
        await Swal.fire({ icon: 'info', title: 'Sin cuotas disponibles', text: 'Revisa las cuotas del socio antes de registrar un pago.', confirmButtonText: 'Aceptar' });
        return;
      }
      if (person.memberType !== 'Titular')
        throw new Error('El pago se registra desde la ficha del titular.');
      const family = response.data;
      if (version !== requestVersion.current) return;
      const titular = family.members.find((row) => row.id === family.memberId);
      if (!titular?.active || titular.memberType !== 'Titular')
        throw new Error('El grupo familiar no tiene un titular activo.');
      if (!family.dues.some(due => due.status === 'OPEN' && family.members.some(member => member.id === due.beneficiaryId && member.active && member.enrolled))) {
        await Swal.fire({ icon: 'info', title: 'Sin cuotas disponibles', text: 'No hay cuotas abiertas en el grupo familiar.', confirmButtonText: 'Aceptar' });
        return;
      }
      setContext(family);
      if (memberId) setMemberDetails(response.data);
    } catch (error) {
      if (version === requestVersion.current) await notice('No se pudieron consultar las cuotas', error);
    } finally {
      opening.current = false;
      if (version === requestVersion.current) setLoading(false);
    }
  };
  const verifyPayment = async (payment: BillingPayment) => {
    if (verifyingPayment.current) return;
    verifyingPayment.current = true;
    setVerifyingPaymentId(payment.id);
    const version = requestVersion.current;
    try {
      const { data } = await axios.post<{ status: string }>(
        `${endpoint}/payments/${encodeURIComponent(payment.publicReference)}/reconcile`,
        {},
        { headers: auth(), timeout: 25000 },
      );
      if (version === requestVersion.current) await load();
      await Swal.fire({
        icon: data.status === 'CONFIRMED' ? 'success' : 'info',
        title: data.status === 'PENDING' ? 'El intento sigue pendiente' : paymentStatusLabel(data.status),
        confirmButtonText: 'Aceptar',
      });
    } catch (error) {
      await notice('No se pudo verificar el pago', error);
    } finally {
      verifyingPayment.current = false;
      setVerifyingPaymentId(null);
    }
  };
  const reverse = async (payment: BillingPayment) => {
    if (reversing) return;
    const result = await Swal.fire({
      icon: 'warning',
      title: payment.method === 'CASH' ? 'Anular registro de efectivo' : 'Anular registro bancario',
      text: `Se corregirán las imputaciones de ${billingMoney(payment.amount)} respetando las vigencias y el histórico no exigible. Esto no realiza una devolución de dinero.`,
      input: 'textarea',
      inputLabel: 'Motivo de la corrección',
      inputValue: reversalRequest.current?.id === payment.id ? reversalRequest.current.reason : '',
      inputAttributes: { maxlength: '1000' },
      inputValidator: (value) =>
        value.trim().length >= 5 ? undefined : 'Escribe un motivo de al menos 5 caracteres.',
      showCancelButton: true,
      confirmButtonText: 'Confirmar anulación',
      cancelButtonText: 'Conservar registro',
      focusCancel: true,
      allowOutsideClick: false,
    });
    if (!result.isConfirmed) return;
    setReversing(true);
    try {
      const reason = String(result.value).trim();
      if (reversalRequest.current?.id !== payment.id || reversalRequest.current.reason !== reason)
        reversalRequest.current = { id: payment.id, reason, key: crypto.randomUUID() };
      await axios.post(
        `${endpoint}/payments/${payment.id}/reversal`,
        { reason },
        { headers: { ...auth(), 'Idempotency-Key': reversalRequest.current.key }, timeout: 30000 },
      );
      await Swal.fire({
        icon: 'success',
        title: 'Registro anulado',
        text: 'La corrección quedó auditada y se actualizaron las cuotas correspondientes.',
        confirmButtonText: 'Aceptar',
      });
      await load();
    } catch (error) {
      await notice('No se pudo confirmar la anulación', error);
    } finally {
      setReversing(false);
    }
  };
  const changeView = (next: 'dues' | 'history') => {
    if (enrollmentBusy) return;
    setView(next);
    if (next === 'dues' && !period && !memberId) setPeriod(billingToday().slice(0, 7));
    setPage(1);
    setDetail(null);
  };
  const person = memberDetails?.members.find((row) => row.id === memberId);
  return (
    <main className="admin-membership-payments">
      <header className="ap-header">
        {memberId && !context && <button
          type="button"
          className="ap-icon"
          aria-label="Volver a mensualidades"
          title="Volver a mensualidades"
          disabled={enrollmentBusy}
          onClick={() => navigate('/adminpayments')}
        >
          <FontAwesomeIcon icon={faArrowLeft} />
        </button>}
        <h1>{memberId ? 'Mensualidades del socio' : 'Mensualidades CTQ'}</h1>
      </header>
      {!memberId && !context && <MembershipAutomationSettings />}
      {person && !context && (
        <section className="ap-member-summary" aria-label="Datos del socio">
          <h2>{person.name}</h2>
          <p>{person.email}</p>
          <div>
            <span>{person.memberType === 'Familiar' ? 'Carga' : person.memberType}</span>
            <span className={`ap-status ap-status--${person.active ? 'PAID' : 'NOT_ENROLLED'}`}>
              {person.active ? 'Cuenta activa' : 'Cuenta inactiva'}
            </span>
          </div>
        </section>
      )}
      {context ? (
        <BankPaymentForm
          key={context.memberId}
          context={context}
          backLabel={memberId ? 'Volver al detalle del socio' : 'Volver a socios'}
          onBack={() => setContext(null)}
          onSaved={() => {
            setContext(null);
            changeView('history');
            if (view === 'history') void load();
          }}
        />
      ) : (
        <>
          <div className="ap-tabs" role="tablist" aria-label="Mensualidades">
            <button
              role="tab"
              aria-selected={view === 'dues'}
              onClick={() => changeView('dues')}
              disabled={reversing || enrollmentBusy}
            >
              Cuotas
            </button>
            <button
              role="tab"
              aria-selected={view === 'history'}
              onClick={() => changeView('history')}
              disabled={reversing || enrollmentBusy}
            >
              Historial de pagos
            </button>
          </div>
          <div className={`ap-filters${memberId && view === 'dues' ? ' ap-filters--member' : ''}`}>
            {view === 'dues' && !memberId && (
              <form
                className="ap-search"
                onSubmit={(event) => {
                  event.preventDefault();
                  setPage(1);
                  setSearch(searchInput.trim());
                }}
              >
                <label>
                  Socio
                  <input
                    type="search"
                    value={searchInput}
                    placeholder="Nombre o correo"
                    aria-label="Buscar socios por nombre o correo"
                    maxLength={100}
                    disabled={enrollmentBusy}
                    onChange={(event) => setSearchInput(event.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="ap-icon"
                  aria-label="Buscar socio"
                  title="Buscar socio"
                  disabled={loading || enrollmentBusy}
                  aria-busy={loading}
                >
                  {loading ? <LoadingSpinner size={24} label="Buscando socios" /> : <FontAwesomeIcon icon={faSearch} />}
                </button>
              </form>
            )}
            {(view === 'history' || !memberId) && (
              <MembershipBillingSelect
                  label="Mes"
                  disabled={enrollmentBusy}
                  value={period}
                  options={[
                    ...(view === 'history' ? [{ value: '', label: 'Todos los meses' }] : []),
                    ...billingPeriodRange(memberDetails?.billing?.minimumStartPeriod || '2026-10', shiftBillingPeriod(memberDetails?.billing?.currentPeriod || billingToday().slice(0, 7), 3)).map(value => ({ value, label: billingPeriodLabel(value) })),
                  ]}
                  onChange={(value) => {
                    setPeriod(
                      value || (view === 'dues' ? billingToday().slice(0, 7) : ''),
                    );
                    setPage(1);
                  }}
                />
            )}
            {view === 'dues' && !memberId && (
              <MembershipBillingSelect
                label="Estado"
                value={dueStatus}
                options={[
                  { value: '', label: 'Todos' },
                  ...['OPEN', 'PAID', 'NOT_GENERATED', 'NOT_ENROLLED', 'INACTIVE', 'VOID', 'ARCHIVED'].map(
                    value => ({ value, label: paymentStatusLabel(value) }),
                  ),
                ]}
                onChange={value => { setDueStatus(value); setPage(1); }}
                disabled={enrollmentBusy}
              />
            )}
            {view === 'history' && (
              <>
                <MembershipBillingSelect
                  label="Medio"
                  value={method}
                  options={[
                    { value: '', label: 'Todos' },
                    { value: 'BANK_TRANSFER', label: 'Transferencia bancaria' },
                    { value: 'BANK_DEPOSIT', label: 'Depósito bancario' },
                    { value: 'CASH', label: 'Efectivo' },
                    { value: 'MERCADO_PAGO', label: 'Mercado Pago' },
                  ]}
                  onChange={(value) => {
                    setMethod(value);
                    setPage(1);
                  }}
                  disabled={loading || reversing}
                />
                <MembershipBillingSelect
                  label="Estado"
                  value={status}
                  options={[
                    { value: '', label: 'Todos' },
                    { value: 'CONFIRMED', label: 'Pagado' },
                    { value: 'REVERSED', label: 'Anulado' },
                    { value: 'PENDING', label: 'Pendiente' },
                    { value: 'REVIEW_REQUIRED', label: 'En revisión' },
                  ]}
                  onChange={(value) => {
                    setStatus(value);
                    setPage(1);
                  }}
                  disabled={loading || reversing}
                />
              </>
            )}
          </div>
          {loading ? (
            <div className="ap-loading" role="status">
              <LoadingSpinner size={64} />
            </div>
          ) : unavailable ? (
            <div className="ap-empty">
              <p>Mensualidades no disponibles.</p>
              <button type="button" onClick={() => void load()}>
                <FontAwesomeIcon icon={faRotateRight} /> Reintentar
              </button>
            </div>
          ) : (
            <>
              {view === 'dues' ? (
                memberId && memberDetails ? (
                  <AdminMembershipMember
                    context={memberDetails}
                    onRegister={() => void open(memberId)}
                    onChanged={() => load()}
                    onBusyChange={setEnrollmentBusy}
                    busy={enrollmentBusy}
                  />
                ) : (
                  <table className="ap-table">
                    <thead>
                      <tr>
                        <th>Socio</th>
                        <th>Tipo</th>
                        <th>Monto</th>
                        <th>Estado</th>
                        <th>
                          <span className="ap-sr-only">Acciones</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {members.map((member) => (
                        <tr key={member.id}>
                          <td data-label="Socio">
                            <strong>{member.name}</strong>
                            <small>{member.email}</small>
                            {!member.active && <small>Cuenta inactiva</small>}
                          </td>
                          <td data-label="Tipo">
                            {member.memberType === 'Familiar' ? 'Carga' : member.memberType}
                          </td>
                          <td data-label="Monto">
                            {member.amount === null ? '—' : billingMoney(member.amount)}
                            {member.pricingMode === 'TEST' && (
                              <small className="ap-test">Prueba</small>
                            )}
                          </td>
                          <td data-label="Estado">
                            <span className={`ap-status ap-status--${member.status}`}>
                              {paymentStatusLabel(member.status)}
                            </span>
                          </td>
                          <td className="ap-actions-cell">
                            <div className="ap-row-actions">
                            <button type="button" className="ap-icon" title="Ver cuotas del socio" aria-label={`Ver cuotas de ${member.name}`} disabled={enrollmentBusy || loading} onClick={() => navigate(`/adminpayments?memberId=${member.id}`)}><FontAwesomeIcon icon={faEye} /></button>
                            {member.canReenroll ? <button type="button" className="ap-icon" title="Reinscribir socio" aria-label={`Reinscribir a ${member.name}`} onClick={() => navigate(`/adminpayments?memberId=${member.id}`)}><FontAwesomeIcon icon={faUserCheck} /></button> : member.active && !member.enrolled ? <button type="button" className="ap-icon" title="Habilitar mensualidades" aria-label={`Habilitar mensualidades de ${member.name}`} onClick={() => navigate(`/adminpayments?memberId=${member.id}`)}><FontAwesomeIcon icon={faUserCheck} /></button> :
                            member.memberType === 'Titular' ? <button
                              type="button"
                              className="ap-icon"
                              aria-label={`Registrar pago de ${member.name}`}
                              title="Registrar pago"
                              onClick={() => void open(member.id)}
                              disabled={!member.active || !member.enrolled || enrollmentBusy}
                            >
                              <FontAwesomeIcon icon={faMoneyBillTransfer} />
                            </button> : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              ) : (
                <div className="ap-history">
                  {payments.map((payment) => (
                    <article className="ap-payment" key={payment.id}>
                      <div className="ap-payment-summary">
                        <div>
                          <strong>{payment.payer.name || 'Pagador externo'}</strong>
                          <small>
                            {dateLabel(payment.paidAt || payment.createdAt)} ·{' '}
                            {paymentMethodLabel(payment.method)}
                          </small>
                        </div>
                        <div className="ap-payment-amount">
                          <strong>{billingMoney(payment.amount)}</strong>
                          <span className={`ap-status ap-status--${payment.status}`}>
                            {paymentStatusLabel(payment.status)}
                          </span>
                          {payment.pricingMode === 'TEST' && (
                            <small className="ap-test">Prueba</small>
                          )}
                        </div>
                        <div className="ap-row-actions">
                          <button
                            type="button"
                            className="ap-icon"
                            title="Ver detalle del pago"
                            aria-label={`Ver detalle de ${payment.publicReference}`}
                            aria-expanded={detail === payment.id}
                            onClick={() => setDetail(detail === payment.id ? null : payment.id)}
                          >
                            <FontAwesomeIcon icon={faEye} />
                          </button>
                          {payment.status === 'PENDING' && payment.method === 'MERCADO_PAGO' && (
                            <button
                              type="button"
                              className="ap-icon"
                              title="Verificar con Mercado Pago"
                              aria-label={`Verificar con Mercado Pago: ${payment.publicReference}`}
                              disabled={verifyingPaymentId !== null}
                              aria-busy={verifyingPaymentId === payment.id}
                              onClick={() => void verifyPayment(payment)}
                            >
                              {verifyingPaymentId === payment.id
                                ? <LoadingSpinner size={24} label="Verificando con Mercado Pago" />
                                : <FontAwesomeIcon icon={faRotateRight} />}
                            </button>
                          )}
                          {payment.status === 'CONFIRMED' && payment.method !== 'MERCADO_PAGO' && (
                            <button
                              type="button"
                              className="ap-icon"
                              title={payment.method === 'CASH' ? 'Anular registro de efectivo' : 'Anular registro bancario'}
                              aria-label={`Anular registro de ${payment.payer.name}`}
                              disabled={reversing}
                              aria-busy={reversing && reversalRequest.current?.id === payment.id}
                              onClick={() => void reverse(payment)}
                            >
                              {reversing && reversalRequest.current?.id === payment.id ? <LoadingSpinner size={24} label="Anulando registro" /> : <FontAwesomeIcon icon={faRotateLeft} />}
                            </button>
                          )}
                        </div>
                      </div>
                      {detail === payment.id && (
                        <div className="ap-payment-detail">
                          <dl>
                            <dt>Referencia CTQ</dt>
                            <dd>{payment.publicReference}</dd>
                            <dt>{payment.method === 'MERCADO_PAGO' ? 'Operación Mercado Pago' : payment.method === 'CASH' ? 'Folio de efectivo' : 'Referencia bancaria'}</dt>
                            <dd>
                              {payment.provider?.paymentId || payment.cash?.receiptNumber ||
                                (payment.bank ? payment.bank.reference || 'Sin referencia' : '—')}
                            </dd>
                            {payment.provider && <><dt>Estado del proveedor</dt><dd>{payment.provider.status}</dd><dt>Monto recibido</dt><dd>{billingMoney(payment.provider.receivedAmount)} {payment.provider.currency}</dd></>}
                            {!!payment.reviewReasons?.length && <><dt>Revisión necesaria</dt><dd>{payment.reviewReasons.join(', ')}</dd></>}
                            <dt>Registrado por</dt>
                            <dd>{payment.registeredBy}</dd>
                            <dt>Fecha de registro</dt>
                            <dd>{dateLabel(payment.confirmedAt || payment.createdAt)}</dd>
                            <dt>Aviso por correo</dt>
                            <dd>
                              {(
                                {
                                  PENDING: 'Pendiente',
                                  PROCESSING: 'En proceso',
                                  SENT: 'Enviado',
                                  FAILED: 'No enviado; revisar',
                                  CANCELLED: 'Cancelado',
                                } as Record<string, string>
                              )[payment.notificationStatus || ''] || 'No requerido'}
                            </dd>
                            {payment.notes && (
                              <>
                                <dt>Observación</dt>
                                <dd>{payment.notes}</dd>
                              </>
                            )}
                            {payment.reversal && (
                              <>
                                <dt>Anulación</dt>
                                <dd>
                                  {payment.reversal.reason}
                                  <br />
                                  {payment.reversal.actor} ·{' '}
                                  {dateLabel(payment.reversal.reversedAt)}
                                </dd>
                              </>
                            )}
                          </dl>
                          <ul>
                            {payment.allocations.map((row, index) => (
                              <li key={`${row.beneficiaryId}-${row.period}-${index}`}>
                                <span>
                                  {row.name} · {billingPeriodLabel(row.period)}
                                </span>
                                <strong>{billingMoney(row.amount)}</strong>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
              {view === 'dues' && !memberId && (
                <section className="ap-admin-tools" aria-label="Herramientas administrativas">
                  <button
                    type="button"
                    className="ap-admin-tools-toggle"
                    aria-expanded={toolsExpanded}
                    aria-controls="ap-admin-tools-content"
                    disabled={enrollmentBusy}
                    onClick={() => setToolsExpanded(value => !value)}
                  >
                    <FontAwesomeIcon icon={faGear} aria-hidden="true" />
                    <span>Herramientas administrativas</span>
                    <FontAwesomeIcon icon={faChevronRight} className={toolsExpanded ? 'ap-admin-tools-chevron ap-admin-tools-chevron--open' : 'ap-admin-tools-chevron'} aria-hidden="true" />
                  </button>
                  {toolsExpanded && <div id="ap-admin-tools-content" className="ap-admin-tools-content">
                    <p className="ap-muted">Incorpora socios nuevos al sistema de mensualidades. Para generar cuotas anticipadas, utiliza la ficha del socio.</p>
                    <MembershipBatchEnrollment
                      onSaved={() => load()}
                      onBusyChange={setEnrollmentBusy}
                      onReview={id => navigate(`/adminpayments?memberId=${id}`)}
                    />
                  </div>}
                </section>
              )}
              {total === 0 && !(memberId && view === 'dues') && (
                <p className="ap-empty">
                  {view === 'dues'
                    ? 'No se encontraron socios.'
                    : 'No hay pagos para estos filtros.'}
                </p>
              )}
              {!(memberId && view === 'dues') && (
                <footer className="ap-pagination">
                  <span>
                    {total} {view === 'dues' ? 'socios' : 'pagos'}
                  </span>
                  <button
                    type="button"
                    className="ap-icon"
                    aria-label="Página anterior"
                    title="Página anterior"
                    disabled={page === 1 || reversing || enrollmentBusy}
                    onClick={() => setPage(page - 1)}
                  >
                    <FontAwesomeIcon icon={faChevronLeft} />
                  </button>
                  <span>
                    {page} / {Math.max(1, Math.ceil(total / 20))}
                  </span>
                  <button
                    type="button"
                    className="ap-icon"
                    aria-label="Página siguiente"
                    title="Página siguiente"
                    disabled={page * 20 >= total || reversing || enrollmentBusy}
                    onClick={() => setPage(page + 1)}
                  >
                    <FontAwesomeIcon icon={faChevronRight} />
                  </button>
                </footer>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
