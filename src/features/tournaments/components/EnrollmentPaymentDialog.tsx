import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { editEnrollmentPayment, type AdminEnrollment, type EditablePayment } from '../services/tournamentApi';

export default function EnrollmentPaymentDialog({ tournamentId, row, close, saved }: { tournamentId: string; row: AdminEnrollment; close: () => void; saved: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<EditablePayment['status']>(row.payment.status === 'CONFIRMED' ? 'CONFIRMED' : 'PENDING');
  const [method, setMethod] = useState<EditablePayment['method']>(row.payment.method === 'MERCADO_PAGO' ? 'MERCADO_PAGO' : 'BANK_TRANSFER');
  const changed = status !== row.payment.status || method !== row.payment.method;
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="ctq-name-dialog ctq-result ctq-enrollment-dialog" aria-label="Gestionar pago" onCancel={e => { e.preventDefault(); if (!busy.current) close(); }}>
    <header><h3>Gestionar pago</h3></header>
    <form onSubmit={async e => { e.preventDefault(); if (!changed || busy.current) return; busy.current = true; setSaving(true); setError('');
      try { await editEnrollmentPayment(tournamentId, row._id, { status, method }); saved(); }
      catch (e) { setError(axios.isAxiosError(e) ? String(e.response?.data?.message ?? 'No se pudo guardar el pago.') : 'No se pudo guardar el pago.'); }
      finally { busy.current = false; setSaving(false); }
    }}>
      <div className="ctq-enrollment-summary"><small>Participante</small><strong>{row.participants.map(p => p.name).join(', ')}</strong><small>Valor de inscripción</small><strong className="ctq-enrollment-amount">{new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(row.payment.amount)}</strong></div>
      {row.payment.method === 'BANK_TRANSFER' && row.payment.bankReference && <div className="ctq-bank-reference"><small>Referencia de transferencia informada</small><strong>{row.payment.bankReference}</strong></div>}
      <fieldset disabled={saving}>
        <div className="ctq-payment-options" role="group" aria-label="Estado del pago"><strong>Estado del pago</strong>{(['PENDING','CONFIRMED'] as const).map(value => <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>{value === 'PENDING' ? 'Pendiente' : 'Pagado'}<span aria-hidden="true">{status === value ? '●' : '○'}</span></button>)}</div>
        <div className="ctq-payment-options" role="group" aria-label="Medio de pago"><strong>Medio de pago</strong>{(['BANK_TRANSFER','MERCADO_PAGO'] as const).map(value => <button key={value} type="button" aria-pressed={method === value} onClick={() => setMethod(value)}>{value === 'BANK_TRANSFER' ? 'Transferencia bancaria' : 'Mercado Pago'}<span aria-hidden="true">{method === value ? '●' : '○'}</span></button>)}</div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={saving} onClick={close}>Cancelar</button><button className="ap-primary" disabled={!changed || saving}>{saving ? 'Guardando…' : 'Guardar cambios'}</button></footer>
    </form>
  </dialog>;
}
