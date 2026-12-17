import { useState } from 'react';
import type { RegistrationConfig } from '../types';
import ScheduleDate from './ScheduleDate';

function FeeInput({ amount, onChange }: { amount: number; onChange: (amount: number) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  return <input type="text" inputMode="numeric" pattern="[0-9]*"
    value={editing ?? String(amount)}
    onFocus={event => event.currentTarget.select()}
    onBlur={() => setEditing(null)}
    onChange={event => {
      const next = event.target.value;
      if (!/^\d*$/.test(next)) return;
      const parsed = Number(next);
      if (!Number.isSafeInteger(parsed)) return;
      setEditing(next);
      onChange(parsed);
    }} />;
}

export default function TournamentRegistrationFields({ value, onChange, publicTournament }: {
  value: RegistrationConfig; onChange: (value: RegistrationConfig) => void; publicTournament: boolean;
}) {
  const change = (patch: Partial<RegistrationConfig>) => onChange({ ...value, ...patch });
  return <section className="ctq-create-section" aria-labelledby="ctq-registration-heading">
    <h3 id="ctq-registration-heading">Inscripciones</h3>
    <label className="ctq-create-check"><input type="checkbox" checked={value.enabled} onChange={event => change({ enabled: event.target.checked })} /> Permitir inscripciones</label>
    {<div className="ctq-tournaments-fields">
      <ScheduleDate label="Apertura" value={value.opensAt ?? ''} configuration onSelect={date => change({ opensAt: date || undefined })} />
      <ScheduleDate label="Cierre (día incluido)" value={value.closesAt ?? ''} configuration onSelect={date => change({ closesAt: date || undefined })} />
      <label>Valor por socio (CLP)<FeeInput amount={value.memberFee} onChange={amount => change({ memberFee: amount })} /></label>
      {publicTournament && <label>Valor por externo (CLP)<FeeInput amount={value.externalFee} onChange={amount => change({ externalFee: amount })} /></label>}
      {(value.memberFee > 0 || publicTournament && value.externalFee > 0) && <fieldset className="ctq-create-payment"><legend>Medios de pago</legend>
      {(['MERCADO_PAGO', 'BANK_TRANSFER'] as const).map(method => <label className="ctq-create-check" key={method}>
        <input type="checkbox" checked={value.paymentMethods.includes(method)} onChange={event => change({ paymentMethods: event.target.checked ? [...value.paymentMethods, method] : value.paymentMethods.filter(item => item !== method) })} />
        {method === 'MERCADO_PAGO' ? 'Mercado Pago' : 'Transferencia bancaria'}
      </label>)}
      </fieldset>}
    </div>}
  </section>;
}
